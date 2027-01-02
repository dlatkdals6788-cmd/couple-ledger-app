import type {
  AccountCode,
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  JournalEntryWithBalance,
  OpeningBalanceItem,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import { generateSortKey } from './sortKey';

/**
 * 거래 정렬 비교 함수 (연 -> 월 -> 일 -> 코드 -> ID 순)
 */
export function compareEntriesAsc(a: JournalEntry, b: JournalEntry): number {
  return (
    a.year - b.year ||
    a.month - b.month ||
    a.day - b.day ||
    a.code.localeCompare(b.code) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * 당월 순수 외부 입금/출금 합계 (내부 이체 transferGroupId 제외 -> 이중 집계 방지)
 */
export interface MonthlyExternalFlow {
  inSum: number;
  outSum: number;
  net: number;
}

export function calculateMonthlyExternalFlow(
  entries: readonly JournalEntry[],
  year: number,
  month: number,
  accountCode?: AccountCode | null,
): MonthlyExternalFlow {
  let inSum = 0;
  let outSum = 0;
  for (const e of entries) {
    if (e.year !== year || e.month !== month) continue;
    if (accountCode) {
      if (e.code !== accountCode) continue;
    } else if (e.transferGroupId) {
      continue;
    }
    inSum += e.deposit;
    outSum += e.withdraw;
  }
  return { inSum, outSum, net: inSum - outSum };
}

/**
 * 달력 일자별 요약 (외부 입출금 합계 + 내부이체 포함 여부)
 * - accountCode 지정 시 해당 통장 기준 입출금(이체 포함)으로 집계
 */
export interface DailyCalendarSummary {
  day: number;
  extIn: number;
  extOut: number;
  net: number;
  hasTransfer: boolean;
}

export function calculateMonthlyDailySummaries(
  entries: readonly JournalEntry[],
  year: number,
  month: number,
  accountCode?: AccountCode | null,
): Record<number, DailyCalendarSummary> {
  const daysInMonth = new Date(year, month, 0).getDate();
  const result: Record<number, DailyCalendarSummary> = {};
  for (let d = 1; d <= daysInMonth; d++) {
    result[d] = { day: d, extIn: 0, extOut: 0, net: 0, hasTransfer: false };
  }
  for (const e of entries) {
    if (e.year !== year || e.month !== month) continue;
    if (accountCode && e.code !== accountCode) continue;
    const cell = result[e.day];
    if (!cell) continue;
    if (accountCode) {
      if (e.transferGroupId) cell.hasTransfer = true;
      cell.extIn += e.deposit;
      cell.extOut += e.withdraw;
      cell.net = cell.extIn - cell.extOut;
    } else if (e.transferGroupId) {
      cell.hasTransfer = true;
    } else {
      cell.extIn += e.deposit;
      cell.extOut += e.withdraw;
      cell.net = cell.extIn - cell.extOut;
    }
  }
  return result;
}

/**
 * 특정 통장의 특정 연/월 말 기준 누적 잔액 (시트 기초 이월 잔액 포함)
 */
export function calculateAccountBalanceUpTo(
  entries: readonly JournalEntry[],
  code: AccountCode,
  year: number,
  month: number,
  openingBalances: readonly OpeningBalanceItem[] = [],
): number {
  let balance = 0;
  for (const op of openingBalances) {
    if (op.code !== code) continue;
    if (op.year < year || (op.year === year && op.month <= month)) {
      balance += op.amount;
    }
  }
  for (const e of entries) {
    if (e.code !== code) continue;
    if (e.year < year || (e.year === year && e.month <= month)) {
      balance += e.deposit - e.withdraw;
    }
  }
  return balance;
}

/**
 * 특정 통장의 전체 거래 내역 + 거래별 실시간 누적잔액 계산 (기초 이월 잔액 포함)
 */
export function getAccountEntriesWithRunningBalance(
  entries: readonly JournalEntry[],
  code: AccountCode,
  openingBalances: readonly OpeningBalanceItem[] = [],
): JournalEntryWithBalance[] {
  const sorted = entries.filter((e) => e.code === code).sort(compareEntriesAsc);
  const openings = openingBalances
    .filter((op) => op.code === code)
    .slice()
    .sort((a, b) => a.year - b.year || a.month - b.month);

  let running = 0;
  let opIdx = 0;
  return sorted.map((e) => {
    while (
      opIdx < openings.length &&
      (openings[opIdx].year < e.year ||
        (openings[opIdx].year === e.year && openings[opIdx].month <= e.month))
    ) {
      running += openings[opIdx].amount;
      opIdx++;
    }
    running += e.deposit - e.withdraw;
    return { ...e, runningBalance: running };
  });
}

/**
 * 특정 통장의 연도 내 월별 요약 (1~12월 입금·출금·말잔액)
 */
export interface AccountPeriodRow {
  period: number;
  inSum: number;
  outSum: number;
  endingBalance: number;
}

export function calculateAccountMonthlySummary(
  entries: readonly JournalEntry[],
  code: AccountCode,
  year: number,
  openingBalances: readonly OpeningBalanceItem[] = [],
): AccountPeriodRow[] {
  const rows: AccountPeriodRow[] = [];
  for (let m = 1; m <= 12; m++) {
    let inSum = 0;
    let outSum = 0;
    for (const e of entries) {
      if (e.code === code && e.year === year && e.month === m) {
        inSum += e.deposit;
        outSum += e.withdraw;
      }
    }
    rows.push({
      period: m,
      inSum,
      outSum,
      endingBalance: calculateAccountBalanceUpTo(entries, code, year, m, openingBalances),
    });
  }
  return rows;
}

/**
 * 특정 통장의 연도별 요약 (연간 입금·출금·연말잔액)
 */
export function calculateAccountYearlySummary(
  entries: readonly JournalEntry[],
  code: AccountCode,
  years: readonly number[],
  openingBalances: readonly OpeningBalanceItem[] = [],
): AccountPeriodRow[] {
  return years.map((y) => {
    let inSum = 0;
    let outSum = 0;
    for (const e of entries) {
      if (e.code === code && e.year === y) {
        inSum += e.deposit;
        outSum += e.withdraw;
      }
    }
    return {
      period: y,
      inSum,
      outSum,
      endingBalance: calculateAccountBalanceUpTo(entries, code, y, 12, openingBalances),
    };
  });
}

/**
 * B19~Q32 집계표 (통장별 당월 입금·출금·누적잔액)
 */
export interface StatsAccountRow {
  account: CodeMasterItem;
  inSum: number;
  outSum: number;
  endingBalance: number;
}

export function calculateStatsAggregation(
  entries: readonly JournalEntry[],
  codeMaster: readonly CodeMasterItem[],
  year: number,
  month: number,
  openingBalances: readonly OpeningBalanceItem[] = [],
): StatsAccountRow[] {
  return codeMaster.map((account) => {
    let inSum = 0;
    let outSum = 0;
    for (const e of entries) {
      if (e.code === account.code && e.year === year && e.month === month) {
        inSum += e.deposit;
        outSum += e.withdraw;
      }
    }
    return {
      account,
      inSum,
      outSum,
      endingBalance: calculateAccountBalanceUpTo(
        entries,
        account.code,
        year,
        month,
        openingBalances,
      ),
    };
  });
}

/**
 * PC 3단계 통계용: 1~12월 연간 통장 매트릭스 집계
 */
export interface AnnualMonthCell {
  month: number;
  inSum: number;
  outSum: number;
  net: number;
  endingBalance: number;
  hasActivity: boolean;
}

export interface AnnualAccountRow {
  account: CodeMasterItem;
  months: AnnualMonthCell[];
  annualInSum: number;
  annualOutSum: number;
  annualNet: number;
  yearEndBalance: number;
}

export interface AnnualMatrixResult {
  year: number;
  rows: AnnualAccountRow[];
  monthTotals: AnnualMonthCell[];
  grandInSum: number;
  grandOutSum: number;
  grandNet: number;
  grandYearEndBalance: number;
}

export function calculateAnnualAccountMatrix(
  entries: readonly JournalEntry[],
  codeMaster: readonly CodeMasterItem[],
  year: number,
  openingBalances: readonly OpeningBalanceItem[] = [],
): AnnualMatrixResult {
  // 해당 연도에서 실제 거래(또는 기초잔액)가 발생한 월만 true로 표시
  const monthHasActivity: boolean[] = Array(13).fill(false);
  for (const e of entries) {
    if (e.year === year && e.month >= 1 && e.month <= 12) {
      monthHasActivity[e.month] = true;
    }
  }
  for (const op of openingBalances) {
    if (op.year === year && op.month >= 1 && op.month <= 12) {
      monthHasActivity[op.month] = true;
    }
  }
  const yearHasAnyActivity = monthHasActivity.some(Boolean);

  const rows: AnnualAccountRow[] = [];

  for (const account of codeMaster) {
    const months: AnnualMonthCell[] = [];
    let annualInSum = 0;
    let annualOutSum = 0;
    let hasAnyNonZero = false;

    for (let m = 1; m <= 12; m++) {
      const hasActivity = monthHasActivity[m];
      if (!hasActivity) {
        months.push({
          month: m,
          inSum: 0,
          outSum: 0,
          net: 0,
          endingBalance: 0,
          hasActivity: false,
        });
        continue;
      }

      let inSum = 0;
      let outSum = 0;
      for (const e of entries) {
        if (e.code === account.code && e.year === year && e.month === m) {
          inSum += e.deposit;
          outSum += e.withdraw;
        }
      }
      const endingBalance = calculateAccountBalanceUpTo(
        entries,
        account.code,
        year,
        m,
        openingBalances,
      );
      const net = inSum - outSum;
      if (inSum !== 0 || outSum !== 0 || endingBalance !== 0) {
        hasAnyNonZero = true;
      }
      annualInSum += inSum;
      annualOutSum += outSum;
      months.push({ month: m, inSum, outSum, net, endingBalance, hasActivity: true });
    }

    const yearEndBalance = yearHasAnyActivity
      ? calculateAccountBalanceUpTo(entries, account.code, year, 12, openingBalances)
      : 0;
    if (yearEndBalance !== 0) hasAnyNonZero = true;

    if (account.active !== false || hasAnyNonZero) {
      rows.push({
        account,
        months,
        annualInSum,
        annualOutSum,
        annualNet: annualInSum - annualOutSum,
        yearEndBalance,
      });
    }
  }

  const monthTotals: AnnualMonthCell[] = [];
  for (let m = 1; m <= 12; m++) {
    const hasActivity = monthHasActivity[m];
    let inSum = 0;
    let outSum = 0;
    let endingBalance = 0;
    if (hasActivity) {
      for (const row of rows) {
        const cell = row.months[m - 1];
        inSum += cell.inSum;
        outSum += cell.outSum;
        endingBalance += cell.endingBalance;
      }
    }
    monthTotals.push({
      month: m,
      inSum,
      outSum,
      net: inSum - outSum,
      endingBalance,
      hasActivity,
    });
  }

  const grandInSum = rows.reduce((s, r) => s + r.annualInSum, 0);
  const grandOutSum = rows.reduce((s, r) => s + r.annualOutSum, 0);
  const grandYearEndBalance = rows.reduce((s, r) => s + r.yearEndBalance, 0);

  return {
    year,
    rows,
    monthTotals,
    grandInSum,
    grandOutSum,
    grandNet: grandInSum - grandOutSum,
    grandYearEndBalance,
  };
}

/**
 * 자산 그룹 범위 필터 ('ALL' 또는 코드마스터/DB의 자산그룹명)
 */
export type AssetScope = 'ALL' | (string & {});

export function getAssetGroupNames(codeMaster: readonly CodeMasterItem[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const acc of codeMaster) {
    const grp = (acc.group ?? '').trim() || '기타';
    if (!seen.has(grp)) {
      seen.add(grp);
      result.push(grp);
    }
  }
  return result;
}

export function filterAccountsByScope(
  codeMaster: readonly CodeMasterItem[],
  scope: AssetScope,
): CodeMasterItem[] {
  if (scope === 'ALL') return [...codeMaster];
  return codeMaster.filter((a) => ((a.group ?? '').trim() || '기타') === scope);
}

export interface ScopedCashFlowMonth {
  month: number;
  inSum: number;
  outSum: number;
  net: number;
  endingBalance: number;
  hasActivity: boolean;
}

export interface ScopedAnnualCashFlowResult {
  year: number;
  scope: AssetScope;
  months: ScopedCashFlowMonth[];
  annualInSum: number;
  annualOutSum: number;
  annualNet: number;
  latestRealizedBalance: number;
  startOfYearBalance: number;
}

/**
 * 선택한 자산 그룹 범위('ALL' 또는 자산그룹명) 기준 1~12월 현금흐름 집계
 * - 동일 범위 내부 이체는 상쇄하고, 범위 경계를 넘나드는 이체(예: 공동 통장 → 저축 · 투자)는 유입/유출로 반영
 * - 미도래(거래/기초잔액 없는) 월은 hasActivity=false, endingBalance=0으로 반환
 */
export function calculateScopedAnnualCashFlow(
  entries: readonly JournalEntry[],
  codeMaster: readonly CodeMasterItem[],
  year: number,
  scope: AssetScope,
  openingBalances: readonly OpeningBalanceItem[] = [],
): ScopedAnnualCashFlowResult {
  const scopedAccounts = filterAccountsByScope(codeMaster, scope);
  const scopeSet = new Set(scopedAccounts.map((a) => a.code));

  const transferLegsByGroup = new Map<string, JournalEntry[]>();
  for (const e of entries) {
    if (!e.transferGroupId) continue;
    const list = transferLegsByGroup.get(e.transferGroupId);
    if (list) list.push(e);
    else transferLegsByGroup.set(e.transferGroupId, [e]);
  }

  // 전체 원장 기준 거래/기초잔액 발생 월 (연간 표와 동일 기준 유지)
  const monthHasActivity: boolean[] = Array(13).fill(false);
  for (const e of entries) {
    if (e.year === year && e.month >= 1 && e.month <= 12) {
      monthHasActivity[e.month] = true;
    }
  }
  for (const op of openingBalances) {
    if (op.year === year && op.month >= 1 && op.month <= 12) {
      monthHasActivity[op.month] = true;
    }
  }

  const startOfYearBalance = scopedAccounts.reduce(
    (sum, acc) => sum + calculateAccountBalanceUpTo(entries, acc.code, year - 1, 12, openingBalances),
    0,
  );

  const months: ScopedCashFlowMonth[] = [];
  let annualInSum = 0;
  let annualOutSum = 0;
  let latestRealizedBalance = startOfYearBalance;

  for (let m = 1; m <= 12; m++) {
    const hasActivity = monthHasActivity[m];
    if (!hasActivity) {
      months.push({
        month: m,
        inSum: 0,
        outSum: 0,
        net: 0,
        endingBalance: 0,
        hasActivity: false,
      });
      continue;
    }

    let inSum = 0;
    let outSum = 0;
    for (const e of entries) {
      if (e.year !== year || e.month !== m || !scopeSet.has(e.code)) continue;
      if (e.transferGroupId) {
        const legs = transferLegsByGroup.get(e.transferGroupId) ?? [];
        const counterpartInSameScope = legs.some(
          (other) => other.id !== e.id && scopeSet.has(other.code),
        );
        if (counterpartInSameScope) continue;
      }
      inSum += e.deposit;
      outSum += e.withdraw;
    }

    const endingBalance = scopedAccounts.reduce(
      (sum, acc) => sum + calculateAccountBalanceUpTo(entries, acc.code, year, m, openingBalances),
      0,
    );
    annualInSum += inSum;
    annualOutSum += outSum;
    latestRealizedBalance = endingBalance;
    months.push({
      month: m,
      inSum,
      outSum,
      net: inSum - outSum,
      endingBalance,
      hasActivity: true,
    });
  }

  return {
    year,
    scope,
    months,
    annualInSum,
    annualOutSum,
    annualNet: annualInSum - annualOutSum,
    latestRealizedBalance,
    startOfYearBalance,
  };
}

/**
 * B3~N16 PC 월 정산 계산 결과 합계 (남은돈 / 공동통장 입금액)
 */
export function calculatePcPlanTotals(plan: PcMonthlySettlementPlan): {
  sangminRemaining: number;
  eunjiRemaining: number;
  combinedRemaining: number;
} {
  const sangminRemaining = plan.sangmin.reduce((sum, item) => sum + item.amount, 0);
  const eunjiRemaining = plan.eunji.reduce((sum, item) => sum + item.amount, 0);
  return {
    sangminRemaining,
    eunjiRemaining,
    combinedRemaining: sangminRemaining + eunjiRemaining,
  };
}

/**
 * 내부 이체 2건(보내는 통장 출금 + 받는 통장 입금) 동시 생성 순수 함수
 */
export function createTransferPair(
  draft: Pick<EntryDraft, 'year' | 'month' | 'day' | 'fromCode' | 'toCode' | 'amount' | 'desc' | 'memo'>,
  idBase: string,
  transferGroupId: string,
): [JournalEntry, JournalEntry] {
  if (draft.fromCode === draft.toCode) {
    throw new Error('보내는 통장과 받는 통장은 서로 달라야 합니다.');
  }
  if (draft.amount <= 0) {
    throw new Error('금액은 0원보다 커야 합니다.');
  }
  const cleanDesc = draft.desc.trim();
  if (!cleanDesc) {
    throw new Error('내용을 입력해 주세요.');
  }
  const cleanMemo = draft.memo.trim() || '이체';

  const outRow: JournalEntry = {
    id: `${idBase}-out`,
    year: draft.year,
    month: draft.month,
    day: draft.day,
    code: draft.fromCode,
    deposit: 0,
    withdraw: draft.amount,
    desc: cleanDesc,
    memo: cleanMemo,
    sortKey: generateSortKey(draft.month, draft.day, draft.fromCode),
    transferGroupId,
  };

  const inRow: JournalEntry = {
    id: `${idBase}-in`,
    year: draft.year,
    month: draft.month,
    day: draft.day,
    code: draft.toCode,
    deposit: draft.amount,
    withdraw: 0,
    desc: cleanDesc,
    memo: cleanMemo,
    sortKey: generateSortKey(draft.month, draft.day, draft.toCode),
    transferGroupId,
  };

  return [outRow, inRow];
}

/**
 * 금액 계산기 키패드 사칙연산 평가기 (+, -, ×, ÷, 소수점)
 * eval()을 쓰지 않고 안전하게 토큰을 파싱해 반올림 원화 정수를 반환합니다.
 */
export function evalCalcExpression(expr: string): number {
  const normalized = String(expr || '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[^0-9+\-*/.]/g, '');
  if (!normalized) return 0;

  const tokens = normalized.match(/(\d+(?:\.\d+)?|[+\-*/])/g);
  if (!tokens || tokens.length === 0) return 0;

  const nums: number[] = [];
  const ops: string[] = [];

  for (const token of tokens) {
    if (/^\d/.test(token)) {
      nums.push(Number.parseFloat(token));
    } else if (nums.length > ops.length) {
      ops.push(token);
    }
  }
  if (nums.length === 0) return 0;

  // 곱셈·나눗셈 우선 계산
  const reducedNums: number[] = [nums[0]];
  const reducedOps: string[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const next = nums[i + 1];
    if (next === undefined) break;
    if (op === '*') {
      reducedNums[reducedNums.length - 1] *= next;
    } else if (op === '/') {
      reducedNums[reducedNums.length - 1] =
        next === 0 ? 0 : reducedNums[reducedNums.length - 1] / next;
    } else {
      reducedNums.push(next);
      reducedOps.push(op);
    }
  }

  let total = reducedNums[0];
  for (let i = 0; i < reducedOps.length; i++) {
    total = reducedOps[i] === '+' ? total + reducedNums[i + 1] : total - reducedNums[i + 1];
  }
  return Math.max(0, Math.round(total));
}
