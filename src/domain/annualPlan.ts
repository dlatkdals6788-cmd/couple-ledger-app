import { calculatePcPlanTotals } from './calculations';
import type { PcMonthlyPlanItem, PcMonthlySettlementPlan } from '../types/ledger';
import type { PlanItemMaster } from '../types/master';

export interface AnnualPlanMonthSummary {
  month: number;
  hasData: boolean;
  sangminIn: number;
  sangminOut: number;
  sangminRemaining: number;
  /** 직전 저장된 월 대비 상민 보낼 돈 증감액 (비교 대상 없으면 null) */
  sangminDeltaFromPrev: number | null;
  eunjiIn: number;
  eunjiOut: number;
  eunjiRemaining: number;
  /** 직전 저장된 월 대비 은지 보낼 돈 증감액 (비교 대상 없으면 null) */
  eunjiDeltaFromPrev: number | null;
  combinedRemaining: number;
  /** 직전 저장된 월 대비 부부 합계 증감액 (비교 대상 없으면 null) */
  combinedDeltaFromPrev: number | null;
}

export interface AnnualPlanItemCell {
  month: number;
  amount: number;
  hasData: boolean;
  /** 직전 저장된 월 대비 증감액 (비교 대상 없으면 null) */
  deltaFromPrev: number | null;
}

export interface AnnualPlanItemRow {
  key: string;
  label: string;
  months: AnnualPlanItemCell[];
  annualTotal: number;
  avgAmount: number;
  savedCount: number;
  /** 직전 저장된 월과 금액이 달랐던 횟수 */
  changedCount: number;
  /** 전체 연도 중 변동이 한 번이라도 있었는지 여부 */
  hasVariation: boolean;
  /** 저장된 월 중 절대값 최대 금액 (미니 막대 비율 계산용, 최소 1) */
  maxAbsAmount: number;
}

export interface AnnualPlanMatrix {
  year: number;
  months: AnnualPlanMonthSummary[];
  sangminRows: AnnualPlanItemRow[];
  eunjiRows: AnnualPlanItemRow[];
  savedMonthCount: number;
  annualSangminIn: number;
  annualSangminOut: number;
  annualSangminRemaining: number;
  annualEunjiIn: number;
  annualEunjiOut: number;
  annualEunjiRemaining: number;
  annualCombinedRemaining: number;
  avgCombinedRemaining: number;
}

function sumSign(items: readonly PcMonthlyPlanItem[]): { inSum: number; outSum: number } {
  let inSum = 0;
  let outSum = 0;
  for (const item of items) {
    if (item.amount >= 0) {
      inSum += item.amount;
    } else {
      outSum += Math.abs(item.amount);
    }
  }
  return { inSum, outSum };
}

function buildOwnerItemRows(
  owner: '상민' | '은지',
  yearPlansByMonth: Map<number, PcMonthlySettlementPlan>,
  planItemMasters: readonly PlanItemMaster[],
): AnnualPlanItemRow[] {
  const orderMap = new Map<string, number>();
  const labelMap = new Map<string, string>();
  const seenOrder: string[] = [];

  const ownerMasters = planItemMasters
    .filter((m) => m.ownerName === owner)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.itemCode.localeCompare(b.itemCode));

  for (const m of ownerMasters) {
    const key = m.itemCode || m.itemName.trim();
    if (!orderMap.has(key)) {
      orderMap.set(key, m.sortOrder);
      labelMap.set(key, m.itemName);
    }
  }

  // 해당 연도 월별 데이터 수집
  const monthItemMaps: Map<string, number>[] = [];
  for (let m = 1; m <= 12; m++) {
    const plan = yearPlansByMonth.get(m);
    const items = plan ? (owner === '상민' ? plan.sangmin : plan.eunji) : [];
    const map = new Map<string, number>();
    for (const item of items) {
      const key = item.itemCode || item.label.trim();
      map.set(key, (map.get(key) ?? 0) + item.amount);
      if (!labelMap.has(key)) labelMap.set(key, item.label);
      if (!seenOrder.includes(key)) seenOrder.push(key);
    }
    monthItemMaps.push(map);
  }

  const orderedKeys = [...seenOrder].sort((a, b) => {
    const oa = orderMap.get(a) ?? 9999;
    const ob = orderMap.get(b) ?? 9999;
    if (oa !== ob) return oa - ob;
    return seenOrder.indexOf(a) - seenOrder.indexOf(b);
  });

  return orderedKeys.map((key) => {
    const cells: AnnualPlanItemCell[] = [];
    let annualTotal = 0;
    let savedCount = 0;
    let prevSavedAmount: number | null = null;
    let changedCount = 0;
    let maxAbsAmount = 1;

    for (let m = 1; m <= 12; m++) {
      const map = monthItemMaps[m - 1];
      if (!map.has(key)) {
        cells.push({ month: m, amount: 0, hasData: false, deltaFromPrev: null });
        continue;
      }
      const amount = map.get(key)!;
      const absAmt = Math.abs(amount);
      if (absAmt > maxAbsAmount) maxAbsAmount = absAmt;
      const deltaFromPrev = prevSavedAmount !== null ? amount - prevSavedAmount : null;
      if (deltaFromPrev !== null && deltaFromPrev !== 0) {
        changedCount += 1;
      }
      prevSavedAmount = amount;
      annualTotal += amount;
      savedCount += 1;
      cells.push({ month: m, amount, hasData: true, deltaFromPrev });
    }

    return {
      key,
      label: labelMap.get(key) ?? key,
      months: cells,
      annualTotal,
      avgAmount: savedCount > 0 ? Math.round(annualTotal / savedCount) : 0,
      savedCount,
      changedCount,
      hasVariation: changedCount > 0,
      maxAbsAmount,
    };
  });
}

