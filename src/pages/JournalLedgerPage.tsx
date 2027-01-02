import { useMemo, useState } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { compareEntriesAsc } from '../domain/calculations';
import { exportEntriesToCsv } from '../domain/csv';
import type { AccountCode, CodeMasterItem, JournalEntry } from '../types/ledger';
import { formatKrw, formatNumber, getDayOfWeekShort, pad2 } from '../utils/format';

interface JournalLedgerPageProps {
  year: number;
  entries: readonly JournalEntry[];
  codeMaster: readonly CodeMasterItem[];
  onPrevYear: () => void;
  onNextYear: () => void;
  onEditEntry: (entry: JournalEntry) => void;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

type TypeFilter = 'all' | 'deposit' | 'withdraw' | 'transfer';
type SortOrder = 'desc' | 'asc';

/**
 * PC 3단계: 사용일지 전체 원장 그리드
 * - 연도/전체연도, 월, 통장, 거래 구분, 검색어 필터 및 정렬 전환
 * - 엑셀(CSV UTF-8 BOM) 내보내기 지원
 * - 행 클릭 시 가계부 입력(수정·삭제) 모달 연동
 */
export function JournalLedgerPage({
  year,
  entries,
  codeMaster,
  onPrevYear,
  onNextYear,
  onEditEntry,
  onNotify,
}: JournalLedgerPageProps) {
  const [allYears, setAllYears] = useState(false);
  const [monthFilter, setMonthFilter] = useState<number | 'all'>('all');
  const [accountFilter, setAccountFilter] = useState<AccountCode | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  const accountMap = useMemo(
    () => new Map(codeMaster.map((c) => [c.code, c])),
    [codeMaster],
  );

  // 이체 상대 통장 표시용 맵
  const transferCounterpartMap = useMemo(() => {
    const byGroup = new Map<string, JournalEntry[]>();
    for (const e of entries) {
      if (!e.transferGroupId) continue;
      const list = byGroup.get(e.transferGroupId);
      if (list) list.push(e);
      else byGroup.set(e.transferGroupId, [e]);
    }
    const result = new Map<string, JournalEntry>();
    for (const rows of byGroup.values()) {
      if (rows.length < 2) continue;
      for (const r of rows) {
        const other = rows.find((o) => o.id !== r.id);
        if (other) result.set(r.id, other);
      }
    }
    return result;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = entries.filter((entry) => {
      if (!allYears && entry.year !== year) return false;
      if (monthFilter !== 'all' && entry.month !== monthFilter) return false;
      if (accountFilter !== 'ALL' && entry.code !== accountFilter) return false;
      if (typeFilter === 'transfer' && !entry.transferGroupId) return false;
      if (typeFilter === 'deposit' && (entry.transferGroupId || entry.deposit <= 0)) return false;
      if (typeFilter === 'withdraw' && (entry.transferGroupId || entry.withdraw <= 0)) return false;
      if (!q) return true;
      const accName = (accountMap.get(entry.code)?.name ?? '').toLowerCase();
      return (
        entry.desc.toLowerCase().includes(q) ||
        entry.memo.toLowerCase().includes(q) ||
        accName.includes(q) ||
        entry.code.toLowerCase().includes(q) ||
        entry.sortKey.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => (sortOrder === 'asc' ? compareEntriesAsc(a, b) : compareEntriesAsc(b, a)));
    return list;
  }, [entries, allYears, year, monthFilter, accountFilter, typeFilter, searchQuery, sortOrder, accountMap]);

  const summary = useMemo(() => {
    let inSum = 0;
    let outSum = 0;
    const transferGroups = new Set<string>();
    for (const e of filteredEntries) {
      inSum += e.deposit;
      outSum += e.withdraw;
      if (e.transferGroupId) transferGroups.add(e.transferGroupId);
    }
    return {
      count: filteredEntries.length,
      transferPairCount: transferGroups.size,
      inSum,
      outSum,
      net: inSum - outSum,
    };
  }, [filteredEntries]);

  const hasFilters =
    allYears ||
    monthFilter !== 'all' ||
    accountFilter !== 'ALL' ||
    typeFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setAllYears(false);
    setMonthFilter('all');
    setAccountFilter('ALL');
    setTypeFilter('all');
    setSearchQuery('');
  };

  const handleExportCsv = () => {
    if (filteredEntries.length === 0) {
      onNotify('내보낼 거래 내역이 없습니다.', 'err');
      return;
    }
    const body = exportEntriesToCsv(filteredEntries, codeMaster);
    const bom = '\uFEFF';
    const blob = new Blob([bom + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const scopeLabel = allYears
      ? '전체연도'
      : monthFilter === 'all'
        ? `${year}`
        : `${year}${pad2(monthFilter)}`;
    link.download = `사용일지_${scopeLabel}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify(`사용일지 ${filteredEntries.length}건을 엑셀(CSV)로 내려받았습니다.`);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4] overflow-hidden">
      {/* 상단 노션 헤더 */}
      <header className="px-6 py-4 border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">사용일지</h1>
            <p className="text-[11px] text-[#787774] dark:text-[#9b9a97] mt-0.5">
              전체 원장 내역을 필터·검색·정렬하고 행을 클릭해 수정하거나 엑셀(CSV)로 내려받습니다.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className={`flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5 transition ${
                allYears ? 'opacity-45 pointer-events-none' : ''
              }`}
            >
              <button
                type="button"
                aria-label="이전 연도"
                onClick={onPrevYear}
                className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-semibold tabular-nums whitespace-nowrap">
                {year}년
              </span>
              <button
                type="button"
                aria-label="다음 연도"
                onClick={onNextYear}
                className="w-6 h-6 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAllYears((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition whitespace-nowrap ${
                allYears
                  ? 'border-[#37352f] dark:border-[#e6e6e4] bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919]'
                  : 'border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f]'
              }`}
            >
              전체 연도
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="px-3 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#252525] hover:bg-[#efefec] dark:hover:bg-[#303030] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>엑셀(CSV) 내보내기</span>
        </button>
      </header>

      {/* 필터 툴바 */}
      <div className="px-6 py-3 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {/* 검색어 */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9b9a97] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="내용 · 비고 · 통장 검색"
              className="w-56 pl-8 pr-7 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#242424] text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9b9a97] hover:text-[#37352f] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 월 필터 */}
          <select
            aria-label="월 필터"
            value={monthFilter === 'all' ? 'all' : String(monthFilter)}
            onChange={(e) =>
              setMonthFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-2.5 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#242424] text-xs font-medium outline-none cursor-pointer"
          >
            <option value="all">월: 전체</option>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                {m}월
              </option>
            ))}
          </select>

          {/* 통장 필터 */}
          <select
            aria-label="통장 필터"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value as AccountCode | 'ALL')}
            className="px-2.5 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#242424] text-xs font-medium outline-none cursor-pointer"
          >
            <option value="ALL">통장: 전체</option>
            {codeMaster.map((acc) => (
              <option key={acc.code} value={acc.code}>
                {acc.code} · {acc.name}
                {acc.active === false ? ' (미사용)' : ''}
              </option>
            ))}
          </select>

