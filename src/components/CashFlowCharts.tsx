import { useEffect, useMemo, useState } from 'react';
import type {
  AssetScope,
  ScopedAnnualCashFlowResult,
  StatsAccountRow,
} from '../domain/calculations';
import { formatCompactKrw, formatKrw, formatNumber } from '../utils/format';

interface CashFlowDashboardProps {
  year: number;
  month: number;
  scope: AssetScope;
  groupNames: readonly string[];
  onChangeScope: (next: AssetScope) => void;
  aggRows: readonly StatsAccountRow[];
  allAggRows: readonly StatsAccountRow[];
  annualCashFlow: ScopedAnnualCashFlowResult;
  onSelectMonth: (nextMonth: number) => void;
}

const GROUP_COLORS = [
  'bg-[#1c7ed6] dark:bg-[#409cff]',
  'bg-[#e67700] dark:bg-[#ffa94d]',
  'bg-[#2b8a3e] dark:bg-[#51cf66]',
  'bg-[#7048e8] dark:bg-[#9775fa]',
  'bg-[#0ca678] dark:bg-[#38d9a9]',
  'bg-[#495057] dark:bg-[#868e96]',
] as const;

export function getGroupColorClass(groupName: string, groupNames: readonly string[]): string {
  const idx = groupNames.indexOf(groupName);
  return GROUP_COLORS[(idx >= 0 ? idx : 0) % GROUP_COLORS.length];
}

/**
 * PC · 모바일 공통 가시성 중심 현금흐름 대시보드 (순수 반응형 SVG)
 * - 자산그룹별 구성 비중 막대 (그룹 클릭 시 즉시 필터 전환)
 * - 당월 현금흐름 요약 + 입금/출금 비례 막대 + 저축률
 * - 1~12월 입금·출금 묶음 막대 그래프 (월 클릭 시 상세 확인)
 * - 누적 잔액 추이 꺾은선/영역 차트 (실현 월 기준)
 * - 통장별 잔액 비중 및 당월 순증감 막대
 */
