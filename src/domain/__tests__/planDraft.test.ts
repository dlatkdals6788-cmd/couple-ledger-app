import { describe, expect, it } from 'vitest';
import { buildDraftRowsForMonth } from '../planDraft';
import type { PlanItemMaster } from '../../types/master';

describe('buildDraftRowsForMonth 월정산 초안 생성', () => {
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
      sortOrder: 1,
      active: true,
    },
    {
      itemCode: 'EJ_FIX',
      ownerCode: 'EJ',
      ownerName: '은지',
      itemName: '고정지출',
      signCode: 'OUT',
      mobileGroupCode: 'FIXED',
      mobileVisible: true,
      calcTypeCode: 'FIXED',
      startYm: '2026-01',
      endYm: '9999-12',
      memo: '',
      sortOrder: 2,
      active: true,
    },
    {
      itemCode: 'EJ_OLD',
      ownerCode: 'EJ',
      ownerName: '은지',
      itemName: '구카드',
      signCode: 'OUT',
      mobileGroupCode: 'CARD',
      mobileVisible: true,
      calcTypeCode: 'NONE',
      startYm: '2025-01',
      endYm: '2026-12',
      memo: '',
      sortOrder: 3,
      active: true,
    },
  ];

  it('유효기간 내 항목만 포함하고 저장된 금액을 매핑한다', () => {
    const rows = buildDraftRowsForMonth(
      masters,
      [
        {
          plan_yr: 2027,
          plan_mm: 1,
          owner_nm: '상민',
          item_cd: 'SM_SAL',
          item_nm: '월급',
          sign_cd: 'IN',
          plan_amt: 3000000,
          sort_no: 1,
        },
      ],
      2027,
      1,
    );

    expect(rows.map((r) => [r.ownerName, r.itemName, r.amount])).toEqual([
      ['상민', '월급', 3000000],
      ['은지', '고정지출', 0],
    ]);
  });

  it('유효기간이 끝난 항목이라도 이미 저장된 레거시 금액이 있으면 누락하지 않는다', () => {
    const rows = buildDraftRowsForMonth(
      masters,
      [
        {
          plan_yr: 2027,
          plan_mm: 1,
          owner_nm: '은지',
          item_cd: 'EJ_OLD',
          item_nm: '구카드',
          sign_cd: 'OUT',
          plan_amt: 150000,
          sort_no: 3,
        },
      ],
      2027,
      1,
    );

    expect(rows.some((r) => r.itemCode === 'EJ_OLD' && r.amount === 150000)).toBe(true);
  });
});
