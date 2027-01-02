import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  calculateAccountBalanceUpTo,
  calculateAccountMonthlySummary,
  calculateAccountYearlySummary,
  getAccountEntriesWithRunningBalance,
} from '../domain/calculations';
import { useIsDesktop } from '../hooks/useIsDesktop';
import type {
  AccountCode,
  AccountGroup,
  CodeMasterItem,
  JournalEntry,
  OpeningBalanceItem,
} from '../types/ledger';
import { formatKrw, formatNumber, getDayOfWeekLong, getDayOfWeekShort, pad2 } from '../utils/format';

interface AssetsPageProps {
  currentYear: number;
  currentMonth: number;
  selectedCode: AccountCode | null;
  codeMaster: readonly CodeMasterItem[];
  entries: readonly JournalEntry[];
  openingBalances: readonly OpeningBalanceItem[];
  onSelectAccount: (code: AccountCode | null) => void;
  onEditEntry: (entry: JournalEntry) => void;
  onAddNew?: (accountCode: AccountCode) => void;
  onScrollReset?: () => void;
}

type AssetDetailTab = 'daily' | 'monthly' | 'yearly';
type EntryTypeFilter = 'all' | 'deposit' | 'withdraw' | 'transfer';

const GROUPS: readonly AccountGroup[] = ['공동 통장', '저축 · 투자'];

