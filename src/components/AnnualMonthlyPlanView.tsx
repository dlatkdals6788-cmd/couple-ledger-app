import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import {
  calculateAnnualPlanMatrix,
  type AnnualPlanItemRow,
} from '../domain/annualPlan';
import type { PcMonthlySettlementPlan } from '../types/ledger';
import type { PlanItemMaster } from '../types/master';
import { formatCompactKrw, formatKrw, formatNumber } from '../utils/format';

type AnnualPlanScope = 'ALL' | 'SANGMIN' | 'EUNJI';

interface AnnualMonthlyPlanViewProps {
  year: number;
  pcPlans: readonly PcMonthlySettlementPlan[];
  planItemMasters?: readonly PlanItemMaster[];
  onSelectMonth?: (month: number) => void;
}

function formatDeltaBadge(delta: number | null, compact = false): string {
  if (delta === null) return '';
  if (delta === 0) return '동일';
  const sign = delta > 0 ? '+' : '';
  return compact ? `${sign}${formatCompactKrw(delta)}` : `${sign}${formatNumber(delta)}`;
}

function formatSignedShort(delta: number): string {
  if (delta === 0) return '변동 없음';
  const arrow = delta > 0 ? '▲' : '▼';
  return `${arrow} ${delta > 0 ? '+' : ''}${formatCompactKrw(delta)}`;
}

/**
 * 연간 월정산 추이 보기 (PC · 모바일 반응형)
 * - 전체 요약: 1~12월 막대 추이 + 상민/은지/부부 합계 변화표
 * - 상민 / 은지: 항목별 1~12월 변화 및 전월 대비 변동 횟수·증감액 확인
 */
