import { describe, expect, it } from 'vitest';
import {
  calculateOwnerSettlement,
  calculatePlanItemSum,
  getPreviousYearMonth,
  groupMobilePlanItems,
  isPlanItemActiveForYm,
} from '../planUtils';

describe('planUtils 월정산 순수 함수 검증', () => {
  it('getPreviousYearMonth: 1월은 전년도 12월, 그 외는 같은 연도 직전 월을 반환한다', () => {
    expect(getPreviousYearMonth(2027, 1)).toEqual({ year: 2026, month: 12 });
    expect(getPreviousYearMonth(2027, 5)).toEqual({ year: 2027, month: 4 });
    expect(getPreviousYearMonth(2026, 12)).toEqual({ year: 2026, month: 11 });
  });

  it('isPlanItemActiveForYm: 활성 여부와 시작/종료 연월(START_YM~END_YM) 범위를 판정한다', () => {
    const activeItem = { active: true, startYm: '2026-03', endYm: '2026-12' };
    expect(isPlanItemActiveForYm(activeItem, 2026, 2)).toBe(false);
    expect(isPlanItemActiveForYm(activeItem, 2026, 3)).toBe(true);
    expect(isPlanItemActiveForYm(activeItem, 2026, 12)).toBe(true);
    expect(isPlanItemActiveForYm(activeItem, 2027, 1)).toBe(false);

    const openEnded = { active: true, startYm: '2025-01', endYm: '' };
    expect(isPlanItemActiveForYm(openEnded, 2027, 6)).toBe(true);

    const inactive = { active: false, startYm: '2025-01', endYm: '' };
    expect(isPlanItemActiveForYm(inactive, 2027, 1)).toBe(false);
  });

  it('calculatePlanItemSum: 양수 세부 항목 금액을 원 단위로 정확히 합산한다', () => {
    expect(
      calculatePlanItemSum([
        { amount: 120000 },
        { amount: 55000 },
        { amount: 0 },
        { amount: -10000 },
      ]),
    ).toBe(175000);
    expect(calculatePlanItemSum([])).toBe(0);
  });

  it('calculateOwnerSettlement: 입금·공제 합계 및 공동통장 보낼 돈을 계산한다', () => {
    expect(
      calculateOwnerSettlement([
        { signCode: 'IN', amount: 3000000 },
        { signCode: 'OUT', amount: 500000 },
        { signCode: 'OUT', amount: -200000 },
      ]),
    ).toEqual({
      totalIn: 3000000,
      totalOut: 700000,
      remaining: 2300000,
    });
  });

  it('groupMobilePlanItems: 그룹 정렬 순서대로 묶고 부호 포함 소계를 계산한다', () => {
    const groups = groupMobilePlanItems([
      {
        label: '신용카드',
        amount: -600000,
        mobileGroupCode: 'CARD',
        mobileGroupName: '카드 결제',
        mobileGroupSortOrder: 3,
      },
      {
        label: '월급',
        amount: 3000000,
        mobileGroupCode: 'INCOME',
        mobileGroupName: '수입',
        mobileGroupSortOrder: 1,
      },
      {
        label: '대출',
        amount: -400000,
        mobileGroupCode: 'FIXED',
        mobileGroupName: '고정지출',
        mobileGroupSortOrder: 2,
      },
      {
        label: '통신비',
        amount: -50000,
        mobileGroupCode: 'FIXED',
        mobileGroupName: '고정지출',
        mobileGroupSortOrder: 2,
      },
      {
        label: '미분류 항목',
        amount: -10000,
      },
    ]);

    expect(groups.map((g) => g.groupCode)).toEqual(['INCOME', 'FIXED', 'CARD', 'OTHER']);
    expect(groups[0].subtotal).toBe(3000000);
    expect(groups[1].subtotal).toBe(-450000);
    expect(groups[1].items).toHaveLength(2);
    expect(groups[3].groupName).toBe('기타');
  });
});
