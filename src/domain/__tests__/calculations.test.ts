import { describe, expect, it } from 'vitest';
import {
  CODE_MASTER_SEED,
  createSeedEntries,
  createSeedPcMonthlyPlans,
} from '../../data/seed';
import {
  calculateAccountBalanceUpTo,
  calculateAccountMonthlySummary,
  calculateAccountYearlySummary,
  calculateAnnualAccountMatrix,
  calculateMonthlyDailySummaries,
  calculateMonthlyExternalFlow,
  calculatePcPlanTotals,
  calculateScopedAnnualCashFlow,
  calculateStatsAggregation,
  createTransferPair,
  evalCalcExpression,
  filterAccountsByScope,
  getAccountEntriesWithRunningBalance,
  getAssetGroupNames,
} from '../calculations';
import { generateSortKey } from '../sortKey';

describe('가계부 순수 계산 로직 검산', () => {
  it('정렬기준(sortKey)은 월(2자리)+일(2자리)+유형코드를 조합한다', () => {
    expect(generateSortKey(1, 5, 'A')).toBe('0105A');
    expect(generateSortKey(12, 25, 'F')).toBe('1225F');
  });

  it('내부 이체는 같은 transferGroupId를 가진 출금/입금 2건을 생성하며 순자산 합계 변동은 0원이다', () => {
    const [outRow, inRow] = createTransferPair(
      {
        year: 2027,
        month: 1,
        day: 6,
        fromCode: 'A',
        toCode: 'B',
        amount: 200000,
        desc: '여행통장 월 이체',
        memo: '',
      },
      'tr-1',
      'grp-1',
    );

    expect(outRow.code).toBe('A');
    expect(outRow.withdraw).toBe(200000);
    expect(outRow.deposit).toBe(0);
    expect(outRow.sortKey).toBe('0106A');

    expect(inRow.code).toBe('B');
    expect(inRow.deposit).toBe(200000);
    expect(inRow.withdraw).toBe(0);
    expect(inRow.sortKey).toBe('0106B');

    expect(outRow.transferGroupId).toBe(inRow.transferGroupId);
  });

  it('같은 통장으로 이체하거나 0원 이하 금액이면 에러를 발생시킨다', () => {
    expect(() =>
      createTransferPair(
        {
          year: 2027,
          month: 1,
          day: 6,
          fromCode: 'A',
          toCode: 'A',
          amount: 10000,
          desc: '동일 통장',
          memo: '',
        },
        'tr-err',
        'grp-err',
      ),
    ).toThrow();
  });

  it('당월 외부 입출금 합계는 내부 이체를 이중 집계에서 제외한다', () => {
    const entries = createSeedEntries();
    // 2027-01 외부 입금: 2,500,000 + 12,000 = 2,512,000
    // 2027-01 외부 출금: 35,000 + 45,000 + 15,000 + 80,000 + 32,000 = 207,000
    const flow = calculateMonthlyExternalFlow(entries, 2027, 1);
    expect(flow.inSum).toBe(2512000);
    expect(flow.outSum).toBe(207000);
    expect(flow.net).toBe(2305000);

    const daily = calculateMonthlyDailySummaries(entries, 2027, 1);
    expect(daily[5].extIn).toBe(2500000);
    expect(daily[5].extOut).toBe(35000);
    expect(daily[6].hasTransfer).toBe(true);
    expect(daily[6].extIn).toBe(0);
  });

  it('통장별 누적잔액과 월별·연별 요약 잔액이 100% 일치한다', () => {
    const entries = createSeedEntries();
    // 저금통장(A): 2026-12(+2,000,000) + 2027-01(+2,500,000 -200,000 -400,000 -300,000 -500,000 +12,000) = 3,112,000
    const runningA = getAccountEntriesWithRunningBalance(entries, 'A');
    const janLastA = runningA.filter((e) => e.year === 2027 && e.month === 1).at(-1);
    expect(janLastA?.runningBalance).toBe(3112000);
    expect(calculateAccountBalanceUpTo(entries, 'A', 2027, 1)).toBe(3112000);

    const monthlyA = calculateAccountMonthlySummary(entries, 'A', 2027);
    expect(monthlyA[0].endingBalance).toBe(3112000);

    const yearlyD = calculateAccountYearlySummary(entries, 'D', [2025, 2026, 2027]);
    // 비상금(D): 2025(+1,000,000) -> 2026(+9,000,000 => 10,000,000) -> 2027(변동 0 => 10,000,000)
    expect(yearlyD.map((r) => r.endingBalance)).toEqual([1000000, 10000000, 10000000]);
  });

  it('B19~Q32 집계표 합계와 B3~N16 PC 정산 합계를 정확히 계산한다', () => {
    const entries = createSeedEntries();
    const stats = calculateStatsAggregation(entries, CODE_MASTER_SEED, 2027, 1);
    const byCode = Object.fromEntries(stats.map((s) => [s.account.code, s.endingBalance]));
    expect(byCode).toEqual({
      A: 3112000,
      B: 420000,
      C: 173000,
      D: 10000000,
      E: 400000,
      F: 500000,
    });

    const plan = createSeedPcMonthlyPlans()[0];
    const totals = calculatePcPlanTotals(plan);
    expect(totals.sangminRemaining).toBe(1300000);
    expect(totals.eunjiRemaining).toBe(1200000);
    expect(totals.combinedRemaining).toBe(2500000);
  });

  it('금액 계산기 키패드 사칙연산 평가기가 연산자 우선순위를 지켜 계산한다', () => {
    expect(evalCalcExpression('10000+25000')).toBe(35000);
    expect(evalCalcExpression('50000-12000')).toBe(38000);
    expect(evalCalcExpression('10000+2000×3')).toBe(16000);
    expect(evalCalcExpression('90000÷3')).toBe(30000);
    expect(evalCalcExpression('')).toBe(0);
  });

  it('2025년 시트 기초 이월 잔액(openingBalances)이 누적 잔액·거래별 잔액·집계표에 정확히 합산된다', () => {
    const entries = createSeedEntries();
    const openings = [
      { year: 2025, month: 10, code: 'A', amount: 1000000 },
      { year: 2025, month: 12, code: 'B', amount: 5000 },
    ];

    expect(calculateAccountBalanceUpTo(entries, 'A', 2025, 9, openings)).toBe(0);
    expect(calculateAccountBalanceUpTo(entries, 'A', 2025, 10, openings)).toBe(1000000);
    expect(calculateAccountBalanceUpTo(entries, 'A', 2027, 1, openings)).toBe(4112000);

    const runningA = getAccountEntriesWithRunningBalance(entries, 'A', openings);
    expect(runningA[runningA.length - 1].runningBalance).toBe(6512000);

    const stats = calculateStatsAggregation(entries, CODE_MASTER_SEED, 2027, 1, openings);
    const byCode = Object.fromEntries(stats.map((s) => [s.account.code, s.endingBalance]));
    expect(byCode.A).toBe(4112000);
    expect(byCode.B).toBe(425000);
  });

  it('자산별(accountCode) 달력 필터는 해당 통장의 이체 입출금까지 포함해 집계한다', () => {
    const entries = createSeedEntries();
    // 2027-01 여행통장(B): 01-06 A->B 200,000 입금, 01-16 80,000 출금
    const flowB = calculateMonthlyExternalFlow(entries, 2027, 1, 'B');
    expect(flowB.inSum).toBe(200000);
    expect(flowB.outSum).toBe(80000);
    expect(flowB.net).toBe(120000);

    const dailyB = calculateMonthlyDailySummaries(entries, 2027, 1, 'B');
    expect(dailyB[6].extIn).toBe(200000);
    expect(dailyB[6].hasTransfer).toBe(true);
    expect(dailyB[16].extOut).toBe(80000);
    expect(dailyB[5].extIn).toBe(0);
  });

  it('1~12월 연간 통장 매트릭스는 미실현 월을 0으로 표시하고 거래가 있는 월만 누적잔액을 보여준다', () => {
    const entries = createSeedEntries();
    const matrix = calculateAnnualAccountMatrix(entries, CODE_MASTER_SEED, 2027);
    expect(matrix.year).toBe(2027);
    expect(matrix.rows).toHaveLength(6);
    expect(matrix.monthTotals).toHaveLength(12);

    const rowA = matrix.rows.find((r) => r.account.code === 'A');
    expect(rowA?.months[0].endingBalance).toBe(3112000);
    expect(rowA?.months[0].hasActivity).toBe(true);
    expect(rowA?.months[1].endingBalance).toBe(5512000);
    expect(rowA?.months[1].hasActivity).toBe(true);
    // 3월~12월은 미실현 월 -> 0
    for (let i = 2; i < 12; i++) {
      expect(rowA?.months[i].endingBalance).toBe(0);
      expect(rowA?.months[i].hasActivity).toBe(false);
      expect(matrix.monthTotals[i].endingBalance).toBe(0);
    }
    // 2027년 A 입금 합계: 1월(2,500,000 + 12,000) + 2월(2,400,000) = 4,912,000
    expect(rowA?.annualInSum).toBe(4912000);
    expect(rowA?.annualOutSum).toBe(1400000);
    expect(rowA?.yearEndBalance).toBe(5512000);
    expect(matrix.monthTotals[0].endingBalance).toBe(
      3112000 + 420000 + 173000 + 10000000 + 400000 + 500000,
    );
    expect(matrix.grandYearEndBalance).toBe(matrix.monthTotals[1].endingBalance);

    // 4월에 A에서 5,000원 출금 시: 3월=0, 4월=5,507,000, 5~12월=0, 연말=5,507,000
    const withApril = [
      ...entries,
      {
        id: 'apr-test',
        year: 2027,
        month: 4,
        day: 10,
        code: 'A',
        deposit: 0,
        withdraw: 5000,
        desc: '4월 출금 테스트',
        memo: '',
        sortKey: '0410A',
        transferGroupId: '',
      },
    ];
    const mApr = calculateAnnualAccountMatrix(withApril, CODE_MASTER_SEED, 2027);
    const rowAApr = mApr.rows.find((r) => r.account.code === 'A');
    expect(rowAApr?.months[2].endingBalance).toBe(0);
    expect(rowAApr?.months[3].endingBalance).toBe(5507000);
    expect(rowAApr?.months[4].endingBalance).toBe(0);
    expect(rowAApr?.yearEndBalance).toBe(5507000);
  });

  it('자산그룹 동적 추출(전체/공동 통장/저축 · 투자/커스텀) 및 그룹 경계 이체 현금흐름 검산', () => {
    expect(getAssetGroupNames(CODE_MASTER_SEED)).toEqual(['공동 통장', '저축 · 투자']);
    expect(filterAccountsByScope(CODE_MASTER_SEED, '공동 통장').map((a) => a.code)).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
    expect(filterAccountsByScope(CODE_MASTER_SEED, '저축 · 투자').map((a) => a.code)).toEqual([
      'E',
      'F',
    ]);

    // 커스텀 그룹도 하드코딩 없이 그대로 인식되는지 검증
    const withCustom = [
      ...CODE_MASTER_SEED,
      { code: 'G', name: '외화계좌', group: '외화 · 코인', memo: '', active: true, sortOrder: 7 },
    ];
    expect(getAssetGroupNames(withCustom)).toEqual(['공동 통장', '저축 · 투자', '외화 · 코인']);
    expect(filterAccountsByScope(withCustom, '외화 · 코인').map((a) => a.code)).toEqual(['G']);

    const entries = createSeedEntries();
    // 1월: 공동 통장(A) -> 저축 · 투자(F) 500,000원 이체 추가
    const pair = createTransferPair(
      {
        year: 2027,
        month: 1,
        day: 20,
        fromCode: 'A',
        toCode: 'F',
        amount: 500000,
        desc: '그룹 간 이체 테스트',
        memo: '',
      },
      'tr-test-grp',
      'tg-test-grp',
    );
    const withTransfer = [...entries, ...pair];

    const allFlow = calculateScopedAnnualCashFlow(withTransfer, CODE_MASTER_SEED, 2027, 'ALL');
    const sharedFlow = calculateScopedAnnualCashFlow(withTransfer, CODE_MASTER_SEED, 2027, '공동 통장');
    const saveInvestFlow = calculateScopedAnnualCashFlow(withTransfer, CODE_MASTER_SEED, 2027, '저축 · 투자');

    const baseAll = calculateScopedAnnualCashFlow(entries, CODE_MASTER_SEED, 2027, 'ALL');
    const baseShared = calculateScopedAnnualCashFlow(entries, CODE_MASTER_SEED, 2027, '공동 통장');
    const baseSaveInvest = calculateScopedAnnualCashFlow(entries, CODE_MASTER_SEED, 2027, '저축 · 투자');

    // 전체에서는 내부이체 상쇄 -> 1월 입·출금 변동 없음
    expect(allFlow.months[0].inSum).toBe(baseAll.months[0].inSum);
    expect(allFlow.months[0].outSum).toBe(baseAll.months[0].outSum);

    // 공동 통장에서는 출금 +500,000 반영
    expect(sharedFlow.months[0].outSum).toBe(baseShared.months[0].outSum + 500000);
    // 저축 · 투자에서는 입금 +500,000 반영
    expect(saveInvestFlow.months[0].inSum).toBe(baseSaveInvest.months[0].inSum + 500000);

    // 미도래 월(3~12월)은 hasActivity=false, endingBalance=0
    expect(allFlow.months[2].hasActivity).toBe(false);
    expect(allFlow.months[2].endingBalance).toBe(0);
    expect(saveInvestFlow.months[2].endingBalance).toBe(0);
  });
});
