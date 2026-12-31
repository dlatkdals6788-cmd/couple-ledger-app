import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  calculateAccountBalanceUpTo,
  calculateAccountMonthlySummary,
  calculateAccountYearlySummary,
  getAccountEntriesWithRunningBalance,
} from '../domain/calculations';
import type {
  AccountCode,
  AccountGroup,
  CodeMasterItem,
  JournalEntry,
  OpeningBalanceItem,
} from '../types/ledger';
import { formatKrw, formatNumber, getDayOfWeekLong } from '../utils/format';

interface AssetsPageProps {
  currentYear: number;
  currentMonth: number;
  selectedCode: AccountCode | null;
  codeMaster: readonly CodeMasterItem[];
  entries: readonly JournalEntry[];
  openingBalances: readonly OpeningBalanceItem[];
  onSelectAccount: (code: AccountCode | null) => void;
  onEditEntry: (entry: JournalEntry) => void;
  onScrollReset?: () => void;
}

type AssetDetailTab = 'daily' | 'monthly' | 'yearly';

const GROUPS: readonly AccountGroup[] = ['공동 통장', '저축 · 투자'];

/**
 * ② 자산: 통장별 잔액 목록(항상 지금일자 기준) -> 통장 상세(일일 | 월별 | 연별 + 거래별 누적잔액)
 */