          {/* 구분 필터 */}
          <div className="inline-flex bg-[#f1f1ef] dark:bg-[#2a2a2a] p-0.5 rounded-lg text-xs font-medium">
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
                className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                  typeFilter === key
                    ? 'bg-white dark:bg-[#404040] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                    : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 정렬 전환 */}
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="px-2.5 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#242424] hover:bg-[#efefec] dark:hover:bg-[#303030] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-[#787774]" />
            <span>{sortOrder === 'desc' ? '최신순' : '오래된순 (정렬기준)'}</span>
          </button>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#787774] hover:text-[#37352f] dark:hover:text-white hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
            >
              필터 초기화
            </button>
          )}
        </div>
      </div>

      {/* 4칸 KPI 바 */}
      <div className="grid grid-cols-4 gap-3 px-6 py-3 shrink-0">
        <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-2.5">
          <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">조회 건수</div>
          <div className="text-base font-bold tabular-nums mt-0.5 flex items-baseline gap-1.5">
            <span>{formatNumber(summary.count)}건</span>
            {summary.transferPairCount > 0 && (
              <span className="text-[11px] font-normal text-[#787774] dark:text-[#9b9a97]">
                (이체 {summary.transferPairCount}쌍)
              </span>
            )}
          </div>
        </div>
        <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-2.5">
          <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">입금 합계</div>
          <div className="text-base font-bold tabular-nums text-[#1c7ed6] dark:text-[#74c0fc] mt-0.5">
            {formatKrw(summary.inSum)}
          </div>
        </div>
        <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-2.5">
          <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">출금 합계</div>
          <div className="text-base font-bold tabular-nums text-[#c92a2a] dark:text-[#ff8787] mt-0.5">
            {formatKrw(summary.outSum)}
          </div>
        </div>
        <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#202020] px-4 py-2.5">
          <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">차액 (입금 - 출금)</div>
          <div className="text-base font-bold tabular-nums text-[#37352f] dark:text-white mt-0.5">
            {summary.net >= 0 ? `+${formatKrw(summary.net)}` : formatKrw(summary.net)}
          </div>
        </div>
      </div>

      {/* 원장 테이블 */}
      <div className="flex-1 min-h-0 px-6 pb-5 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-col overflow-hidden bg-white dark:bg-[#1e1e1e]">
          <div className="flex-1 overflow-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-[#f7f7f5] dark:bg-[#252525] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                <tr>
                  <th className="py-2.5 px-3.5 text-left whitespace-nowrap w-28">일자</th>
                  <th className="py-2.5 px-3 text-left whitespace-nowrap w-32">통장</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap w-16">구분</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap w-28">입금</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap w-28">출금</th>
                  <th className="py-2.5 px-3 text-left">내용</th>
                  <th className="py-2.5 px-3 text-left w-44">비고</th>
                  <th className="py-2.5 px-3.5 text-center whitespace-nowrap w-20">정렬기준</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efefec] dark:divide-[#2a2a2a]">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-16 text-center text-xs text-[#787774] dark:text-[#9b9a97]"
                    >
                      조건에 맞는 사용일지 거래가 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry) => {
                    const isIn = entry.deposit > 0;
                    const isTransfer = Boolean(entry.transferGroupId);
                    const acc = accountMap.get(entry.code);
                    const accName = acc?.name ?? entry.code;
                    const counterpart = isTransfer ? transferCounterpartMap.get(entry.id) : undefined;
                    const cpName = counterpart
                      ? accountMap.get(counterpart.code)?.name ?? counterpart.code
                      : '';

                    return (
                      <tr
                        key={entry.id}
                        onClick={() => onEditEntry(entry)}
                        className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626] cursor-pointer transition"
                      >
                        <td className="py-2.5 px-3.5 tabular-nums whitespace-nowrap text-[#5a5854] dark:text-[#b8b8b5]">
                          {entry.year}.{pad2(entry.month)}.{pad2(entry.day)}{' '}
                          <span className="text-[#9b9a97]">
                            ({getDayOfWeekShort(entry.year, entry.month, entry.day)})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded bg-[#efefec] dark:bg-[#333333] font-mono text-[10px] font-semibold text-[#5a5854] dark:text-[#d1d1ce]">
                              {entry.code}
                            </span>
                            <span className="font-medium text-[#37352f] dark:text-[#e6e6e4] truncate max-w-[92px]">
                              {accName}
                            </span>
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
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-medium text-[#1c7ed6] dark:text-[#74c0fc]">
                          {entry.deposit > 0 ? formatNumber(entry.deposit) : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-medium text-[#c92a2a] dark:text-[#ff8787]">
                          {entry.withdraw > 0 ? formatNumber(entry.withdraw) : '-'}
                        </td>
                        <td className="py-2.5 px-3 min-w-[160px]">
                          <div className="font-medium text-[#37352f] dark:text-[#e6e6e4] truncate">
                            {entry.desc}
                          </div>
                          {isTransfer && counterpart && (
                            <div className="text-[11px] text-[#787774] dark:text-[#9b9a97]">
                              {isIn ? `${cpName} → ${accName}` : `${accName} → ${cpName}`}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#787774] dark:text-[#9b9a97] truncate max-w-[180px]">
                          {entry.memo || '-'}
                        </td>
                        <td className="py-2.5 px-3.5 text-center font-mono text-[11px] text-[#787774] dark:text-[#9b9a97] whitespace-nowrap">
                          {entry.sortKey}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 bg-[#f7f7f5] dark:bg-[#252525] border-t border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-wrap items-center justify-between gap-4 text-xs font-semibold tabular-nums shrink-0">
            <span className="text-[#787774] dark:text-[#9b9a97] font-normal">
              행을 클릭하면 가계부 입력(수정·삭제) 창이 열립니다 · 총 {formatNumber(summary.count)}건
            </span>
            <div className="flex items-center gap-5">
              <span className="text-[#1c7ed6] dark:text-[#74c0fc]">
                입금 {formatKrw(summary.inSum)}
              </span>
              <span className="text-[#c92a2a] dark:text-[#ff8787]">
                출금 {formatKrw(summary.outSum)}
              </span>
              <span className="text-[#37352f] dark:text-white">
                차액 {summary.net >= 0 ? `+${formatKrw(summary.net)}` : formatKrw(summary.net)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