export function AnnualMonthlyPlanView({
  year,
  pcPlans,
  planItemMasters = [],
  onSelectMonth,
}: AnnualMonthlyPlanViewProps) {
  const [scope, setScope] = useState<AnnualPlanScope>('ALL');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const matrix = useMemo(
    () => calculateAnnualPlanMatrix(pcPlans, year, planItemMasters),
    [pcPlans, year, planItemMasters],
  );

  const maxCombinedBar = useMemo(() => {
    const vals = matrix.months.map((m) =>
      Math.max(0, m.sangminRemaining) + Math.max(0, m.eunjiRemaining),
    );
    return Math.max(...vals, 1);
  }, [matrix.months]);

  const savedMonths = useMemo(() => matrix.months.filter((m) => m.hasData), [matrix.months]);

  const activeOwnerRows: readonly AnnualPlanItemRow[] =
    scope === 'SANGMIN' ? matrix.sangminRows : scope === 'EUNJI' ? matrix.eunjiRows : [];
  const activeOwnerTotals =
    scope === 'SANGMIN'
      ? {
          annual: matrix.annualSangminRemaining,
          avg:
            matrix.savedMonthCount > 0
              ? Math.round(matrix.annualSangminRemaining / matrix.savedMonthCount)
              : 0,
          months: matrix.months.map((m) => ({
            month: m.month,
            hasData: m.hasData,
            val: m.sangminRemaining,
          })),
        }
      : {
          annual: matrix.annualEunjiRemaining,
          avg:
            matrix.savedMonthCount > 0
              ? Math.round(matrix.annualEunjiRemaining / matrix.savedMonthCount)
              : 0,
          months: matrix.months.map((m) => ({
            month: m.month,
            hasData: m.hasData,
            val: m.eunjiRemaining,
          })),
        };

  if (matrix.savedMonthCount === 0) {
    return (
      <div className="rounded-2xl md:rounded-lg border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] p-10 text-center text-xs text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
        {year}년에 저장된 월정산 내역이 없습니다.
      </div>
    );
  }

  return (
    <div className="space-y-3 md:space-y-4">
      {/* 상단 3종 요약 카드 */}
      <div className="grid grid-cols-3 gap-2 md:gap-3 tabular-nums">
        <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] px-3 py-2.5 md:px-4 md:py-3">
          <div className="text-[10.5px] md:text-[11px] text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
            입력된 월
          </div>
          <div className="text-sm md:text-lg font-bold text-[#1c1c1e] md:text-[#37352f] dark:text-white mt-0.5">
            {matrix.savedMonthCount}개월
          </div>
        </div>
        <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] px-3 py-2.5 md:px-4 md:py-3">
          <div className="text-[10.5px] md:text-[11px] text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
            연간 합계
          </div>
          <div className="text-sm md:text-lg font-bold text-[#007aff] md:text-[#1c7ed6] dark:text-[#74c0fc] mt-0.5 truncate">
            {formatCompactKrw(matrix.annualCombinedRemaining)}
          </div>
        </div>
        <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] px-3 py-2.5 md:px-4 md:py-3">
          <div className="text-[10.5px] md:text-[11px] text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
            월평균
          </div>
          <div className="text-sm md:text-lg font-bold text-[#1c1c1e] md:text-[#37352f] dark:text-white mt-0.5 truncate">
            {formatCompactKrw(matrix.avgCombinedRemaining)}
          </div>
        </div>
      </div>

      {/* 구분 전환 버튼 */}
      <div className="flex items-center gap-1.5">
        {(
          [
            ['ALL', '전체 요약'],
            ['SANGMIN', '상민'],
            ['EUNJI', '은지'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setScope(key);
              setExpandedKey(null);
            }}
            className={`px-3 py-1.5 rounded-full md:rounded-md text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
              scope === key
                ? 'bg-[#007aff] md:bg-[#37352f] dark:bg-[#0a84ff] md:dark:bg-[#e6e6e4] text-white md:dark:text-[#191919]'
                : 'bg-white dark:bg-[#1c1c1e] md:bg-[#f7f7f5] md:dark:bg-[#262626] border border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#2c2c2e] md:dark:border-[#383838] text-[#636366] md:text-[#5a5854] dark:text-[#aeaeb2]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 전체 요약 */}
      {scope === 'ALL' && (
        <div className="space-y-3 md:space-y-4">
          {/* 1~12월 공동통장 보낼 돈 막대 추이 */}
          <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-3 shadow-2xs md:shadow-none">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
                {year}년 월별 공동 입금 추이
              </span>
              <div className="flex items-center gap-3 text-[11px] text-[#636366] dark:text-[#98989d]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#2f78d6] dark:bg-[#5ea0f5]" />
                  상민
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#2b8a62] dark:bg-[#57c283]" />
                  은지
                </span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-1 md:gap-2 items-end h-32 pt-2">
              {matrix.months.map((m) => {
                const sH = m.hasData ? Math.max(0, m.sangminRemaining) : 0;
                const eH = m.hasData ? Math.max(0, m.eunjiRemaining) : 0;
                const totalPct = m.hasData ? Math.min(100, ((sH + eH) / maxCombinedBar) * 100) : 0;
                const sShare = sH + eH > 0 ? (sH / (sH + eH)) * 100 : 0;
                const eShare = sH + eH > 0 ? (eH / (sH + eH)) * 100 : 0;

                return (
                  <button
                    key={m.month}
                    type="button"
                    disabled={!onSelectMonth}
                    onClick={() => onSelectMonth?.(m.month)}
                    title={
                      m.hasData
                        ? `${m.month}월 · 상민 ${formatKrw(m.sangminRemaining)} / 은지 ${formatKrw(m.eunjiRemaining)}`
                        : `${m.month}월 (미입력)`
                    }
                    className={`h-full flex flex-col items-center justify-end gap-1 group ${
                      onSelectMonth ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center">
                      {m.hasData && totalPct > 0 ? (
                        <div
                          className="w-full max-w-[26px] rounded-t-sm overflow-hidden flex flex-col justify-end transition-opacity group-hover:opacity-80"
                          style={{ height: `${Math.max(4, totalPct)}%` }}
                        >
                          {eShare > 0 && (
                            <div
                              className="w-full bg-[#2b8a62] dark:bg-[#57c283]"
                              style={{ height: `${eShare}%` }}
                            />
                          )}
                          {sShare > 0 && (
                            <div
                              className="w-full bg-[#2f78d6] dark:bg-[#5ea0f5]"
                              style={{ height: `${sShare}%` }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="w-full max-w-[26px] h-[2px] rounded-full bg-[#e5e5ea] dark:bg-[#2c2c2e]" />
                      )}
                    </div>
                    <span className="text-[10px] tabular-nums text-[#8e8e93] dark:text-[#98989d] group-hover:text-[#1c1c1e] dark:group-hover:text-white">
                      {m.month}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PC 전용: 1~12월 전체 요약 매트릭스 */}
          <div className="hidden md:block rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse tabular-nums">
                <thead>
                  <tr className="bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-semibold">
                    <th className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-left min-w-[126px] border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                      구분
                    </th>
                    {matrix.months.map((m) => (
                      <th key={m.month} className="px-2 py-2.5 text-right min-w-[78px] whitespace-nowrap">
                        {onSelectMonth ? (
                          <button
                            type="button"
                            onClick={() => onSelectMonth(m.month)}
                            className="hover:text-[#37352f] dark:hover:text-white hover:underline cursor-pointer"
                          >
                            {m.month}월
                          </button>
                        ) : (
                          `${m.month}월`
                        )}
                      </th>
                    ))}
                    <th className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-right min-w-[96px] border-l border-[#e8e8e5] dark:border-[#2f2f2f]">
                      연간 합계
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efefec] dark:divide-[#2b2b2b]">
                  {(
                    [
                      ['상민 입금', matrix.months.map((m) => (m.hasData ? m.sangminIn : null)), matrix.annualSangminIn, 'text-[#1c7ed6] dark:text-[#74c0fc]', false],
                      ['상민 공제', matrix.months.map((m) => (m.hasData ? m.sangminOut : null)), matrix.annualSangminOut, 'text-[#787774] dark:text-[#9b9a97]', false],
                      ['상민 보낼 돈', matrix.months.map((m) => (m.hasData ? m.sangminRemaining : null)), matrix.annualSangminRemaining, 'font-bold text-[#37352f] dark:text-white', true],
                      ['은지 입금', matrix.months.map((m) => (m.hasData ? m.eunjiIn : null)), matrix.annualEunjiIn, 'text-[#2b6f47] dark:text-[#57c283]', false],
                      ['은지 공제', matrix.months.map((m) => (m.hasData ? m.eunjiOut : null)), matrix.annualEunjiOut, 'text-[#787774] dark:text-[#9b9a97]', false],
                      ['은지 보낼 돈', matrix.months.map((m) => (m.hasData ? m.eunjiRemaining : null)), matrix.annualEunjiRemaining, 'font-bold text-[#37352f] dark:text-white', true],
                    ] as const
                  ).map(([label, vals, total, cls, highlight]) => (
                    <tr
                      key={label}
                      className={highlight ? 'bg-[#fbfbfa] dark:bg-[#252525]' : ''}
                    >
                      <td
                        className={`sticky left-0 z-10 px-3 py-2 border-r border-[#e8e8e5] dark:border-[#2f2f2f] whitespace-nowrap ${
                          highlight
                            ? 'bg-[#fbfbfa] dark:bg-[#252525] font-semibold text-[#37352f] dark:text-white'
                            : 'bg-white dark:bg-[#202020] text-[#5a5854] dark:text-[#b8b8b5]'
                        }`}
                      >
                        {label}
                      </td>
                      {vals.map((v, idx) => (
                        <td key={idx} className={`px-2 py-2 text-right whitespace-nowrap ${cls}`}>
                          {v === null ? <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span> : formatNumber(v)}
                        </td>
                      ))}
                      <td
                        className={`sticky right-0 z-10 px-3 py-2 text-right border-l border-[#e8e8e5] dark:border-[#2f2f2f] whitespace-nowrap ${
                          highlight
                            ? 'bg-[#fbfbfa] dark:bg-[#252525] font-bold text-[#37352f] dark:text-white'
                            : 'bg-white dark:bg-[#202020] font-semibold text-[#37352f] dark:text-[#e6e6e4]'
                        }`}
                      >
                        {formatNumber(total)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#f7f7f5] dark:bg-[#262626] font-bold border-t border-[#d8d8d3] dark:border-[#3c414a]">
                    <td className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 border-r border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white whitespace-nowrap">
                      부부 합계
                    </td>
                    {matrix.months.map((m) => {
                      const changed =
                        m.combinedDeltaFromPrev !== null && m.combinedDeltaFromPrev !== 0;
                      return (
                        <td
                          key={m.month}
                          title={
                            m.combinedDeltaFromPrev !== null
                              ? `전월 대비 ${formatDeltaBadge(m.combinedDeltaFromPrev)}`
                              : undefined
                          }
                          className={`px-2 py-2.5 text-right whitespace-nowrap ${
                            changed ? 'bg-[#fff9db] dark:bg-[#3d3826]' : ''
                          }`}
                        >
                          {m.hasData ? (
                            <span className="text-[#1c7ed6] dark:text-[#74c0fc]">
                              {formatNumber(m.combinedRemaining)}
                            </span>
                          ) : (
                            <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-right border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#1c7ed6] dark:text-[#74c0fc] whitespace-nowrap">
                      {formatNumber(matrix.annualCombinedRemaining)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 모바일 전용: 월별 변경 내역 리스트 (가로 잘림 없음) */}
          <div className="md:hidden rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
            {savedMonths.map((m) => (
              <button
                key={m.month}
                type="button"
                disabled={!onSelectMonth}
                onClick={() => onSelectMonth?.(m.month)}
                className={`w-full px-4 py-3 flex items-center justify-between gap-2 text-left tabular-nums ${
                  onSelectMonth ? 'active:bg-[#f2f2f7] dark:active:bg-[#2c2c2e] cursor-pointer' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">
                      {m.month}월
                    </span>
                    {m.combinedDeltaFromPrev !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          m.combinedDeltaFromPrev > 0
                            ? 'bg-[#e7f3ef] text-[#2b6f47] dark:bg-[#1f352b] dark:text-[#57c283]'
                            : m.combinedDeltaFromPrev < 0
                              ? 'bg-[#fff5f5] text-[#c92a2a] dark:bg-[#3a1f1f] dark:text-[#ff8787]'
                              : 'bg-[#f2f2f7] text-[#8e8e93] dark:bg-[#2c2c2e] dark:text-[#98989d]'
                        }`}
                      >
                        {formatSignedShort(m.combinedDeltaFromPrev)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] mt-0.5">
                    상민 {formatCompactKrw(m.sangminRemaining)} · 은지 {formatCompactKrw(m.eunjiRemaining)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm font-bold text-[#007aff] dark:text-[#409cff]">
                    {formatKrw(m.combinedRemaining)}
                  </span>
                  {onSelectMonth && <ChevronRight className="w-4 h-4 text-[#aeaeb2]" />}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 상민 / 은지 항목별 연간 변화 */}
      {scope !== 'ALL' && (
        <>
          {/* PC: 항목별 1~12월 매트릭스 */}
          <div className="hidden md:block rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] overflow-hidden">
            {activeOwnerRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#787774] dark:text-[#9b9a97]">
                {year}년에 저장된 {scope === 'SANGMIN' ? '상민' : '은지'} 정산 항목이 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-semibold">
                      <th className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-left min-w-[144px] border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                        항목
                      </th>
                      {matrix.months.map((m) => (
                        <th key={m.month} className="px-2 py-2.5 text-right min-w-[74px] whitespace-nowrap">
                          {onSelectMonth ? (
                            <button
                              type="button"
                              onClick={() => onSelectMonth(m.month)}
                              className="hover:text-[#37352f] dark:hover:text-white hover:underline cursor-pointer"
                            >
                              {m.month}월
                            </button>
                          ) : (
                            `${m.month}월`
                          )}
                        </th>
                      ))}
                      <th className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-right min-w-[92px] border-l border-[#e8e8e5] dark:border-[#2f2f2f]">
                        합계
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#efefec] dark:divide-[#2b2b2b]">
                    {activeOwnerRows.map((row) => (
                      <tr key={row.key}>
                        <td className="sticky left-0 z-10 bg-white dark:bg-[#202020] px-3 py-2 border-r border-[#e8e8e5] dark:border-[#2f2f2f] whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#37352f] dark:text-[#e6e6e4] truncate max-w-[100px]">
                              {row.label}
                            </span>
                            {row.hasVariation && (
                              <span className="px-1 py-0.5 rounded bg-[#fff9db] dark:bg-[#3d3826] text-[9.5px] font-semibold text-[#8f6b00] dark:text-[#ffd43b] shrink-0">
                                변동 {row.changedCount}
                              </span>
                            )}
                          </div>
                        </td>
                        {row.months.map((cell) => {
                          const changed = cell.deltaFromPrev !== null && cell.deltaFromPrev !== 0;
                          return (
                            <td
                              key={cell.month}
                              title={
                                changed
                                  ? `전월 대비 ${formatDeltaBadge(cell.deltaFromPrev)}원`
                                  : undefined
                              }
                              className={`px-2 py-2 text-right whitespace-nowrap ${
                                changed
                                  ? 'bg-[#fff9db] dark:bg-[#3d3826] font-semibold'
                                  : ''
                              }`}
                            >
                              {cell.hasData ? (
                                <span
                                  className={
                                    cell.amount >= 0
                                      ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                                      : 'text-[#37352f] dark:text-[#d1d1d6]'
                                  }
                                >
                                  {formatNumber(cell.amount)}
                                </span>
                              ) : (
                                <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="sticky right-0 z-10 bg-white dark:bg-[#202020] px-3 py-2 text-right border-l border-[#e8e8e5] dark:border-[#2f2f2f] font-semibold text-[#37352f] dark:text-white whitespace-nowrap">
                          {formatNumber(row.annualTotal)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-[#f7f7f5] dark:bg-[#262626] font-bold border-t border-[#d8d8d3] dark:border-[#3c414a]">
                      <td className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 border-r border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white whitespace-nowrap">
                        공동통장 보낼 돈
                      </td>
                      {activeOwnerTotals.months.map((m) => (
                        <td key={m.month} className="px-2 py-2.5 text-right whitespace-nowrap">
                          {m.hasData ? (
                            <span className="text-[#1c7ed6] dark:text-[#74c0fc]">
                              {formatNumber(m.val)}
                            </span>
                          ) : (
                            <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span>
                          )}
                        </td>
                      ))}
                      <td className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 text-right border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#1c7ed6] dark:text-[#74c0fc] whitespace-nowrap">
                        {formatNumber(activeOwnerTotals.annual)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 모바일: 항목별 접기/펼치기 변화 카드 */}
          <div className="md:hidden space-y-2">
            {activeOwnerRows.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-6 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
                {year}년에 저장된 {scope === 'SANGMIN' ? '상민' : '은지'} 정산 항목이 없습니다.
              </div>
            ) : (
              activeOwnerRows.map((row) => {
                const isOpen = expandedKey === row.key;
                const filledMonths = row.months.filter((c) => c.hasData);
                return (
                  <div
                    key={row.key}
                    className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : row.key)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                            {row.label}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                              row.hasVariation
                                ? 'bg-[#fff9db] text-[#8f6b00] dark:bg-[#3d3826] dark:text-[#ffd43b]'
                                : 'bg-[#f2f2f7] text-[#8e8e93] dark:bg-[#2c2c2e] dark:text-[#98989d]'
                            }`}
                          >
                            {row.hasVariation ? `변동 ${row.changedCount}회` : '동일'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] mt-0.5 tabular-nums">
                          월평균 {formatKrw(row.avgAmount)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <span className="text-sm font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">
                          {formatCompactKrw(row.annualTotal)}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-[#8e8e93]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#8e8e93]" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#f2f2f7] dark:divide-[#2c2c2e]/70 bg-[#fbfbfa] dark:bg-[#252528] text-xs tabular-nums">
                        {filledMonths.map((c) => {
                          const changed = c.deltaFromPrev !== null && c.deltaFromPrev !== 0;
                          return (
                            <div
                              key={c.month}
                              className="px-4 py-2 flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-[#636366] dark:text-[#aeaeb2] w-10">
                                {c.month}월
                              </span>
                              <span className="flex-1 text-right font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                                {formatKrw(c.amount)}
                              </span>
                              <span
                                className={`w-16 text-right text-[10.5px] font-semibold ${
                                  changed
                                    ? c.deltaFromPrev! > 0
                                      ? 'text-[#007aff] dark:text-[#409cff]'
                                      : 'text-[#ff3b30] dark:text-[#ff6961]'
                                    : 'text-[#aeaeb2] dark:text-[#636366]'
                                }`}
                              >
                                {formatDeltaBadge(c.deltaFromPrev, true)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