/**
 * 선택한 연도의 월정산(1~12월) 추이 및 항목별 전월 대비 변동 집계
 */
export function calculateAnnualPlanMatrix(
  pcPlans: readonly PcMonthlySettlementPlan[],
  year: number,
  planItemMasters: readonly PlanItemMaster[] = [],
): AnnualPlanMatrix {
  const yearPlansByMonth = new Map<number, PcMonthlySettlementPlan>();
  for (const plan of pcPlans) {
    if (plan.year === year && plan.month >= 1 && plan.month <= 12) {
      yearPlansByMonth.set(plan.month, plan);
    }
  }

  const months: AnnualPlanMonthSummary[] = [];
  let savedMonthCount = 0;
  let annualSangminIn = 0;
  let annualSangminOut = 0;
  let annualSangminRemaining = 0;
  let annualEunjiIn = 0;
  let annualEunjiOut = 0;
  let annualEunjiRemaining = 0;
  let annualCombinedRemaining = 0;
  let prevSavedSangmin: number | null = null;
  let prevSavedEunji: number | null = null;
  let prevSavedCombined: number | null = null;

  for (let m = 1; m <= 12; m++) {
    const plan = yearPlansByMonth.get(m);
    const hasData = Boolean(plan && (plan.sangmin.length > 0 || plan.eunji.length > 0));
    if (!hasData || !plan) {
      months.push({
        month: m,
        hasData: false,
        sangminIn: 0,
        sangminOut: 0,
        sangminRemaining: 0,
        sangminDeltaFromPrev: null,
        eunjiIn: 0,
        eunjiOut: 0,
        eunjiRemaining: 0,
        eunjiDeltaFromPrev: null,
        combinedRemaining: 0,
        combinedDeltaFromPrev: null,
      });
      continue;
    }

    const sSign = sumSign(plan.sangmin);
    const eSign = sumSign(plan.eunji);
    const totals = calculatePcPlanTotals(plan);
    const sangminDelta =
      prevSavedSangmin !== null ? totals.sangminRemaining - prevSavedSangmin : null;
    const eunjiDelta =
      prevSavedEunji !== null ? totals.eunjiRemaining - prevSavedEunji : null;
    const delta =
      prevSavedCombined !== null ? totals.combinedRemaining - prevSavedCombined : null;

    prevSavedSangmin = totals.sangminRemaining;
    prevSavedEunji = totals.eunjiRemaining;
    prevSavedCombined = totals.combinedRemaining;
    savedMonthCount += 1;
    annualSangminIn += sSign.inSum;
    annualSangminOut += sSign.outSum;
    annualSangminRemaining += totals.sangminRemaining;
    annualEunjiIn += eSign.inSum;
    annualEunjiOut += eSign.outSum;
    annualEunjiRemaining += totals.eunjiRemaining;
    annualCombinedRemaining += totals.combinedRemaining;

    months.push({
      month: m,
      hasData: true,
      sangminIn: sSign.inSum,
      sangminOut: sSign.outSum,
      sangminRemaining: totals.sangminRemaining,
      sangminDeltaFromPrev: sangminDelta,
      eunjiIn: eSign.inSum,
      eunjiOut: eSign.outSum,
      eunjiRemaining: totals.eunjiRemaining,
      eunjiDeltaFromPrev: eunjiDelta,
      combinedRemaining: totals.combinedRemaining,
      combinedDeltaFromPrev: delta,
    });
  }

  return {
    year,
    months,
    sangminRows: buildOwnerItemRows('상민', yearPlansByMonth, planItemMasters),
    eunjiRows: buildOwnerItemRows('은지', yearPlansByMonth, planItemMasters),
    savedMonthCount,
    annualSangminIn,
    annualSangminOut,
    annualSangminRemaining,
    annualEunjiIn,
    annualEunjiOut,
    annualEunjiRemaining,
    annualCombinedRemaining,
    avgCombinedRemaining:
      savedMonthCount > 0 ? Math.round(annualCombinedRemaining / savedMonthCount) : 0,
  };
}
