import { calculatePcPlanTotals } from './calculations';
import type { PcMonthlyPlanItem, PcMonthlySettlementPlan } from '../types/ledger';
import {
  resolveCodeName,
  type CodeDetailItem,
  type PlanItemMaster,
} from '../types/master';
import { pad2 } from '../utils/format';

export interface MobilePlanGroup {
  groupCode: string;
  groupName: string;
  sortOrder: number;
  subtotal: number;
  items: PcMonthlyPlanItem[];
}

export interface OwnerSettlementTotals {
  totalIn: number;
  totalOut: number;
  remaining: number;
}

/**
 * 기준 연월의 직전 연월 계산 (1월 -> 전년도 12월)
 */
export function getPreviousYearMonth(
  year: number,
  month: number,
): { year: number; month: number } {
  if (month <= 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

/**
 * 월정산 항목 마스터가 지정한 연월에 유효(활성 + START_YM~END_YM 범위 내)한지 판정
 */
export function isPlanItemActiveForYm(
  item: Pick<PlanItemMaster, 'active' | 'startYm' | 'endYm'>,
  year: number,
  month: number,
): boolean {
  if (!item.active) return false;
  const targetYm = `${year}-${pad2(month)}`;
  const start = item.startYm.trim();
  const end = item.endYm.trim();
  if (start && targetYm < start) return false;
  if (end && targetYm > end) return false;
  return true;
}

/**
 * 계산기 세부 내역 합계 (원 단위 반올림, 빈/음수 방어 없이 입력값 기준 합산)
 */
export function calculatePlanItemSum(
  details: readonly { amount: number }[],
): number {
  let sum = 0;
  for (const row of details) {
    const val = Math.round(Number(row.amount) || 0);
    if (val > 0) {
      sum += val;
    }
  }
  return sum;
}

/**
 * 개인별 월정산 입금·공제 합계 및 공동통장 보낼 돈(잔액) 계산
 */
export function calculateOwnerSettlement(
  rows: readonly { signCode: 'IN' | 'OUT'; amount: number }[],
): OwnerSettlementTotals {
  let totalIn = 0;
  let totalOut = 0;
  for (const row of rows) {
    const absAmt = Math.abs(Math.round(Number(row.amount) || 0));
    if (row.signCode === 'IN') {
      totalIn += absAmt;
    } else {
      totalOut += absAmt;
    }
  }
  return {
    totalIn,
    totalOut,
    remaining: totalIn - totalOut,
  };
}

/**
 * 모바일 통계 화면용 월정산 항목 그룹핑 (그룹 정렬 순서 + 소계 자동 계산)
 */
export function groupMobilePlanItems(
  items: readonly PcMonthlyPlanItem[],
): MobilePlanGroup[] {
  const map = new Map<string, MobilePlanGroup>();

  for (const item of items) {
    const groupCode = item.mobileGroupCode?.trim() || 'OTHER';
    const groupName = item.mobileGroupName?.trim() || '기타';
    const sortOrder =
      typeof item.mobileGroupSortOrder === 'number' && Number.isFinite(item.mobileGroupSortOrder)
        ? item.mobileGroupSortOrder
        : 999;

    let group = map.get(groupCode);
    if (!group) {
      group = {
        groupCode,
        groupName,
        sortOrder,
        subtotal: 0,
        items: [],
      };
      map.set(groupCode, group);
    } else if (sortOrder < group.sortOrder) {
      group.sortOrder = sortOrder;
    }
    group.items.push(item);
    group.subtotal += Math.round(Number(item.amount) || 0);
  }

  return Array.from(map.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.groupCode.localeCompare(b.groupCode),
  );
}

export interface MonthlyPlanOwnerView {
  items: PcMonthlyPlanItem[];
  hasSaved: boolean;
  remaining: number;
}

export interface MonthlyPlanViewData {
  sangmin: MonthlyPlanOwnerView;
  eunji: MonthlyPlanOwnerView;
  hasAnySaved: boolean;
  combinedRemaining: number;
}

/**
 * 선택한 연월의 월정산 조회용 뷰 모델 생성
 * - 저장된 값이 있으면 해당 항목과 합계를 반환
 * - 저장된 값이 없어도 마스터(또는 최근 저장 월) 기준 빈 템플릿 항목을 반환
 */
export function buildMonthlyPlanViewData(params: {
  pcPlans: readonly PcMonthlySettlementPlan[];
  planItemMasters?: readonly PlanItemMaster[];
  codeDetails?: readonly CodeDetailItem[];
  year: number;
  month: number;
}): MonthlyPlanViewData {
  const { pcPlans, planItemMasters = [], codeDetails = [], year, month } = params;
  const matched = pcPlans.find((p) => p.year === year && p.month === month);

  const buildTemplateForOwner = (owner: '상민' | '은지'): PcMonthlyPlanItem[] => {
    const fromMaster = planItemMasters
      .filter((m) => m.ownerName === owner && m.mobileVisible && isPlanItemActiveForYm(m, year, month))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.itemCode.localeCompare(b.itemCode));

    if (fromMaster.length > 0) {
      return fromMaster.map((m) => {
        const grpDetail = codeDetails.find(
          (d) => d.groupCode === 'MOBILE_GROUP' && d.code === m.mobileGroupCode,
        );
        return {
          label: m.itemName,
          amount: 0,
          itemCode: m.itemCode,
          mobileGroupCode: m.mobileGroupCode,
          mobileGroupName:
            resolveCodeName(codeDetails, 'MOBILE_GROUP', m.mobileGroupCode) || m.mobileGroupCode,
          mobileGroupSortOrder: grpDetail?.sortOrder ?? 99,
          calcTypeCode: m.calcTypeCode,
        };
      });
    }

    const latestPlan = [...pcPlans]
      .sort((a, b) => b.year - a.year || b.month - a.month)
      .find((p) => (owner === '상민' ? p.sangmin.length > 0 : p.eunji.length > 0));
    if (!latestPlan) return [];
    const src = owner === '상민' ? latestPlan.sangmin : latestPlan.eunji;
    return src.map((item) => ({ ...item, amount: 0 }));
  };

  const sangminSaved = Boolean(matched && matched.sangmin.length > 0);
  const eunjiSaved = Boolean(matched && matched.eunji.length > 0);
  const sangminItems = sangminSaved ? matched!.sangmin : buildTemplateForOwner('상민');
  const eunjiItems = eunjiSaved ? matched!.eunji : buildTemplateForOwner('은지');
  const totals = matched
    ? calculatePcPlanTotals(matched)
    : { sangminRemaining: 0, eunjiRemaining: 0, combinedRemaining: 0 };

  return {
    sangmin: { items: sangminItems, hasSaved: sangminSaved, remaining: totals.sangminRemaining },
    eunji: { items: eunjiItems, hasSaved: eunjiSaved, remaining: totals.eunjiRemaining },
    hasAnySaved: sangminSaved || eunjiSaved,
    combinedRemaining: totals.combinedRemaining,
  };
}