/**
 * ② 자산
 * - PC(768px 이상): 좌측 통장 목록 + 우측 넓은 노션 원장 테이블 (Master-Detail)
 * - 모바일(768px 미만): 기존 iOS 스타일 통장 목록 -> 통장 상세(일일/월별/연별)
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
  const isDesktop = useIsDesktop();
  const [detailTab, setDetailTab] = useState<AssetDetailTab>('daily');
  const [detailYear, setDetailYear] = useState(currentYear);
  const [detailMonth, setDetailMonth] = useState(currentMonth);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<EntryTypeFilter>('all');

  useEffect(() => {
    if (!selectedCode && !isDesktop) {
      setDetailYear(currentYear);
      setDetailMonth(currentMonth);
      setDetailTab('daily');
    }
  }, [selectedCode, isDesktop, currentYear, currentMonth]);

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

  const effectiveCode = isDesktop
    ? selectedCode ?? visibleAccounts[0]?.account.code ?? null
    : selectedCode;

  useEffect(() => {
    setSearchQuery('');
    setTypeFilter('all');
  }, [effectiveCode]);

  const account = effectiveCode ? codeMaster.find((c) => c.code === effectiveCode) : undefined;
  const accountNameByCode = useMemo(
    () => new Map(codeMaster.map((c) => [c.code, c.name])),
    [codeMaster],
  );

  const availableYears = useMemo(
    () =>
      Array.from(
        new Set([
          currentYear,
          new Date().getFullYear(),
          ...entries.map((e) => e.year),
          ...openingBalances.map((o) => o.year),
        ]),
      ).sort((a, b) => b - a),
    [currentYear, entries, openingBalances],
  );

  const allWithRunning = useMemo(
    () =>
      effectiveCode
        ? getAccountEntriesWithRunningBalance(entries, effectiveCode, openingBalances)
        : [],
    [entries, effectiveCode, openingBalances],
  );

  const monthEntries = useMemo(
    () => allWithRunning.filter((e) => e.year === detailYear && e.month === detailMonth),
    [allWithRunning, detailYear, detailMonth],
  );

  const monthIn = monthEntries.reduce((s, e) => s + e.deposit, 0);
  const monthOut = monthEntries.reduce((s, e) => s + e.withdraw, 0);
  const endingBal = effectiveCode
    ? calculateAccountBalanceUpTo(entries, effectiveCode, detailYear, detailMonth, openingBalances)
    : 0;
  const currentAccBal = effectiveCode
    ? calculateAccountBalanceUpTo(entries, effectiveCode, currentYear, currentMonth, openingBalances)
    : 0;

  const monthlyRows = useMemo(
    () =>
      effectiveCode
        ? calculateAccountMonthlySummary(entries, effectiveCode, detailYear, openingBalances)
        : [],
    [entries, effectiveCode, detailYear, openingBalances],
  );

  const yearlyRows = useMemo(
    () =>
      effectiveCode
        ? calculateAccountYearlySummary(entries, effectiveCode, availableYears, openingBalances)
        : [],
    [entries, effectiveCode, availableYears, openingBalances],
  );

  // PC 필터링된 일일 거래 (최신순: 일자 내림차순 -> 같은 날 역순)
  const filteredDesktopEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthEntries
      .slice()
      .reverse()
      .filter((entry) => {
        if (typeFilter === 'transfer' && !entry.transferGroupId) return false;
        if (typeFilter === 'deposit' && (entry.transferGroupId || entry.deposit <= 0)) return false;
        if (typeFilter === 'withdraw' && (entry.transferGroupId || entry.withdraw <= 0)) return false;
        if (!q) return true;
        return (
          entry.desc.toLowerCase().includes(q) ||
          entry.memo.toLowerCase().includes(q)
        );
      });
  }, [monthEntries, searchQuery, typeFilter]);

  const filteredIn = filteredDesktopEntries.reduce((s, e) => s + e.deposit, 0);
  const filteredOut = filteredDesktopEntries.reduce((s, e) => s + e.withdraw, 0);

  // --------------------------------------------------------------------------
  // PC 전용: Master-Detail 워크스페이스 (좌측 통장 목록 + 우측 넓은 원장 테이블)
  // --------------------------------------------------------------------------
  if (isDesktop) {
    const kpiData =
      detailTab === 'monthly'
        ? {
            inLabel: `${detailYear}년 입금`,
            inVal: monthlyRows.reduce((s, r) => s + r.inSum, 0),
            outLabel: `${detailYear}년 출금`,
            outVal: monthlyRows.reduce((s, r) => s + r.outSum, 0),
            netLabel: `${detailYear}년 순변동`,
            balLabel: `${detailYear}년 말 잔액`,
            balVal: monthlyRows[monthlyRows.length - 1]?.endingBalance ?? 0,
          }
        : detailTab === 'yearly'
          ? {
              inLabel: '전체 누적 입금',
              inVal: yearlyRows.reduce((s, r) => s + r.inSum, 0),
              outLabel: '전체 누적 출금',
              outVal: yearlyRows.reduce((s, r) => s + r.outSum, 0),
              netLabel: '전체 순변동',
              balLabel: `현재 잔액 (${currentYear}.${pad2(currentMonth)})`,
              balVal: currentAccBal,
            }
          : {
              inLabel: '당월 입금',
              inVal: monthIn,
              outLabel: '당월 출금',
              outVal: monthOut,
              netLabel: '당월 순변동',
              balLabel: '기준월 누적잔액',
              balVal: endingBal,
            };

    const netVal = kpiData.inVal - kpiData.outVal;

    return (
      <div className="h-full flex bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4] overflow-hidden">
        {/* 좌측: 통장 선택 패널 */}
        <aside className="w-72 shrink-0 border-r border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] flex flex-col overflow-hidden">
          <div className="px-4 py-4 border-b border-[#e8e8e5] dark:border-[#2f2f2f] shrink-0">
            <div className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]">
              전체 자산 ({currentYear}년 {currentMonth}월 기준)
            </div>
            <div className="text-xl font-bold tabular-nums text-[#37352f] dark:text-white mt-0.5">
              {formatKrw(totalBalance)}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {groupNames.map((groupName) => {
              const items = activeAccounts.filter((i) => i.account.group === groupName);
              const groupSum = items.reduce((s, i) => s + i.balance, 0);

              return (
                <section key={groupName} className="space-y-1">
                  <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-[#787774] dark:text-[#9b9a97]">
                    <span>{groupName}</span>
                    <span className="tabular-nums">{formatNumber(groupSum)}</span>
                  </div>
                  <div className="space-y-0.5">
                    {items.map(({ account: acc, balance }) => {
                      const active = effectiveCode === acc.code;
                      return (
                        <button
                          key={acc.code}
                          type="button"
                          onClick={() => onSelectAccount(acc.code)}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                            active
                              ? 'bg-[#e8e8e4] dark:bg-[#2f2f2f] text-[#37352f] dark:text-white'
                              : 'hover:bg-[#efefec] dark:hover:bg-[#262626] text-[#37352f] dark:text-[#d8d8d5]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1 rounded bg-white/80 dark:bg-[#3a3a3a] border border-[#e3e3e0] dark:border-[#444] font-mono text-[11px] font-semibold text-[#5a5854] dark:text-[#d1d1ce] shrink-0">
                              {acc.code}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold truncate leading-tight">
                                {acc.name}
                              </div>
                              {acc.memo && (
                                <div className="text-[11px] text-[#787774] dark:text-[#9b9a97] truncate leading-tight mt-0.5">
                                  {acc.memo}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="text-xs font-bold tabular-nums shrink-0">
                            {formatNumber(balance)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </aside>

        {/* 우측: 선택 통장 상세 원장 워크스페이스 */}
        {!effectiveCode ? (
          <div className="flex-1 flex items-center justify-center text-sm text-[#787774] dark:text-[#9b9a97]">
            왼쪽에서 조회할 통장을 선택해 주세요.
          </div>
        ) : (
          <section className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* 상단 헤더 */}
            <header className="px-6 py-4 border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-md bg-[#f1f1ef] dark:bg-[#2f2f2f] border border-[#e3e3e0] dark:border-[#3c3c3c] font-mono text-xs font-bold text-[#5a5854] dark:text-[#e6e6e4] shrink-0">
                  {effectiveCode}
                </span>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold tracking-tight truncate">
                    {account?.name ?? effectiveCode}
                  </h1>
                  {account?.memo && (
                    <p className="text-xs text-[#787774] dark:text-[#9b9a97] truncate">
                      {account.memo}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {detailTab !== 'yearly' && (
                  <div className="flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5">
                    <button
                      type="button"
                      aria-label="이전 기간"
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
                      className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2 text-xs font-semibold tabular-nums whitespace-nowrap">
                      {detailTab === 'monthly' ? `${detailYear}년` : `${detailYear}년 ${detailMonth}월`}
                    </span>
                    <button
                      type="button"
                      aria-label="다음 기간"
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
                      className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailYear(currentYear);
                        setDetailMonth(currentMonth);
                      }}
                      className="ml-0.5 px-2 py-1 rounded text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                    >
                      이번 달
                    </button>
                  </div>
                )}

                <div className="inline-flex bg-[#f1f1ef] dark:bg-[#2a2a2a] p-0.5 rounded-lg text-xs font-medium">
                  {(
                    [
                      ['daily', '일일 내역'],
                      ['monthly', '월별 요약'],
                      ['yearly', '연별 요약'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => switchDetailTab(key)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition whitespace-nowrap ${
                        detailTab === key
                          ? 'bg-white dark:bg-[#404040] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                          : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </header>

            {/* KPI 카드 4칸 (현재 탭 기준 자동 전환) */}
            <div className="grid grid-cols-4 gap-3 px-6 py-4 shrink-0">
              <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-3">
                <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">{kpiData.inLabel}</div>
                <div className="text-base font-bold tabular-nums text-[#1c7ed6] dark:text-[#74c0fc] mt-0.5">
                  {formatKrw(kpiData.inVal)}
                </div>
              </div>
              <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-3">
                <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">{kpiData.outLabel}</div>
                <div className="text-base font-bold tabular-nums text-[#c92a2a] dark:text-[#ff8787] mt-0.5">
                  {formatKrw(kpiData.outVal)}
                </div>
              </div>
              <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-3">
                <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">{kpiData.netLabel}</div>
                <div className="text-base font-bold tabular-nums text-[#37352f] dark:text-white mt-0.5">
                  {netVal >= 0 ? `+${formatKrw(netVal)}` : formatKrw(netVal)}
                </div>
              </div>
              <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-3">
                <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">{kpiData.balLabel}</div>
                <div className="text-base font-bold tabular-nums text-[#37352f] dark:text-white mt-0.5">
                  {formatKrw(kpiData.balVal)}
                </div>
              </div>
            </div>

            {/* 탭별 데이터 테이블 */}
            <div className="flex-1 min-h-0 flex flex-col px-6 pb-6 overflow-hidden">
              {detailTab === 'daily' && (
                <>
                  {/* 검색 & 구분 필터 바 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#9b9a97] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="내용 · 비고 검색"
                          className="w-56 pl-8 pr-3 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#242424] text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                        />
                      </div>
                      <div className="inline-flex items-center gap-1">
                        {(
                          [
                            ['all', '전체'],
                            ['deposit', '입금'],
                            ['withdraw', '출금'],
                            ['transfer', '이체'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setTypeFilter(key)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition ${
                              typeFilter === key
                                ? 'bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919]'
                                : 'bg-[#f1f1ef] dark:bg-[#2a2a2a] text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#e8e8e4] dark:hover:bg-[#333333]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <span className="text-[11px] text-[#787774] dark:text-[#9b9a97] tabular-nums">
                      총 {filteredDesktopEntries.length}건 · 행을 클릭하면 수정할 수 있습니다
                    </span>
                  </div>

                  {/* 원장 테이블 */}
                  <div className="flex-1 min-h-0 rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-col overflow-hidden bg-white dark:bg-[#1e1e1e]">
                    <div className="flex-1 overflow-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead className="sticky top-0 z-10 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                          <tr>
                            <th className="py-2.5 px-4 text-left whitespace-nowrap w-32">일자</th>
                            <th className="py-2.5 px-2 text-center whitespace-nowrap w-16">구분</th>
                            <th className="py-2.5 px-3 text-left">내용</th>
                            <th className="py-2.5 px-3 text-left w-44">비고</th>
                            <th className="py-2.5 px-3 text-right whitespace-nowrap w-28">입금</th>
                            <th className="py-2.5 px-3 text-right whitespace-nowrap w-28">출금</th>
                            <th className="py-2.5 px-4 text-right whitespace-nowrap w-32">누적 잔액</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#efefec] dark:divide-[#2a2a2a]">
                          {filteredDesktopEntries.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="py-16 text-center text-xs text-[#787774] dark:text-[#9b9a97]"
                              >
                                {detailYear}년 {detailMonth}월 조건에 맞는 거래 내역이 없습니다.
                              </td>
                            </tr>
                          ) : (
                            filteredDesktopEntries.map((entry) => {
                              const isIn = entry.deposit > 0;
                              const isTransfer = Boolean(entry.transferGroupId);
                              const counterpart = isTransfer
                                ? entries.find(
                                    (o) =>
                                      o.transferGroupId === entry.transferGroupId &&
                                      o.id !== entry.id,
                                  )
                                : undefined;
                              const cpName = counterpart
                                ? accountNameByCode.get(counterpart.code) ?? counterpart.code
                                : '';
                              const curName = account?.name ?? entry.code;

                              return (
                                <tr
                                  key={entry.id}
                                  onClick={() => onEditEntry(entry)}
                                  className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626] cursor-pointer transition"
                                >
                                  <td className="py-2.5 px-4 tabular-nums whitespace-nowrap text-[#5a5854] dark:text-[#b8b8b5]">
                                    {entry.year}.{pad2(entry.month)}.{pad2(entry.day)}{' '}
                                    <span className="text-[#9b9a97]">
                                      ({getDayOfWeekShort(entry.year, entry.month, entry.day)})
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-2 text-center whitespace-nowrap">
                                    <span
                                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        isTransfer
                                          ? 'bg-[#f1f1ef] dark:bg-[#2e2e2e] text-[#5a5854] dark:text-[#c7c7c4]'
                                          : isIn
                                            ? 'bg-[#e7f5ff] dark:bg-[#193047] text-[#1c7ed6] dark:text-[#74c0fc]'
                                            : 'bg-[#fff5f5] dark:bg-[#3f2020] text-[#c92a2a] dark:text-[#ff8787]'
                                      }`}
                                    >
                                      {isTransfer ? '이체' : isIn ? '입금' : '출금'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 min-w-[160px]">
                                    <div className="font-medium text-[#37352f] dark:text-[#e6e6e4] truncate">
                                      {entry.desc}
                                    </div>
                                    {isTransfer && counterpart && (
                                      <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">
                                        {isIn ? `${cpName} → ${curName}` : `${curName} → ${cpName}`}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-[#787774] dark:text-[#9b9a97] truncate max-w-[180px]">
                                    {entry.memo || '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-medium text-[#1c7ed6] dark:text-[#74c0fc]">
                                    {entry.deposit > 0 ? formatNumber(entry.deposit) : '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-medium text-[#c92a2a] dark:text-[#ff8787]">
                                    {entry.withdraw > 0 ? formatNumber(entry.withdraw) : '-'}
                                  </td>
                                  <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap font-semibold text-[#37352f] dark:text-white">
                                    {formatNumber(entry.runningBalance)}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="px-4 py-2.5 bg-[#f7f7f5] dark:bg-[#252525] border-t border-[#e8e8e5] dark:border-[#2f2f2f] flex items-center justify-end gap-6 text-xs font-semibold tabular-nums shrink-0">
                      <span className="text-[#787774] dark:text-[#9b9a97]">필터 합계</span>
                      <span className="text-[#1c7ed6] dark:text-[#74c0fc]">
                        입금 {formatKrw(filteredIn)}
                      </span>
                      <span className="text-[#c92a2a] dark:text-[#ff8787]">
                        출금 {formatKrw(filteredOut)}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {detailTab === 'monthly' && (
                <div className="flex-1 min-h-0 rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-col overflow-hidden bg-white dark:bg-[#1e1e1e]">
                  <div className="px-4 py-2 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[11px] text-[#787774] dark:text-[#9b9a97] shrink-0">
                    월을 클릭하면 해당 월의 일일 원장 내역으로 바로 이동합니다.
                  </div>
                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                        <tr>
                          <th className="py-2.5 px-4 text-left">월</th>
                          <th className="py-2.5 px-4 text-right">입금</th>
                          <th className="py-2.5 px-4 text-right">출금</th>
                          <th className="py-2.5 px-4 text-right">순변동</th>
                          <th className="py-2.5 px-4 text-right">월말 누적잔액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efefec] dark:divide-[#2a2a2a]">
                        {monthlyRows.map((row) => {
                          const diff = row.inSum - row.outSum;
                          return (
                            <tr
                              key={row.period}
                              onClick={() => {
                                setDetailMonth(row.period);
                                switchDetailTab('daily');
                              }}
                              className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626] cursor-pointer transition tabular-nums"
                            >
                              <td className="py-2.5 px-4 font-semibold">{row.period}월</td>
                              <td className="py-2.5 px-4 text-right text-[#1c7ed6] dark:text-[#74c0fc] font-medium">
                                {formatNumber(row.inSum)}
                              </td>
                              <td className="py-2.5 px-4 text-right text-[#c92a2a] dark:text-[#ff8787] font-medium">
                                {formatNumber(row.outSum)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-medium">
                                {diff >= 0 ? `+${formatNumber(diff)}` : formatNumber(diff)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold">
                                {formatNumber(row.endingBalance)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {detailTab === 'yearly' && (
                <div className="flex-1 min-h-0 rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-col overflow-hidden bg-white dark:bg-[#1e1e1e]">
                  <div className="px-4 py-2 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[11px] text-[#787774] dark:text-[#9b9a97] shrink-0">
                    연도를 클릭하면 해당 연도의 월별 요약으로 이동합니다.
                  </div>
                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                        <tr>
                          <th className="py-2.5 px-4 text-left">연도</th>
                          <th className="py-2.5 px-4 text-right">연간 입금</th>
                          <th className="py-2.5 px-4 text-right">연간 출금</th>
                          <th className="py-2.5 px-4 text-right">연간 순변동</th>
                          <th className="py-2.5 px-4 text-right">연말 누적잔액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efefec] dark:divide-[#2a2a2a]">
                        {yearlyRows.map((row) => {
                          const diff = row.inSum - row.outSum;
                          return (
                            <tr
                              key={row.period}
                              onClick={() => {
                                setDetailYear(row.period);
                                switchDetailTab('monthly');
                              }}
                              className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626] cursor-pointer transition tabular-nums"
                            >
                              <td className="py-3 px-4 font-semibold">{row.period}년</td>
                              <td className="py-3 px-4 text-right text-[#1c7ed6] dark:text-[#74c0fc] font-medium">
                                {formatNumber(row.inSum)}
                              </td>
                              <td className="py-3 px-4 text-right text-[#c92a2a] dark:text-[#ff8787] font-medium">
                                {formatNumber(row.outSum)}
                              </td>
                              <td className="py-3 px-4 text-right font-medium">
                                {diff >= 0 ? `+${formatNumber(diff)}` : formatNumber(diff)}
                              </td>
                              <td className="py-3 px-4 text-right font-bold">
                                {formatNumber(row.endingBalance)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 모바일 전용: 기존 iOS 스타일 (100% 보존)
  // --------------------------------------------------------------------------
  if (!selectedCode) {
    return (
      <div className="p-3.5 space-y-3">
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] py-4 px-4 flex items-center justify-center shadow-2xs">
          <div className="text-xl font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7]">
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
                {items.map(({ account: acc, balance }) => (
                  <button
                    key={acc.code}
                    type="button"
                    onClick={() => {
                      setDetailYear(currentYear);
                      setDetailMonth(currentMonth);
                      setDetailTab('daily');
                      onSelectAccount(acc.code);
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                        {acc.name}{' '}
                        <span className="text-xs font-mono text-[#8e8e93] dark:text-[#98989d] ml-1">
                          {acc.code}
                        </span>
                      </div>
                      <div className="text-xs text-[#8e8e93] dark:text-[#98989d] truncate">
                        {acc.memo}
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

      {/* 일일 | 월별 | 연별 세그먼트 (상단 고정 위치 — 탭 전환 시 위치 변동 방지) */}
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

      {/* 월/연 이동 바 (일일/월별/연별 아래에 배치) */}
      {detailTab !== 'yearly' && (
        <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between">
          <button
            type="button"
            aria-label={detailTab === 'monthly' ? '이전 연도' : '이전 달'}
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
            aria-label={detailTab === 'monthly' ? '다음 연도' : '다음 달'}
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

      {/* 4칸 KPI 바 (현재 탭 기준 자동 반영) */}
      {(() => {
        const mobIn =
          detailTab === 'monthly'
            ? monthlyRows.reduce((s, r) => s + r.inSum, 0)
            : detailTab === 'yearly'
              ? yearlyRows.reduce((s, r) => s + r.inSum, 0)
              : monthIn;
        const mobOut =
          detailTab === 'monthly'
            ? monthlyRows.reduce((s, r) => s + r.outSum, 0)
            : detailTab === 'yearly'
              ? yearlyRows.reduce((s, r) => s + r.outSum, 0)
              : monthOut;
        const mobBal =
          detailTab === 'monthly'
            ? monthlyRows[monthlyRows.length - 1]?.endingBalance ?? 0
            : detailTab === 'yearly'
              ? currentAccBal
              : endingBal;
        return (
          <div className="grid grid-cols-4 bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#38383a] py-2.5 px-1 text-center text-xs">
            <div>
              <div className="text-[#8e8e93] dark:text-[#98989d]">입금</div>
              <div className="font-bold tabular-nums text-[#007aff] dark:text-[#409cff] mt-0.5">
                {formatNumber(mobIn)}
              </div>
            </div>
            <div>
              <div className="text-[#8e8e93] dark:text-[#98989d]">출금</div>
              <div className="font-bold tabular-nums text-[#ff3b30] dark:text-[#ff6961] mt-0.5">
                {formatNumber(mobOut)}
              </div>
            </div>
            <div>
              <div className="text-[#8e8e93] dark:text-[#98989d]">합계</div>
              <div className="font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
                {formatNumber(mobIn - mobOut)}
              </div>
            </div>
            <div>
              <div className="text-[#8e8e93] dark:text-[#98989d]">누적잔액</div>
              <div className="font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
                {formatNumber(mobBal)}
              </div>
            </div>
          </div>
        );
      })()}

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