export function AssetsPage({
  currentYear,
  currentMonth,
  selectedCode,
  codeMaster,
  entries,
  openingBalances,
  onSelectAccount,
  onEditEntry,
  onScrollReset,
}: AssetsPageProps) {
  const [detailTab, setDetailTab] = useState<AssetDetailTab>('daily');
  const [detailYear, setDetailYear] = useState(currentYear);
  const [detailMonth, setDetailMonth] = useState(currentMonth);

  useEffect(() => {
    if (!selectedCode) {
      setDetailYear(currentYear);
      setDetailMonth(currentMonth);
      setDetailTab('daily');
    }
  }, [selectedCode, currentYear, currentMonth]);

  const switchDetailTab = (next: AssetDetailTab) => {
    setDetailTab(next);
    onScrollReset?.();
  };

  const accountBalances = useMemo(
    () =>
      codeMaster.map((account) => ({
        account,
        balance: calculateAccountBalanceUpTo(
          entries,
          account.code,
          currentYear,
          currentMonth,
          openingBalances,
        ),
      })),
    [codeMaster, entries, currentYear, currentMonth, openingBalances],
  );

  const visibleAccounts = useMemo(
    () =>
      accountBalances.filter(
        (item) => item.account.active !== false || item.balance !== 0,
      ),
    [accountBalances],
  );

  const totalBalance = useMemo(
    () => visibleAccounts.reduce((sum, item) => sum + item.balance, 0),
    [visibleAccounts],
  );

  const activeAccounts = visibleAccounts;

  const groupNames = useMemo(() => {
    const dynamic = activeAccounts.map((i) => i.account.group);
    return Array.from(new Set([...GROUPS, ...dynamic])).filter((g) =>
      activeAccounts.some((i) => i.account.group === g),
    );
  }, [activeAccounts]);

  if (!selectedCode) {
    return (
      <div className="p-3.5 space-y-3">
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-3.5 text-center shadow-2xs">
          <div className="text-xs text-[#8e8e93] dark:text-[#98989d]">
            총 잔액 ({currentYear}년 {currentMonth}월 기준 · 전체 계좌 누적)
          </div>
          <div className="text-xl font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
            {formatKrw(totalBalance)}
          </div>
        </div>

        {groupNames.map((groupName) => {
          const items = activeAccounts.filter((i) => i.account.group === groupName);
          const groupSum = items.reduce((s, i) => s + i.balance, 0);

          return (
            <section key={groupName} className="space-y-1.5">
              <div className="px-1 flex items-center justify-between text-xs font-semibold text-[#636366] dark:text-[#98989d]">
                <span>{groupName}</span>
                <span className="tabular-nums">{formatKrw(groupSum)}</span>
              </div>
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
                {items.map(({ account, balance }) => (
                  <button
                    key={account.code}
                    type="button"
                    onClick={() => {
                      setDetailYear(currentYear);
                      setDetailMonth(currentMonth);
                      setDetailTab('daily');
                      onSelectAccount(account.code);
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                        {account.name}{' '}
                        <span className="text-xs font-mono text-[#8e8e93] dark:text-[#98989d] ml-1">
                          {account.code}
                        </span>
                      </div>
                      <div className="text-xs text-[#8e8e93] dark:text-[#98989d] truncate">
                        {account.memo}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-sm font-bold tabular-nums text-[#007aff] dark:text-[#409cff]">
                        {formatKrw(balance)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  const account = codeMaster.find((c) => c.code === selectedCode);
  const accountNameByCode = new Map(codeMaster.map((c) => [c.code, c.name]));
  const allWithRunning = getAccountEntriesWithRunningBalance(
    entries,
    selectedCode,
    openingBalances,
  );
  const monthEntries = allWithRunning.filter(
    (e) => e.year === detailYear && e.month === detailMonth,
  );
  const monthIn = monthEntries.reduce((s, e) => s + e.deposit, 0);
  const monthOut = monthEntries.reduce((s, e) => s + e.withdraw, 0);
  const endingBal = calculateAccountBalanceUpTo(
    entries,
    selectedCode,
    detailYear,
    detailMonth,
    openingBalances,
  );

  const availableYears = Array.from(
    new Set([
      new Date().getFullYear(),
      ...entries.map((e) => e.year),
      ...openingBalances.map((o) => o.year),
    ]),
  ).sort((a, b) => b - a);

  const monthlyRows = calculateAccountMonthlySummary(
    entries,
    selectedCode,
    detailYear,
    openingBalances,
  );
  const yearlyRows = calculateAccountYearlySummary(
    entries,
    selectedCode,
    availableYears,
    openingBalances,
  );

  const uniqueDaysDesc = Array.from(new Set(monthEntries.map((e) => e.day))).sort(
    (a, b) => b - a,
  );

  return (
    <div className="flex flex-col">
      {/* 통장 상세 상단 바 */}
      <div className="bg-white dark:bg-[#1c1c1e] border-b border-[#e5e5ea] dark:border-[#2c2c2e] px-4 py-2.5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onSelectAccount(null)}
          className="inline-flex items-center gap-0.5 text-sm font-medium text-[#007aff] dark:text-[#0a84ff] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          자산
        </button>
        <div className="text-sm font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">
          {account?.name ?? selectedCode}
        </div>
        <span className="text-xs font-mono text-[#8e8e93] dark:text-[#98989d] w-10 text-right">
          {selectedCode}
        </span>
      </div>

      {/* 월/연 이동 바 */}
      {detailTab !== 'yearly' && (
        <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between">
          <button
            type="button"
            aria-label="이전 달"
            onClick={() => {
              if (detailTab === 'monthly') {
                setDetailYear((y) => y - 1);
              } else if (detailMonth === 1) {
                setDetailYear((y) => y - 1);
                setDetailMonth(12);
              } else {
                setDetailMonth((m) => m - 1);
              }
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7]">
            {detailTab === 'monthly' ? `${detailYear}년` : `${detailYear}년 ${detailMonth}월`}
          </span>
          <button
            type="button"
            aria-label="다음 달"
            onClick={() => {
              if (detailTab === 'monthly') {
                setDetailYear((y) => y + 1);
              } else if (detailMonth === 12) {
                setDetailYear((y) => y + 1);
                setDetailMonth(1);
              } else {
                setDetailMonth((m) => m + 1);
              }
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* 일일 | 월별 | 연별 세그먼트 */}
      <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e]">
        <div className="grid grid-cols-3 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-semibold">
          {(
            [
              ['daily', '일일'],
              ['monthly', '월별'],
              ['yearly', '연별'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => switchDetailTab(key)}
              className={`py-1.5 rounded-[10px] cursor-pointer transition ${
                detailTab === key
                  ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 4칸 KPI 바 */}
      <div className="grid grid-cols-4 bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#38383a] py-2.5 px-1 text-center text-xs">
        <div>
          <div className="text-[#8e8e93] dark:text-[#98989d]">입금</div>
          <div className="font-bold tabular-nums text-[#007aff] dark:text-[#409cff] mt-0.5">
            {formatNumber(monthIn)}
          </div>
        </div>
        <div>
          <div className="text-[#8e8e93] dark:text-[#98989d]">출금</div>
          <div className="font-bold tabular-nums text-[#ff3b30] dark:text-[#ff6961] mt-0.5">
            {formatNumber(monthOut)}
          </div>
        </div>
        <div>
          <div className="text-[#8e8e93] dark:text-[#98989d]">합계</div>
          <div className="font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
            {formatNumber(monthIn - monthOut)}
          </div>
        </div>
        <div>
          <div className="text-[#8e8e93] dark:text-[#98989d]">누적잔액</div>
          <div className="font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
            {formatNumber(endingBal)}
          </div>
        </div>
      </div>

      <div className="p-4 space-y-3">
        {detailTab === 'daily' && (
          <>
            <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] px-1">
              거래를 누르면 가계부 입력(수정·삭제) 화면이 열립니다
            </p>
            {uniqueDaysDesc.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] py-12 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
                {detailYear}년 {detailMonth}월에 거래 내역이 없습니다.
              </div>
            ) : (
              uniqueDaysDesc.map((d) => {
                const rows = monthEntries
                  .filter((e) => e.day === d)
                  .slice()
                  .reverse();
                const dIn = rows.reduce((s, e) => s + e.deposit, 0);
                const dOut = rows.reduce((s, e) => s + e.withdraw, 0);

                return (
                  <div
                    key={d}
                    className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs"
                  >
                    <div className="px-4 py-2 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">
                        {d}일{' '}
                        <span className="font-normal text-[#8e8e93] dark:text-[#98989d]">
                          {getDayOfWeekLong(detailYear, detailMonth, d)}
                        </span>
                      </span>
                      <div className="flex gap-2.5 tabular-nums font-semibold">
                        <span className="text-[#007aff] dark:text-[#409cff]">
                          {formatNumber(dIn)}
                        </span>
                        <span className="text-[#ff3b30] dark:text-[#ff6961]">
                          {formatNumber(dOut)}
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                      {rows.map((entry) => {
                        const isIn = entry.deposit > 0;
                        const amt = isIn ? entry.deposit : entry.withdraw;
                        const counterpart = entry.transferGroupId
                          ? entries.find(
                              (o) =>
                                o.transferGroupId === entry.transferGroupId && o.id !== entry.id,
                            )
                          : undefined;
                        const cpName = counterpart
                          ? accountNameByCode.get(counterpart.code) ?? counterpart.code
                          : '';
                        const curName = account?.name ?? entry.code;

                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            className="w-full px-4 py-3 flex items-start justify-between gap-3 text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                                {entry.transferGroupId && counterpart
                                  ? isIn
                                    ? `${cpName} → ${curName}`
                                    : `${curName} → ${cpName}`
                                  : entry.desc}
                              </div>
                              <div className="text-xs text-[#8e8e93] dark:text-[#98989d] truncate">
                                {entry.transferGroupId
                                  ? `이체 · ${entry.desc}`
                                  : entry.memo || '일반'}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div
                                className={`text-sm font-bold tabular-nums ${
                                  isIn
                                    ? 'text-[#007aff] dark:text-[#409cff]'
                                    : 'text-[#ff3b30] dark:text-[#ff6961]'
                                }`}
                              >
                                {formatKrw(amt)}
                              </div>
                              <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] tabular-nums">
                                누적 {formatNumber(entry.runningBalance)}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}

        {detailTab === 'monthly' && (
          <>
            <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] px-1">
              {detailYear}년 월을 누르면 해당 월 일일 내역으로 이동합니다
            </p>
            <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
              {monthlyRows.map((row) => (
                <button
                  key={row.period}
                  type="button"
                  onClick={() => {
                    setDetailMonth(row.period);
                    switchDetailTab('daily');
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                >
                  <span className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                    {row.period}월
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="text-right text-xs tabular-nums">
                      <div className="flex gap-2.5 justify-end font-semibold">
                        <span className="text-[#007aff] dark:text-[#409cff]">
                          +{formatNumber(row.inSum)}
                        </span>
                        <span className="text-[#ff3b30] dark:text-[#ff6961]">
                          -{formatNumber(row.outSum)}
                        </span>
                      </div>
                      <div className="text-[#8e8e93] dark:text-[#98989d]">
                        말잔액 {formatNumber(row.endingBalance)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {detailTab === 'yearly' && (
          <>
            <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] px-1">
              연도를 누르면 해당 연도 월별 화면으로 이동합니다
            </p>
            <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
              {yearlyRows.map((row) => (
                <button
                  key={row.period}
                  type="button"
                  onClick={() => {
                    setDetailYear(row.period);
                    switchDetailTab('monthly');
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                >
                  <span className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                    {row.period}년
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="text-right text-xs tabular-nums">
                      <div className="flex gap-2.5 justify-end font-semibold">
                        <span className="text-[#007aff] dark:text-[#409cff]">
                          +{formatNumber(row.inSum)}
                        </span>
                        <span className="text-[#ff3b30] dark:text-[#ff6961]">
                          -{formatNumber(row.outSum)}
                        </span>
                      </div>
                      <div className="text-[#8e8e93] dark:text-[#98989d]">
                        연말 잔액 {formatNumber(row.endingBalance)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
