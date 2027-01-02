import { describe, expect, it } from 'vitest';
import { calculateAnnualPlanMatrix } from '../annualPlan';
import type { PcMonthlySettlementPlan } from '../../types/ledger';
import type { PlanItemMaster } from '../../types/master';

describe('calculateAnnualPlanMatrix 연간 월정산 추이 계산', () => {
  const plans: PcMonthlySettlementPlan[] = [
    {
      year: 2026,
      month: 1,
      sangmin: [
        { itemCode: 'SM_SAL', label: '월급', amount: 3000000 },
        { itemCode: 'SM_CARD', label: '신용카드', amount: -1000000 },
      ],
      eunji: [
        { itemCode: 'EJ_SAL', label: '월급', amount: 2500000 },
        { itemCode: 'EJ_FIX', label: '고정지출', amount: -800000 },
      ],
    },
    {
      year: 2026,
      month: 2,
      sangmin: [
        { itemCode: 'SM_SAL', label: '월급', amount: 3000000 },
        { itemCode: 'SM_CARD', label: '신용카드', amount: -1200000 },
      ],
      eunji: [
        { itemCode: 'EJ_SAL', label: '월급', amount: 2600000 },
        { itemCode: 'EJ_FIX', label: '고정지출', amount: -800000 },
      ],
    },
    {
      year: 2027,
      month: 1,
      sangmin: [{ itemCode: 'SM_SAL', label: '월급', amount: 3500000 }],
      eunji: [],
    },
  ];

  const masters: PlanItemMaster[] = [
    {
      itemCode: 'SM_SAL',
      ownerCode: 'SM',
      ownerName: '상민',
      itemName: '월급',
      signCode: 'IN',
      mobileGroupCode: 'INCOME',
      mobileVisible: true,
      calcTypeCode: 'NONE',
      startYm: '2026-01',
      endYm: '9999-12',
      memo: '',
      active: true,
      sortOrder: 1,
    },
    {
      itemCode: 'SM_CARD',
      ownerCode: 'SM',
      ownerName: '상민',
      itemName: '신용카드',
      signCode: 'OUT',
      mobileGroupCode: 'CARD',
      mobileVisible: true,
      calcTypeCode: 'NONE',
      startYm: '2026-01',
      endYm: '9999-12',
      memo: '',
      active: true,
      sortOrder: 2,
    },
  ];

  it('연도별 1~12월 합계와 직전 월 대비 증감액을 정확히 계산한다', () => {
    const matrix = calculateAnnualPlanMatrix(plans, 2026, masters);
    expect(matrix.savedMonthCount).toBe(2);
    expect(matrix.months[0].combinedRemaining).toBe(3700000);
    expect(matrix.months[0].combinedDeltaFromPrev).toBeNull();
    expect(matrix.months[0].sangminDeltaFromPrev).toBeNull();
    expect(matrix.months[0].eunjiDeltaFromPrev).toBeNull();
    expect(matrix.months[1].combinedRemaining).toBe(3600000);
    expect(matrix.months[1].combinedDeltaFromPrev).toBe(-100000);
    expect(matrix.months[1].sangminDeltaFromPrev).toBe(-200000);
    expect(matrix.months[1].eunjiDeltaFromPrev).toBe(100000);
    expect(matrix.months[2].hasData).toBe(false);
    expect(matrix.annualCombinedRemaining).toBe(7300000);
    expect(matrix.avgCombinedRemaining).toBe(3650000);
  });

  it('항목별 변동 횟수와 월별 차이, 최대 절대값을 추적한다', () => {
    const matrix = calculateAnnualPlanMatrix(plans, 2026, masters);
    const smSal = matrix.sangminRows.find((r) => r.key === 'SM_SAL')!;
    const smCard = matrix.sangminRows.find((r) => r.key === 'SM_CARD')!;
    expect(smSal.changedCount).toBe(0);
    expect(smSal.hasVariation).toBe(false);
    expect(smSal.annualTotal).toBe(6000000);
    expect(smSal.maxAbsAmount).toBe(3000000);
    expect(smCard.changedCount).toBe(1);
    expect(smCard.hasVariation).toBe(true);
    expect(smCard.months[1].deltaFromPrev).toBe(-200000);
    expect(smCard.maxAbsAmount).toBe(1200000);
  });
});
