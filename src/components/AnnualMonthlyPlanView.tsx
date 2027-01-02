import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import {
  calculateAnnualPlanMatrix,
  type AnnualPlanItemRow,
} from '../domain/annualPlan';
import { getOwnerOrder, type PlanOwner } from '../domain/ownerOrder';
import type { PcMonthlySettlementPlan } from '../types/ledger';
import type { PlanItemMaster } from '../types/master';
import { formatCompactKrw, formatKrw, formatNumber } from '../utils/format';

type AnnualPlanScope = 'ALL' | 'SANGMIN' | 'EUNJI';
type MobileItemMode = 'table' | 'card';

interface AnnualMonthlyPlanViewProps {
  year: number;
  pcPlans: readonly PcMonthlySettlementPlan[];
  planItemMasters?: readonly PlanItemMaster[];
  primaryOwner?: PlanOwner;
  onSelectMonth?: (month: number) => void;
}

function ownerToScope(owner: PlanOwner): AnnualPlanScope {
  return owner === '은지' ? 'EUNJI' : 'SANGMIN';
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
 * - 상단: 3종 요약 + 1~12월 공동 입금 추이 막대
 * - 기본: 로그인 사용자 항목별 월별 데이터 (표 | 카드 전환 · 변동만 필터)
 * - 합계: 부부 전체 월별 요약 변화표
 */
export function AnnualMonthlyPlanView({
  year,
  pcPlans,
  planItemMasters = [],
  primaryOwner = '상민',
  onSelectMonth,
}: AnnualMonthlyPlanViewProps) {
  const ownerOrder = useMemo(() => getOwnerOrder(primaryOwner), [primaryOwner]);
  const [scope, setScope] = useState<AnnualPlanScope>(() => ownerToScope(primaryOwner));
  const userSwitchedScopeRef = useRef(false);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [mobileItemMode, setMobileItemMode] = useState<MobileItemMode>('table');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!userSwitchedScopeRef.current) {
      setScope(ownerToScope(primaryOwner));
    }
  }, [primaryOwner]);

  const matrix = useMemo(
    () => calculateAnnualPlanMatrix(pcPlans, year, planItemMasters),
    [pcPlans, year, planItemMasters],
  );

  const maxCombinedBar = useMemo(() => {
    const vals = matrix.months.map(
      (m) => Math.max(0, m.sangminRemaining) + Math.max(0, m.eunjiRemaining),
    );
    return Math.max(...vals, 1);
  }, [matrix.months]);

  const savedMonths = useMemo(() => matrix.months.filter((m) => m.hasData), [matrix.months]);

  const activeOwnerName: PlanOwner = scope === 'EUNJI' ? '은지' : '상민';
  const activeOwnerRows: readonly AnnualPlanItemRow[] =
    scope === 'SANGMIN' ? matrix.sangminRows : scope === 'EUNJI' ? matrix.eunjiRows : [];
  const displayedRows = useMemo(
    () => (onlyChanged ? activeOwnerRows.filter((r) => r.hasVariation) : activeOwnerRows),
    [activeOwnerRows, onlyChanged],
  );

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
            deltaFromPrev: m.sangminDeltaFromPrev,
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
            deltaFromPrev: m.eunjiDeltaFromPrev,
          })),
        };

  const savedOwnerTotals = useMemo(
    () => activeOwnerTotals.months.filter((m) => m.hasData),
    [activeOwnerTotals.months],
  );

  const scopeButtons: readonly { key: AnnualPlanScope; label: string }[] = useMemo(
    () => [
      { key: ownerToScope(ownerOrder[0]), label: ownerOrder[0] },
      { key: ownerToScope(ownerOrder[1]), label: ownerOrder[1] },
      { key: 'ALL', label: '합계' },
    ],
    [ownerOrder],
  );

  const pcSummaryRows = useMemo(() => {
    const buildRows = (owner: PlanOwner) =>
      owner === '상민'
        ? ([
            ['상민 입금', matrix.months.map((m) => (m.hasData ? m.sangminIn : null)), matrix.annualSangminIn, 'text-[#1c7ed6] dark:text-[#74c0fc]', false],
            ['상민 공제', matrix.months.map((m) => (m.hasData ? m.sangminOut : null)), matrix.annualSangminOut, 'text-[#787774] dark:text-[#9b9a97]', false],
            ['상민 보낼 돈', matrix.months.map((m) => (m.hasData ? m.sangminRemaining : null)), matrix.annualSangminRemaining, 'font-bold text-[#37352f] dark:text-white', true],
          ] as const)
        : ([
            ['은지 입금', matrix.months.map((m) => (m.hasData ? m.eunjiIn : null)), matrix.annualEunjiIn, 'text-[#2b6f47] dark:text-[#57c283]', false],
            ['은지 공제', matrix.months.map((m) => (m.hasData ? m.eunjiOut : null)), matrix.annualEunjiOut, 'text-[#787774] dark:text-[#9b9a97]', false],
            ['은지 보낼 돈', matrix.months.map((m) => (m.hasData ? m.eunjiRemaining : null)), matrix.annualEunjiRemaining, 'font-bold text-[#37352f] dark:text-white', true],
          ] as const);

    return [...buildRows(ownerOrder[0]), ...buildRows(ownerOrder[1])];
  }, [matrix, ownerOrder]);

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

      {/* 컴팩트 1~12월 공동 입금 추이 막대 (항상 유지) */}
      <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] px-3.5 py-3 md:p-4 space-y-2 shadow-2xs md:shadow-none">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
            {year}년 월별 공동 입금 추이
          </span>
          <div className="flex items-center gap-2.5 text-[11px] text-[#636366] dark:text-[#98989d]">
            {ownerOrder.map((name) => (
              <span key={name} className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-xs ${
                    name === '상민'
                      ? 'bg-[#2f78d6] dark:bg-[#5ea0f5]'
                      : 'bg-[#2b8a62] dark:bg-[#57c283]'
                  }`}
                />
                {name}
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-12 gap-1 md:gap-2 items-end h-24 pt-1">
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
                    ? `${m.month}월 · ${ownerOrder
                        .map(
                          (name) =>
                            `${name} ${formatKrw(name === '상민' ? m.sangminRemaining : m.eunjiRemaining)}`,
                        )
                        .join(' / ')}`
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

      {/* 구분 · 변동만 필터 · 모바일 표/카드 전환 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {scopeButtons.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                userSwitchedScopeRef.current = true;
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

        {scope !== 'ALL' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={onlyChanged}
              onClick={() => {
                setOnlyChanged((v) => !v);
                setExpandedKey(null);
              }}
              className={`px-2.5 py-1.5 rounded-full md:rounded-md text-[11px] font-semibold cursor-pointer transition whitespace-nowrap border ${
                onlyChanged
                  ? 'bg-[#fff3bf] dark:bg-[#4a3f1f] border-[#e6c453] dark:border-[#8f7426] text-[#7a5b00] dark:text-[#ffd43b]'
                  : 'bg-white dark:bg-[#1c1c1e] md:bg-[#f7f7f5] md:dark:bg-[#262626] border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#2c2c2e] md:dark:border-[#383838] text-[#636366] md:text-[#5a5854] dark:text-[#aeaeb2]'
              }`}
            >
              변동만
            </button>

            <div className="md:hidden inline-flex bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setMobileItemMode('table')}
                className={`px-2 py-1 rounded-md cursor-pointer transition whitespace-nowrap ${
                  mobileItemMode === 'table'
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-2xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                표
              </button>
              <button
                type="button"
                onClick={() => setMobileItemMode('card')}
                className={`px-2 py-1 rounded-md cursor-pointer transition whitespace-nowrap ${
                  mobileItemMode === 'card'
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-2xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                카드
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 합계 요약 */}
      {scope === 'ALL' && (
        <>
          {/* PC 전용: 1~12월 합계 요약 매트릭스 */}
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
                  {pcSummaryRows.map(([label, vals, total, cls, highlight]) => (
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

          {/* 모바일 전용: 월별 합계 리스트 */}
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
                    {ownerOrder
                      .map(
                        (name) =>
                          `${name} ${formatCompactKrw(name === '상민' ? m.sangminRemaining : m.eunjiRemaining)}`,
                      )
                      .join(' · ')}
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
        </>
      )}

      {/* 상민 / 은지 항목별 월별 데이터 */}
      {scope !== 'ALL' && (
        <>
          {/* PC: 항목별 1~12월 매트릭스 */}
          <div className="hidden md:block rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] overflow-hidden">
            {displayedRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#787774] dark:text-[#9b9a97]">
                {onlyChanged
                  ? `${year}년 ${activeOwnerName} 항목 중 변동된 내역이 없습니다.`
                  : `${year}년에 저장된 ${activeOwnerName} 정산 항목이 없습니다.`}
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
                      <th className="sticky right-[84px] z-10 bg-[#f7f7f5] dark:bg-[#262626] px-2.5 py-2.5 text-right w-[88px] min-w-[88px] max-w-[88px] border-l border-[#e8e8e5] dark:border-[#2f2f2f]">
                        합계
                      </th>
                      <th className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-2.5 py-2.5 text-right w-[84px] min-w-[84px] max-w-[84px] border-l border-[#e8e8e5] dark:border-[#2f2f2f]">
                        월평균
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#efefec] dark:divide-[#2b2b2b]">
                    {displayedRows.map((row) => (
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
                              className={`px-2 py-2 text-right whitespace-nowrap align-top ${
                                changed
                                  ? 'bg-[#fff9db] dark:bg-[#3d3826] font-semibold'
                                  : ''
                              }`}
                            >
                              {cell.hasData ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span
                                    className={
                                      cell.amount >= 0
                                        ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                                        : 'text-[#37352f] dark:text-[#d1d1d6]'
                                    }
                                  >
                                    {formatNumber(cell.amount)}
                                  </span>
                                  {changed && (
                                    <span
                                      className={`text-[9.5px] font-semibold mt-0.5 ${
                                        cell.deltaFromPrev! > 0
                                          ? 'text-[#007aff] dark:text-[#409cff]'
                                          : 'text-[#ff3b30] dark:text-[#ff6961]'
                                      }`}
                                    >
                                      {formatDeltaBadge(cell.deltaFromPrev, true)}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="sticky right-[84px] z-10 bg-white dark:bg-[#202020] px-2.5 py-2 text-right w-[88px] min-w-[88px] max-w-[88px] border-l border-[#e8e8e5] dark:border-[#2f2f2f] font-semibold text-[#37352f] dark:text-white whitespace-nowrap">
                          {formatNumber(row.annualTotal)}
                        </td>
                        <td className="sticky right-0 z-10 bg-white dark:bg-[#202020] px-2.5 py-2 text-right w-[84px] min-w-[84px] max-w-[84px] border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#5a5854] dark:text-[#b8b8b5] whitespace-nowrap">
                          {formatNumber(row.avgAmount)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-[#f7f7f5] dark:bg-[#262626] font-bold border-t border-[#d8d8d3] dark:border-[#3c414a]">
                      <td className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-3 py-2.5 border-r border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white whitespace-nowrap">
                        공동통장 보낼 돈
                      </td>
                      {activeOwnerTotals.months.map((m) => {
                        const changed = m.deltaFromPrev !== null && m.deltaFromPrev !== 0;
                        return (
                          <td
                            key={m.month}
                            title={
                              changed
                                ? `전월 대비 ${formatDeltaBadge(m.deltaFromPrev)}원`
                                : undefined
                            }
                            className={`px-2 py-2.5 text-right whitespace-nowrap align-top ${
                              changed ? 'bg-[#fff9db] dark:bg-[#3d3826]' : ''
                            }`}
                          >
                            {m.hasData ? (
                              <div className="flex flex-col items-end leading-tight">
                                <span className="text-[#1c7ed6] dark:text-[#74c0fc]">
                                  {formatNumber(m.val)}
                                </span>
                                {changed && (
                                  <span
                                    className={`text-[9.5px] font-semibold mt-0.5 ${
                                      m.deltaFromPrev! > 0
                                        ? 'text-[#007aff] dark:text-[#409cff]'
                                        : 'text-[#ff3b30] dark:text-[#ff6961]'
                                    }`}
                                  >
                                    {formatDeltaBadge(m.deltaFromPrev, true)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#c5c5c0] dark:text-[#4f545e]">-</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="sticky right-[84px] z-10 bg-[#f7f7f5] dark:bg-[#262626] px-2.5 py-2.5 text-right w-[88px] min-w-[88px] max-w-[88px] border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#1c7ed6] dark:text-[#74c0fc] whitespace-nowrap">
                        {formatNumber(activeOwnerTotals.annual)}
                      </td>
                      <td className="sticky right-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] px-2.5 py-2.5 text-right w-[84px] min-w-[84px] max-w-[84px] border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-[#e6e6e4] whitespace-nowrap">
                        {formatNumber(activeOwnerTotals.avg)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 모바일: 항목별 월별 표 (좌측 항목 고정만, 우측 고정 없음) */}
          {mobileItemMode === 'table' && (
            <div className="md:hidden rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs">
              {displayedRows.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
                  {onlyChanged
                    ? `${year}년 ${activeOwnerName} 항목 중 변동된 내역이 없습니다.`
                    : `${year}년에 저장된 ${activeOwnerName} 정산 항목이 없습니다.`}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[10.5px] border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-b border-[#e5e5ea] dark:border-[#2c2c2e] text-[#8e8e93] dark:text-[#98989d] font-semibold">
                        <th className="sticky left-0 z-10 bg-[#f9f9fb] dark:bg-[#2c2c2e] px-2 py-2 text-left min-w-[90px] max-w-[104px] border-r border-[#e5e5ea] dark:border-[#38383a]">
                          항목
                        </th>
                        {savedMonths.map((m) => (
                          <th key={m.month} className="px-1.5 py-2 text-right min-w-[64px] whitespace-nowrap">
                            {onSelectMonth ? (
                              <button
                                type="button"
                                onClick={() => onSelectMonth(m.month)}
                                className="text-[#007aff] dark:text-[#409cff] font-bold cursor-pointer"
                              >
                                {m.month}월
                              </button>
                            ) : (
                              `${m.month}월`
                            )}
                          </th>
                        ))}
                        <th className="px-1.5 py-2 text-right min-w-[68px] border-l border-[#e5e5ea] dark:border-[#38383a] whitespace-nowrap">
                          합계
                        </th>
                        <th className="px-2 py-2 text-right min-w-[64px] whitespace-nowrap">
                          월평균
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f2f2f7] dark:divide-[#2c2c2e]">
                      {displayedRows.map((row) => (
                        <tr key={row.key}>
                          <td className="sticky left-0 z-10 bg-white dark:bg-[#1c1c1e] px-2 py-2 border-r border-[#e5e5ea] dark:border-[#38383a] min-w-[90px] max-w-[104px]">
                            <div className="font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                              {row.label}
                            </div>
                          </td>
                          {savedMonths.map((m) => {
                            const cell = row.months[m.month - 1];
                            const changed =
                              cell.hasData &&
                              cell.deltaFromPrev !== null &&
                              cell.deltaFromPrev !== 0;
                            return (
                              <td
                                key={m.month}
                                className={`px-1.5 py-2 text-right whitespace-nowrap align-top ${
                                  changed ? 'bg-[#fff9db] dark:bg-[#3d3826]' : ''
                                }`}
                              >
                                {cell.hasData ? (
                                  <div className="flex flex-col items-end leading-tight">
                                    <span
                                      className={
                                        cell.amount >= 0
                                          ? 'text-[#007aff] dark:text-[#409cff] font-medium'
                                          : 'text-[#1c1c1e] dark:text-[#e5e5ea]'
                                      }
                                    >
                                      {formatNumber(cell.amount)}
                                    </span>
                                    {changed && (
                                      <span
                                        className={`text-[9.5px] font-semibold mt-0.5 ${
                                          cell.deltaFromPrev! > 0
                                            ? 'text-[#007aff] dark:text-[#409cff]'
                                            : 'text-[#ff3b30] dark:text-[#ff6961]'
                                        }`}
                                      >
                                        {formatDeltaBadge(cell.deltaFromPrev, true)}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[#c7c7cc] dark:text-[#636366]">-</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-1.5 py-2 text-right border-l border-[#e5e5ea] dark:border-[#38383a] font-semibold text-[#1c1c1e] dark:text-white whitespace-nowrap align-top">
                            {formatNumber(row.annualTotal)}
                          </td>
                          <td className="px-2 py-2 text-right text-[#636366] dark:text-[#aeaeb2] whitespace-nowrap align-top">
                            {formatNumber(row.avgAmount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-t border-[#d1d1d6] dark:border-[#38383a] font-bold">
                        <td className="sticky left-0 z-10 bg-[#f9f9fb] dark:bg-[#2c2c2e] px-2 py-2.5 border-r border-[#e5e5ea] dark:border-[#38383a] text-[#1c1c1e] dark:text-white whitespace-nowrap">
                          보낼 돈
                        </td>
                        {savedOwnerTotals.map((m) => {
                          const changed = m.deltaFromPrev !== null && m.deltaFromPrev !== 0;
                          return (
                            <td
                              key={m.month}
                              className={`px-1.5 py-2.5 text-right whitespace-nowrap align-top ${
                                changed ? 'bg-[#fff9db] dark:bg-[#3d3826]' : ''
                              }`}
                            >
                              <div className="flex flex-col items-end leading-tight">
                                <span className="text-[#007aff] dark:text-[#409cff]">
                                  {formatNumber(m.val)}
                                </span>
                                {changed && (
                                  <span
                                    className={`text-[9.5px] font-semibold mt-0.5 ${
                                      m.deltaFromPrev! > 0
                                        ? 'text-[#007aff] dark:text-[#409cff]'
                                        : 'text-[#ff3b30] dark:text-[#ff6961]'
                                    }`}
                                  >
                                    {formatDeltaBadge(m.deltaFromPrev, true)}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}
                        <td className="px-1.5 py-2.5 text-right border-l border-[#e5e5ea] dark:border-[#38383a] text-[#007aff] dark:text-[#409cff] whitespace-nowrap align-top">
                          {formatNumber(activeOwnerTotals.annual)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-[#1c1c1e] dark:text-white whitespace-nowrap align-top">
                          {formatNumber(activeOwnerTotals.avg)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 모바일: 항목별 카드 (인라인 미니 막대 스파크라인 + 펼침 상세) */}
          {mobileItemMode === 'card' && (
            <div className="md:hidden space-y-2">
              {displayedRows.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-6 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
                  {onlyChanged
                    ? `${year}년 ${activeOwnerName} 항목 중 변동된 내역이 없습니다.`
                    : `${year}년에 저장된 ${activeOwnerName} 정산 항목이 없습니다.`}
                </div>
              ) : (
                displayedRows.map((row) => {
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
                        className="w-full px-3.5 py-3 space-y-2.5 text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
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
                        </div>

                        {/* 항상 노출되는 월별 미니 막대 스파크라인 */}
                        <div className="flex items-end gap-1.5 h-10 pt-1">
                          {savedMonths.map((m) => {
                            const cell = row.months[m.month - 1];
                            const hasVal = cell.hasData && cell.amount !== 0;
                            const pct = hasVal
                              ? Math.max(18, Math.round((Math.abs(cell.amount) / row.maxAbsAmount) * 100))
                              : 0;
                            const changed =
                              cell.hasData &&
                              cell.deltaFromPrev !== null &&
                              cell.deltaFromPrev !== 0;
                            return (
                              <div
                                key={m.month}
                                className={`flex-1 min-w-0 max-w-[36px] h-full flex flex-col items-center justify-end gap-0.5 rounded-md px-0.5 pt-0.5 ${
                                  changed ? 'bg-[#fff9db] dark:bg-[#3d3826]' : ''
                                }`}
                              >
                                <div className="w-full flex-1 flex items-end justify-center">
                                  {hasVal ? (
                                    <div
                                      className={`w-full max-w-[16px] rounded-t-xs ${
                                        changed
                                          ? 'bg-[#e6a800] dark:bg-[#ffd43b]'
                                          : cell.amount >= 0
                                            ? 'bg-[#007aff]/75 dark:bg-[#409cff]/80'
                                            : 'bg-[#8e8e93]/70 dark:bg-[#98989d]/75'
                                      }`}
                                      style={{ height: `${pct}%` }}
                                    />
                                  ) : (
                                    <div className="w-full max-w-[16px] h-[2px] rounded-full bg-[#e5e5ea] dark:bg-[#38383a]" />
                                  )}
                                </div>
                                <span className="text-[9px] tabular-nums text-[#8e8e93] dark:text-[#98989d] leading-none">
                                  {m.month}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#f2f2f7] dark:divide-[#2c2c2e]/70 bg-[#fbfbfa] dark:bg-[#252528] text-xs tabular-nums">
                          {filledMonths.map((c) => {
                            const changed = c.deltaFromPrev !== null && c.deltaFromPrev !== 0;
                            return (
                              <button
                                key={c.month}
                                type="button"
                                disabled={!onSelectMonth}
                                onClick={() => onSelectMonth?.(c.month)}
                                className={`w-full px-4 py-2 flex items-center justify-between gap-2 text-left ${
                                  onSelectMonth
                                    ? 'active:bg-[#f2f2f7] dark:active:bg-[#2c2c2e] cursor-pointer'
                                    : ''
                                }`}
                              >
                                <span className="font-semibold text-[#636366] dark:text-[#aeaeb2] w-10">
                                  {c.month}월
                                </span>
                                <span className="flex-1 text-right font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                                  {formatKrw(c.amount)}
                                </span>
                                <span
                                  className={`w-14 text-right text-[10.5px] font-semibold ${
                                    changed
                                      ? c.deltaFromPrev! > 0
                                        ? 'text-[#007aff] dark:text-[#409cff]'
                                        : 'text-[#ff3b30] dark:text-[#ff6961]'
                                      : 'text-[#aeaeb2] dark:text-[#636366]'
                                  }`}
                                >
                                  {formatDeltaBadge(c.deltaFromPrev, true)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