export function CashFlowDashboard({
  year,
  month,
  scope,
  groupNames,
  onChangeScope,
  aggRows,
  allAggRows,
  annualCashFlow,
  onSelectMonth,
}: CashFlowDashboardProps) {
  const [inspectedMonth, setInspectedMonth] = useState<number>(month);

  useEffect(() => {
    setInspectedMonth(month);
  }, [month]);

  const activeMonth = useMemo(() => {
    const matched = annualCashFlow.months[month - 1];
    return matched ?? { month, inSum: 0, outSum: 0, net: 0, endingBalance: 0, hasActivity: false };
  }, [annualCashFlow.months, month]);

  const barInspectMonth = useMemo(() => {
    return annualCashFlow.months[inspectedMonth - 1] ?? activeMonth;
  }, [annualCashFlow.months, inspectedMonth, activeMonth]);

  // 자산그룹별 잔액 비중 (전체 보기 & 그룹 2개 이상일 때 표시)
  const groupBreakdown = useMemo(() => {
    const sums = new Map<string, number>();
    for (const name of groupNames) {
      sums.set(name, 0);
    }
    for (const r of allAggRows) {
      const grp = (r.account.group ?? '').trim() || '기타';
      sums.set(grp, (sums.get(grp) ?? 0) + r.endingBalance);
    }
    const items = Array.from(sums.entries()).map(([name, total], idx) => ({
      name,
      total,
      colorClass: GROUP_COLORS[idx % GROUP_COLORS.length],
    }));
    const grandTotal = items.reduce((s, i) => s + i.total, 0);
    const totalPos = items.reduce((s, i) => s + Math.max(0, i.total), 0);
    return {
      grandTotal,
      items: items.map((it) => ({
        ...it,
        pct: totalPos > 0 ? Math.round((Math.max(0, it.total) / totalPos) * 100) : 0,
      })),
    };
  }, [allAggRows, groupNames]);

  const maxMonthlyFlow = useMemo(() => {
    const v = Math.max(
      ...annualCashFlow.months.map((m) => Math.max(m.inSum, m.outSum)),
      1,
    );
    return v;
  }, [annualCashFlow.months]);

  const monthlyMaxBar = Math.max(activeMonth.inSum, activeMonth.outSum, 1);
  const savingsRate =
    activeMonth.inSum > 0
      ? Math.round(((activeMonth.inSum - activeMonth.outSum) / activeMonth.inSum) * 100)
      : null;

  const realizedMonths = useMemo(
    () => annualCashFlow.months.filter((m) => m.hasActivity),
    [annualCashFlow.months],
  );

  // 누적 잔액 추이 SVG 좌표 계산
  const trendGeometry = useMemo(() => {
    const W = 600;
    const H = 190;
    const padL = 52;
    const padR = 18;
    const padT = 18;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = realizedMonths.map((m) => m.endingBalance);
    const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
    const rawMax = vals.length > 0 ? Math.max(...vals) : 1;
    const span = Math.max(rawMax - rawMin, Math.abs(rawMax) * 0.15, 100_000);
    const yMin = rawMin >= 0 ? Math.max(0, rawMin - span * 0.2) : rawMin - span * 0.15;
    const yMax = rawMax + span * 0.15;
    const ySpan = Math.max(yMax - yMin, 1);

    const xForMonth = (m: number) => padL + ((m - 1) / 11) * plotW;
    const yForVal = (v: number) => padT + plotH - ((v - yMin) / ySpan) * plotH;

    const points = realizedMonths.map((m) => ({
      ...m,
      x: xForMonth(m.month),
      y: yForVal(m.endingBalance),
    }));

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const gridTicks = [yMin, yMin + ySpan / 2, yMax].map((v) => ({
      value: v,
      y: yForVal(v),
    }));

    const growthDelta =
      realizedMonths.length > 0
        ? realizedMonths[realizedMonths.length - 1].endingBalance - annualCashFlow.startOfYearBalance
        : 0;

    return { W, H, padL, padR, padT, padB, plotW, plotH, points, linePath, areaPath, gridTicks, growthDelta, xForMonth };
  }, [realizedMonths, annualCashFlow.startOfYearBalance]);

  const scopeTotalBalance = aggRows.reduce((s, r) => s + r.endingBalance, 0);
  const maxAccBalance = Math.max(...aggRows.map((r) => Math.max(0, r.endingBalance)), 1);

  return (
    <div className="space-y-4">
      {/* 1. 자산그룹별 구성 비중 바 (전체 보기 & 그룹 2개 이상일 때 표시) */}
      {scope === 'ALL' && groupBreakdown.items.length >= 2 && (
        <section className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-3 shadow-2xs md:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
              자산 구성 (자산그룹별)
            </h2>
            <span className="text-xs font-bold tabular-nums text-[#1c1c1e] md:text-[#37352f] dark:text-white">
              총 {formatKrw(groupBreakdown.grandTotal)}
            </span>
          </div>

          <div className="w-full h-3.5 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] overflow-hidden flex">
            {groupBreakdown.items.map((grp) => (
              <button
                key={grp.name}
                type="button"
                aria-label={`${grp.name} 보기`}
                onClick={() => onChangeScope(grp.name)}
                className={`h-full transition-all cursor-pointer hover:opacity-90 ${grp.colorClass}`}
                style={{ width: `${grp.pct}%` }}
              />
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
            {groupBreakdown.items.map((grp) => (
              <button
                key={grp.name}
                type="button"
                onClick={() => onChangeScope(grp.name)}
                className="rounded-xl md:rounded-md bg-[#f7f7f5] dark:bg-[#262629] hover:bg-[#efefec] dark:hover:bg-[#2e2e33] px-3 py-2 flex flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2 cursor-pointer transition text-left"
              >
                <span className="flex items-center gap-1.5 min-w-0 max-w-full">
                  <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${grp.colorClass}`} />
                  <span className="font-medium truncate">{grp.name}</span>
                  <span className="text-[11px] text-[#787774] dark:text-[#9b9a97] tabular-nums shrink-0">
                    {grp.pct}%
                  </span>
                </span>
                <span className="font-bold tabular-nums whitespace-nowrap shrink-0 pl-4 sm:pl-0">
                  {formatCompactKrw(grp.total)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 2. 당월 현금흐름 히어로 카드 */}
      <section className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-3.5 shadow-2xs md:shadow-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
              {year}년 {month}월 현금흐름
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-[#f1f1ef] dark:bg-[#2c2c2e] text-[10px] font-semibold text-[#5a5854] dark:text-[#c7c7c4]">
              {scope === 'ALL' ? '전체' : scope}
            </span>
          </div>
          {savingsRate !== null && (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                savingsRate >= 0
                  ? 'bg-[#e7f5ff] dark:bg-[#193047] text-[#1c7ed6] dark:text-[#74c0fc]'
                  : 'bg-[#fff5f5] dark:bg-[#3f2020] text-[#c92a2a] dark:text-[#ff8787]'
              }`}
            >
              저축률 {savingsRate}%
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 md:gap-2.5 tabular-nums">
          <div className="rounded-xl md:rounded-md bg-[#f7f7f5] dark:bg-[#262629] px-2 md:px-3 py-2.5">
            <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">입금</div>
            <div className="text-[12px] sm:text-sm md:text-base font-bold text-[#1c7ed6] dark:text-[#74c0fc] mt-0.5 whitespace-nowrap">
              {formatNumber(activeMonth.inSum)}
            </div>
          </div>
          <div className="rounded-xl md:rounded-md bg-[#f7f7f5] dark:bg-[#262629] px-2 md:px-3 py-2.5">
            <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">출금</div>
            <div className="text-[12px] sm:text-sm md:text-base font-bold text-[#c92a2a] dark:text-[#ff8787] mt-0.5 whitespace-nowrap">
              {formatNumber(activeMonth.outSum)}
            </div>
          </div>
          <div className="rounded-xl md:rounded-md bg-[#f7f7f5] dark:bg-[#262629] px-2 md:px-3 py-2.5">
            <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">순흐름</div>
            <div
              className={`text-[12px] sm:text-sm md:text-base font-bold mt-0.5 whitespace-nowrap ${
                activeMonth.net >= 0
                  ? 'text-[#2b6f47] dark:text-[#57c283]'
                  : 'text-[#c92a2a] dark:text-[#ff8787]'
              }`}
            >
              {activeMonth.net > 0 ? `+${formatNumber(activeMonth.net)}` : formatNumber(activeMonth.net)}
            </div>
          </div>
        </div>

        <div className="space-y-2 text-[11px] tabular-nums">
          <div className="flex items-center gap-2.5">
            <span className="w-8 text-[#787774] dark:text-[#9b9a97] font-medium shrink-0">입금</span>
            <div className="flex-1 h-2.5 rounded-full bg-[#f2f2f7] md:bg-[#efefec] dark:bg-[#2c2c2e] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1c7ed6] dark:bg-[#409cff] transition-all"
                style={{ width: `${Math.round((activeMonth.inSum / monthlyMaxBar) * 100)}%` }}
              />
            </div>
            <span className="w-16 text-right font-semibold text-[#1c7ed6] dark:text-[#74c0fc] shrink-0">
              {formatCompactKrw(activeMonth.inSum)}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-8 text-[#787774] dark:text-[#9b9a97] font-medium shrink-0">출금</span>
            <div className="flex-1 h-2.5 rounded-full bg-[#f2f2f7] md:bg-[#efefec] dark:bg-[#2c2c2e] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#e03131] dark:bg-[#ff6b6b] transition-all"
                style={{ width: `${Math.round((activeMonth.outSum / monthlyMaxBar) * 100)}%` }}
              />
            </div>
            <span className="w-16 text-right font-semibold text-[#c92a2a] dark:text-[#ff8787] shrink-0">
              {formatCompactKrw(activeMonth.outSum)}
            </span>
          </div>
        </div>
      </section>

      {/* 3. 연간 월별 입출금 막대 + 누적 잔액 추이 (PC 2열 · 모바일 1열) */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
        {/* 월별 입금 · 출금 묶음 막대 그래프 */}
        <section className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-2.5 shadow-2xs md:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
              {year}년 월별 입금 · 출금
            </h2>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#1c7ed6] dark:bg-[#409cff]" />
                입금
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#e03131] dark:bg-[#ff6b6b]" />
                출금
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#f7f7f5] dark:bg-[#262629] text-[11px] tabular-nums">
            <span className="font-semibold text-[#37352f] dark:text-white">
              {barInspectMonth.month}월
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[#1c7ed6] dark:text-[#74c0fc] font-medium">
                입 {formatNumber(barInspectMonth.inSum)}
              </span>
              <span className="text-[#c92a2a] dark:text-[#ff8787] font-medium">
                출 {formatNumber(barInspectMonth.outSum)}
              </span>
              <span
                className={`font-bold ${
                  barInspectMonth.net >= 0
                    ? 'text-[#2b6f47] dark:text-[#57c283]'
                    : 'text-[#c92a2a] dark:text-[#ff8787]'
                }`}
              >
                {barInspectMonth.net > 0
                  ? `+${formatNumber(barInspectMonth.net)}`
                  : formatNumber(barInspectMonth.net)}
              </span>
            </div>
          </div>

          <div className="w-full">
            <svg viewBox="0 0 600 190" className="w-full h-auto block" role="img" aria-label={`${year}년 월별 입금 출금 막대 차트`}>
              {[0, 0.5, 1].map((ratio) => {
                const y = 162 - ratio * 142;
                const labelVal = maxMonthlyFlow * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={52}
                      x2={586}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={ratio === 0 ? 0.25 : 0.1}
                      strokeWidth={1}
                    />
                    <text
                      x={46}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      className="fill-[#787774] dark:fill-[#9b9a97] tabular-nums"
                    >
                      {formatCompactKrw(labelVal)}
                    </text>
                  </g>
                );
              })}

              {annualCashFlow.months.map((m, idx) => {
                const slotW = (586 - 52) / 12;
                const cx = 52 + slotW * idx + slotW / 2;
                const barW = Math.min(13, slotW * 0.3);
                const inH = m.inSum > 0 ? Math.max(3, (m.inSum / maxMonthlyFlow) * 142) : 0;
                const outH = m.outSum > 0 ? Math.max(3, (m.outSum / maxMonthlyFlow) * 142) : 0;
                const isSelected = m.month === inspectedMonth;

                return (
                  <g
                    key={m.month}
                    onClick={() => {
                      setInspectedMonth(m.month);
                      onSelectMonth(m.month);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - slotW / 2 + 2}
                      y={12}
                      width={slotW - 4}
                      height={172}
                      rx={6}
                      className={
                        isSelected
                          ? 'fill-[#37352f]/8 dark:fill-white/10'
                          : 'fill-transparent hover:fill-[#37352f]/5 dark:hover:fill-white/5'
                      }
                    />
                    <rect
                      x={cx - barW - 1.5}
                      y={162 - inH}
                      width={barW}
                      height={inH}
                      rx={3}
                      className="fill-[#1c7ed6] dark:fill-[#409cff]"
                      opacity={m.hasActivity ? 1 : 0.25}
                    />
                    <rect
                      x={cx + 1.5}
                      y={162 - outH}
                      width={barW}
                      height={outH}
                      rx={3}
                      className="fill-[#e03131] dark:fill-[#ff6b6b]"
                      opacity={m.hasActivity ? 1 : 0.25}
                    />
                    <text
                      x={cx}
                      y={179}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isSelected ? '700' : '500'}
                      className={
                        isSelected
                          ? 'fill-[#1c1c1e] dark:fill-white'
                          : m.hasActivity
                            ? 'fill-[#5a5854] dark:fill-[#c7c7c4]'
                            : 'fill-[#b4b4b0] dark:fill-[#636366]'
                      }
                    >
                      {m.month}월
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* 누적 잔액 추이 꺾은선/영역 차트 */}
        <section className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-2.5 shadow-2xs md:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
              {year}년 누적 잔액 추이
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                trendGeometry.growthDelta >= 0
                  ? 'bg-[#e7f3ef] dark:bg-[#1f352b] text-[#2b6f47] dark:text-[#57c283]'
                  : 'bg-[#fff5f5] dark:bg-[#3f2020] text-[#c92a2a] dark:text-[#ff8787]'
              }`}
            >
              연간 증감{' '}
              {trendGeometry.growthDelta > 0
                ? `+${formatCompactKrw(trendGeometry.growthDelta)}`
                : formatCompactKrw(trendGeometry.growthDelta)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#f7f7f5] dark:bg-[#262629] text-[11px] tabular-nums">
            <span className="font-semibold text-[#37352f] dark:text-white">
              {barInspectMonth.month}월 말 잔액
            </span>
            <span className="font-bold text-[#37352f] dark:text-white">
              {barInspectMonth.hasActivity ? formatKrw(barInspectMonth.endingBalance) : '0원 (미도래)'}
            </span>
          </div>

          <div className="w-full">
            <svg viewBox={`0 0 ${trendGeometry.W} ${trendGeometry.H}`} className="w-full h-auto block" role="img" aria-label={`${year}년 누적 잔액 추이 차트`}>
              {trendGeometry.gridTicks.map((tick, i) => (
                <g key={i}>
                  <line
                    x1={trendGeometry.padL}
                    x2={trendGeometry.W - trendGeometry.padR}
                    y1={tick.y}
                    y2={tick.y}
                    stroke="currentColor"
                    strokeOpacity={i === 0 ? 0.25 : 0.1}
                    strokeWidth={1}
                  />
                  <text
                    x={trendGeometry.padL - 6}
                    y={tick.y + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    className="fill-[#787774] dark:fill-[#9b9a97] tabular-nums"
                  >
                    {formatCompactKrw(tick.value)}
                  </text>
                </g>
              ))}

              {trendGeometry.areaPath && (
                <path
                  d={trendGeometry.areaPath}
                  className="fill-[#1c7ed6]/12 dark:fill-[#409cff]/18"
                />
              )}

              {trendGeometry.linePath && (
                <path
                  d={trendGeometry.linePath}
                  fill="none"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-[#1c7ed6] dark:stroke-[#409cff]"
                />
              )}

              {trendGeometry.points.map((pt) => {
                const isSelected = pt.month === inspectedMonth;
                return (
                  <g
                    key={pt.month}
                    onClick={() => {
                      setInspectedMonth(pt.month);
                      onSelectMonth(pt.month);
                    }}
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r={10} fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.5 : 4}
                      className="fill-white dark:fill-[#202020] stroke-[#1c7ed6] dark:stroke-[#409cff]"
                      strokeWidth={isSelected ? 3 : 2}
                    />
                  </g>
                );
              })}

              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                const hasAct = annualCashFlow.months[m - 1]?.hasActivity;
                const isSelected = m === inspectedMonth;
                return (
                  <text
                    key={m}
                    x={trendGeometry.xForMonth(m)}
                    y={179}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={isSelected ? '700' : '500'}
                    onClick={() => {
                      setInspectedMonth(m);
                      onSelectMonth(m);
                    }}
                    className={`cursor-pointer ${
                      isSelected
                        ? 'fill-[#1c1c1e] dark:fill-white'
                        : hasAct
                          ? 'fill-[#5a5854] dark:fill-[#c7c7c4]'
                          : 'fill-[#b4b4b0] dark:fill-[#636366]'
                    }`}
                  >
                    {m}월
                  </text>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* 4. 통장별 잔액 · 당월 증감 막대 */}
      <section className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-3 shadow-2xs md:shadow-none">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
            통장별 잔액 · {month}월 증감
          </h2>
          <span className="text-xs font-bold tabular-nums text-[#1c1c1e] md:text-[#37352f] dark:text-white">
            {formatKrw(scopeTotalBalance)}
          </span>
        </div>

        <div className="space-y-3">
          {aggRows.map(({ account, inSum, outSum, endingBalance }) => {
            const pctWidth = Math.max(0, Math.round((Math.max(0, endingBalance) / maxAccBalance) * 100));
            const sharePct =
              scopeTotalBalance > 0
                ? Math.round((Math.max(0, endingBalance) / scopeTotalBalance) * 100)
                : 0;
            const monthNet = inSum - outSum;
            const grpName = (account.group ?? '').trim() || '기타';
            const barColor = getGroupColorClass(grpName, groupNames);
            return (
              <div key={account.code} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#f1f1ef] dark:bg-[#2c2c2e] text-[#5a5854] dark:text-[#d1d1ce] shrink-0">
                      {account.code}
                    </span>
                    <span className="font-semibold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7] truncate">
                      {account.name}
                    </span>
                    <span className="text-[11px] text-[#8e8e93] dark:text-[#98989d] tabular-nums shrink-0">
                      {sharePct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {monthNet !== 0 && (
                      <span
                        className={`text-[11px] font-semibold ${
                          monthNet > 0
                            ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                            : 'text-[#c92a2a] dark:text-[#ff8787]'
                        }`}
                      >
                        {monthNet > 0 ? `+${formatCompactKrw(monthNet)}` : formatCompactKrw(monthNet)}
                      </span>
                    )}
                    <span className="font-bold text-[#1c1c1e] md:text-[#37352f] dark:text-white">
                      {formatKrw(endingBalance)}
                    </span>
                  </div>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#f2f2f7] md:bg-[#efefec] dark:bg-[#2c2c2e] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${pctWidth}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/**
 * 통계 화면 공용 자산그룹 필터 토글 버튼 (전체 + 코드마스터/DB의 자산그룹 동적 표시)
 */
export function AssetScopeToggle({
  scope,
  groupNames,
  onChange,
  compact = false,
}: {
  scope: AssetScope;
  groupNames: readonly string[];
  onChange: (next: AssetScope) => void;
  compact?: boolean;
}) {
  if (groupNames.length < 2) return null;

  const items: readonly [AssetScope, string][] = [
    ['ALL', '전체'],
    ...groupNames.map((g): [AssetScope, string] => [g, g]),
  ];

  return (
    <div
      className={`bg-[#e5e5ea] md:bg-[#f1f1ef] dark:bg-[#2c2c2e] md:dark:bg-[#2a2a2a] p-0.5 rounded-xl md:rounded-lg text-[11px] font-semibold ${
        compact
          ? 'w-full flex items-center gap-0.5 overflow-x-auto [&::-webkit-scrollbar]:hidden'
          : 'inline-flex items-center gap-0.5'
      }`}
    >
      {items.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`px-2.5 py-1 rounded-[9px] md:rounded-md cursor-pointer transition whitespace-nowrap text-center ${
            compact ? 'flex-1 shrink-0' : ''
          } ${
            scope === key
              ? 'bg-white dark:bg-[#404040] text-[#1c1c1e] md:text-[#37352f] dark:text-white shadow-2xs'
              : 'text-[#636366] md:text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
