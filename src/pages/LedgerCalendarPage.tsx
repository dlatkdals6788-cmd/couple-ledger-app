import { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { PcHeaderKpi, PcWorkspaceHeader } from '../components/PcWorkspaceHeader';
import {
  calculateMonthlyDailySummaries,
  calculateMonthlyExternalFlow,
} from '../domain/calculations';
import { dedupeTransferDisplayEntries } from '../domain/transferDisplay';
import { useIsDesktop } from '../hooks/useIsDesktop';
import type { AccountCode, CodeMasterItem, JournalEntry } from '../types/ledger';
import { formatKrw, formatNumber, getDayOfWeekLong, pad2 } from '../utils/format';

interface LedgerCalendarPageProps {
  year: number;
  month: number;
  selectedDay: number;
  daySheetOpen: boolean;
  entries: readonly JournalEntry[];
  codeMaster?: readonly CodeMasterItem[];
  accountFilter?: AccountCode | 'ALL';
  onChangeAccountFilter?: (next: AccountCode | 'ALL') => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday?: () => void;
  onSelectDay: (day: number) => void;
  onChangeDay?: (day: number) => void;
  onPrevDay?: () => void;
  onNextDay?: () => void;
  onAddNew?: () => void;
  onEditEntry?: (entry: JournalEntry) => void;
}

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/**
 * ① 가계부
 * - PC(768px 이상): 전체 폭 노션 달력 + 자산별 필터 + 우측 고정 일자 상세 패널
 * - 모바일(768px 미만): 한 화면 무스크롤 달력 + 자산별 필터 + 좌우 스와이프 월 이동 + 하단 시트
 */
export function LedgerCalendarPage({
  year,
  month,
  selectedDay,
  daySheetOpen,
  entries,
  codeMaster = [],
  accountFilter = 'ALL',
  onChangeAccountFilter,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onSelectDay,
  onChangeDay,
  onPrevDay,
  onNextDay,
  onAddNew,
  onEditEntry,
}: LedgerCalendarPageProps) {
  const isDesktop = useIsDesktop();
  const wheelLockUntilRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);

  const selectedCode = accountFilter === 'ALL' ? null : accountFilter;
  const flow = calculateMonthlyExternalFlow(entries, year, month, selectedCode);
  const dailyMap = calculateMonthlyDailySummaries(entries, year, month, selectedCode);

  const filterAccounts = useMemo(() => {
    const activeCodesInMonth = new Set(
      entries.filter((e) => e.year === year && e.month === month).map((e) => e.code),
    );
    return codeMaster.filter(
      (c) => c.active !== false || activeCodesInMonth.has(c.code) || c.code === accountFilter,
    );
  }, [codeMaster, entries, year, month, accountFilter]);

  const firstDow = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const trailingCount = (7 - ((firstDow + daysInMonth) % 7)) % 7;

  // --------------------------------------------------------------------------
  // PC 전용: 전체 폭 달력 + 자산별 필터 + 우측 일자 상세 패널 (노션 미니멀)
  // --------------------------------------------------------------------------
  if (isDesktop) {
    const accountMap = new Map(codeMaster.map((c) => [c.code, c]));
    const safeDay = Math.max(1, Math.min(selectedDay, daysInMonth));
    const dayEntries = entries.filter(
      (e) =>
        e.year === year &&
        e.month === month &&
        e.day === safeDay &&
        (!selectedCode || e.code === selectedCode),
    );
    const displayDayEntries = dedupeTransferDisplayEntries(dayEntries, !selectedCode);
    const dayExtIn = selectedCode
      ? dayEntries.reduce((s, e) => s + e.deposit, 0)
      : dayEntries.filter((e) => !e.transferGroupId).reduce((s, e) => s + e.deposit, 0);
    const dayExtOut = selectedCode
      ? dayEntries.reduce((s, e) => s + e.withdraw, 0)
      : dayEntries.filter((e) => !e.transferGroupId).reduce((s, e) => s + e.withdraw, 0);

    const handleDayStep = (nextDay: number) => {
      const clamped = Math.max(1, Math.min(daysInMonth, nextDay));
      if (onChangeDay) {
        onChangeDay(clamped);
      } else {
        onSelectDay(clamped);
      }
    };

    const handleCalendarWheel = (event: React.WheelEvent<HTMLDivElement>) => {
      if (Math.abs(event.deltaY) < 15) return;
      const now = Date.now();
      if (now < wheelLockUntilRef.current) return;
      wheelLockUntilRef.current = now + 320;
      if (event.deltaY > 0) {
        onNextMonth();
      } else {
        onPrevMonth();
      }
    };

    return (
      <div className="h-full flex flex-col bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4] overflow-hidden">
        {/* 상단 노션 헤더 바 (전 화면 동일 높이 96px) */}
        <PcWorkspaceHeader
          title="가계부"
          left={
            <div className="flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5">
              <button
                type="button"
                aria-label="이전 달"
                onClick={onPrevMonth}
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="w-24 text-center text-xs font-semibold tabular-nums whitespace-nowrap">
                {year}년 {month}월
              </span>
              <button
                type="button"
                aria-label="다음 달"
                onClick={onNextMonth}
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {onGoToday && (
                <button
                  type="button"
                  onClick={onGoToday}
                  className="ml-0.5 px-2 py-1 rounded text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer whitespace-nowrap"
                >
                  오늘
                </button>
              )}
            </div>
          }
          right={
            <>
              <PcHeaderKpi label="입금" value={formatNumber(flow.inSum)} tone="in" />
              <PcHeaderKpi label="출금" value={formatNumber(flow.outSum)} tone="out" />
              <PcHeaderKpi label="합계" value={formatNumber(flow.net)} />
            </>
          }
        />

        {/* PC 자산별 필터 바 (기본 전체) */}
        {filterAccounts.length > 0 && onChangeAccountFilter && (
          <div className="px-6 py-2 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] flex items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden shrink-0">
            <button
              type="button"
              onClick={() => onChangeAccountFilter('ALL')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                accountFilter === 'ALL'
                  ? 'bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-semibold'
                  : 'bg-[#f1f1ef] dark:bg-[#2a2a2a] text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#e8e8e4] dark:hover:bg-[#333333]'
              }`}
            >
              전체
            </button>
            {filterAccounts.map((acc) => {
              const active = accountFilter === acc.code;
              return (
                <button
                  key={acc.code}
                  type="button"
                  onClick={() => onChangeAccountFilter(acc.code)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition flex items-center gap-1 ${
                    active
                      ? 'bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-semibold'
                      : 'bg-[#f1f1ef] dark:bg-[#2a2a2a] text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#e8e8e4] dark:hover:bg-[#333333]'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-80">{acc.code}</span>
                  <span>{acc.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 좌측 달력 + 우측 일자 상세 분할 */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* 달력 영역 (마우스 휠 스크롤로 월 이동) */}
          <div
            onWheel={handleCalendarWheel}
            className="flex-1 min-w-0 flex flex-col overflow-hidden"
          >
            <div className="grid grid-cols-7 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1e1e1e] shrink-0">
              {WEEK_LABELS.map((dw, idx) => (
                <div
                  key={dw}
                  className={`text-center text-xs py-2 font-medium border-r last:border-r-0 border-[#e8e8e5] dark:border-[#2f2f2f] ${
                    idx === 0
                      ? 'text-[#c92a2a] dark:text-[#ff8787]'
                      : idx === 6
                        ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                        : 'text-[#787774] dark:text-[#9b9a97]'
                  }`}
                >
                  {dw}
                </div>
              ))}
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-7 auto-rows-fr bg-white dark:bg-[#191919]">
              {Array.from({ length: firstDow }).map((_, idx) => (
                <div
                  key={`lead-${idx}`}
                  className="border-b border-r border-[#e8e8e5] dark:border-[#2a2a2a] bg-[#fbfbfa] dark:bg-[#161616]"
                />
              ))}

              {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((d) => {
                const dow = (firstDow + d - 1) % 7;
                const info = dailyMap[d];
                const hasBoth = (info?.extIn ?? 0) > 0 && (info?.extOut ?? 0) > 0;
                const isSelected = safeDay === d;
                const numColor =
                  dow === 0
                    ? 'text-[#c92a2a] dark:text-[#ff8787]'
                    : dow === 6
                      ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                      : 'text-[#37352f] dark:text-[#e6e6e4]';

                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDayStep(d)}
                    className={`min-h-0 px-2.5 py-2 border-b border-r border-[#e8e8e5] dark:border-[#2a2a2a] flex flex-col justify-between text-left cursor-pointer transition overflow-hidden ${
                      isSelected
                        ? 'bg-[#f1f1ef] dark:bg-[#2a2a2a] ring-1 ring-inset ring-[#37352f]/40 dark:ring-[#9b9a97]/60'
                        : 'bg-white dark:bg-[#191919] hover:bg-[#f7f7f5] dark:hover:bg-[#222222]'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-semibold leading-none tabular-nums ${
                          isSelected
                            ? 'px-1.5 py-0.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919]'
                            : numColor
                        }`}
                      >
                        {d}
                      </span>
                      {info?.hasTransfer && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#e67700] dark:bg-[#ffa94d]"
                          title="이체 있음"
                        />
                      )}
                    </div>

                    <div className="w-full text-right space-y-0.5 overflow-hidden">
                      {(info?.extIn ?? 0) > 0 && (
                        <div className="text-[11px] leading-tight text-[#1c7ed6] dark:text-[#74c0fc] font-medium tabular-nums truncate">
                          +{formatNumber(info.extIn)}
                        </div>
                      )}
                      {(info?.extOut ?? 0) > 0 && (
                        <div className="text-[11px] leading-tight text-[#c92a2a] dark:text-[#ff8787] font-medium tabular-nums truncate">
                          -{formatNumber(info.extOut)}
                        </div>
                      )}
                      {hasBoth && (
                        <div className="text-[11px] leading-tight text-[#37352f] dark:text-[#e6e6e4] font-bold tabular-nums truncate">
                          {formatNumber(info.net)}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}

              {Array.from({ length: trailingCount }).map((_, idx) => (
                <div
                  key={`trail-${idx}`}
                  className="border-b border-r border-[#e8e8e5] dark:border-[#2a2a2a] bg-[#fbfbfa] dark:bg-[#161616]"
                />
              ))}
            </div>
          </div>

          {/* 우측 고정 일자 상세 패널 */}
          <aside className="w-80 xl:w-96 shrink-0 border-l border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#e8e8e5] dark:border-[#2f2f2f] shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold tabular-nums">
                    {year}. {pad2(month)}. {pad2(safeDay)}.{' '}
                    <span className="font-normal text-[#787774] dark:text-[#9b9a97] text-xs">
                      {getDayOfWeekLong(year, month, safeDay)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="이전 날짜"
                    onClick={() => (onPrevDay ? onPrevDay() : handleDayStep(safeDay - 1))}
                    className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="다음 날짜"
                    onClick={() => (onNextDay ? onNextDay() : handleDayStep(safeDay + 1))}
                    className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-2 text-xs tabular-nums">
                <span className="text-[#1c7ed6] dark:text-[#74c0fc] font-semibold">
                  입금 {formatKrw(dayExtIn)}
                </span>
                <span className="text-[#c92a2a] dark:text-[#ff8787] font-semibold">
                  출금 {formatKrw(dayExtOut)}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#efefec] dark:divide-[#2a2a2a]">
              {displayDayEntries.length === 0 ? (
                <div className="py-16 px-4 text-center text-xs text-[#787774] dark:text-[#9b9a97]">
                  {month}월 {safeDay}일에 기록된 내역이 없습니다.
                </div>
              ) : (
                displayDayEntries.map((entry) => {
                  const isIn = entry.deposit > 0;
                  const amt = isIn ? entry.deposit : entry.withdraw;
                  const accName = accountMap.get(entry.code)?.name ?? entry.code;
                  const counterpart = entry.transferGroupId
                    ? entries.find(
                        (other) =>
                          other.transferGroupId === entry.transferGroupId &&
                          other.id !== entry.id,
                      )
                    : undefined;
                  const counterpartName = counterpart
                    ? accountMap.get(counterpart.code)?.name ?? counterpart.code
                    : '';

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onEditEntry?.(entry)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#f1f1ef] dark:hover:bg-[#262626] cursor-pointer transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#efefec] dark:bg-[#2e2e2e] text-[10px] font-medium text-[#5a5854] dark:text-[#c7c7c4] shrink-0">
                            {entry.transferGroupId ? '이체' : accName}
                          </span>
                          <span className="text-[13px] font-medium truncate">{entry.desc}</span>
                        </div>
                        <div className="text-[11px] text-[#787774] dark:text-[#9b9a97] truncate mt-0.5">
                          {entry.transferGroupId && counterpart
                            ? isIn
                              ? `${counterpartName} → ${accName}`
                              : `${accName} → ${counterpartName}`
                            : entry.memo || `${entry.code} · ${accName}`}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-bold tabular-nums ${
                          entry.transferGroupId
                            ? 'text-[#37352f] dark:text-[#e6e6e4]'
                            : isIn
                              ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                              : 'text-[#c92a2a] dark:text-[#ff8787]'
                        }`}
                      >
                        {formatKrw(amt)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {onAddNew && (
              <div className="p-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f] shrink-0">
                <button
                  type="button"
                  onClick={onAddNew}
                  className="w-full py-2 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#262626] hover:bg-[#efefec] dark:hover:bg-[#303030] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {month}월 {safeDay}일 거래 추가
                </button>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 모바일 전용: 한 화면 무스크롤 달력 + 자산별 필터 + 좌우 스와이프 월 이동
  // --------------------------------------------------------------------------
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      suppressClickUntilRef.current = Date.now() + 250;
      if (dx < 0) {
        onNextMonth();
      } else {
        onPrevMonth();
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#f2f2f7] dark:bg-black">
      {/* 상단 연월 이동 바 */}
      <div className="bg-white dark:bg-[#1c1c1e] px-4 py-1.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between shrink-0">
        <button
          type="button"
          aria-label="이전 달"
          onClick={onPrevMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-1.5">
          <span className="w-24 text-center text-base font-bold tabular-nums whitespace-nowrap text-[#1c1c1e] dark:text-[#f2f2f7]">
            {year}년 {month}월
          </span>
          {onGoToday && (
            <button
              type="button"
              onClick={onGoToday}
              className="px-2 py-0.5 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[11px] font-semibold text-[#007aff] dark:text-[#0a84ff] cursor-pointer whitespace-nowrap"
            >
              오늘
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="다음 달"
          onClick={onNextMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* 모바일 자산별 필터 칩 (기본 전체 · 한 줄 가로 스크롤) */}
      {filterAccounts.length > 0 && onChangeAccountFilter && (
        <div
          className="bg-white dark:bg-[#1c1c1e] px-3 py-1.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden shrink-0"
          aria-label="자산별 필터"
        >
          <button
            type="button"
            onClick={() => onChangeAccountFilter('ALL')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition shrink-0 ${
              accountFilter === 'ALL'
                ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#aeaeb2]'
            }`}
          >
            전체
          </button>
          {filterAccounts.map((acc) => {
            const active = accountFilter === acc.code;
            return (
              <button
                key={acc.code}
                type="button"
                onClick={() => onChangeAccountFilter(acc.code)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition shrink-0 ${
                  active
                    ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                    : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#aeaeb2]'
                }`}
              >
                {acc.name}
              </button>
            );
          })}
        </div>
      )}

      {/* 당월 입금 / 출금 / 합계 요약 띠 */}
      <div className="grid grid-cols-3 bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#38383a] py-1.5 px-2 text-center shrink-0">
        <div>
          <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">입금</div>
          <div className="text-sm font-bold tabular-nums text-[#007aff] dark:text-[#0a84ff] mt-0.5">
            {formatNumber(flow.inSum)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">출금</div>
          <div className="text-sm font-bold tabular-nums text-[#ff3b30] dark:text-[#ff453a] mt-0.5">
            {formatNumber(flow.outSum)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">합계</div>
          <div className="text-sm font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] mt-0.5">
            {formatNumber(flow.net)}
          </div>
        </div>
      </div>

      {/* 요일 헤더 */}
      <div className="grid grid-cols-7 w-full border-l border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f9f9fb] dark:bg-[#1c1c1e] shrink-0">
        {WEEK_LABELS.map((dw, idx) => (
          <div
            key={dw}
            className={`text-center text-[11px] py-1 font-semibold border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] ${
              idx === 0
                ? 'text-[#ff3b30] dark:text-[#ff453a]'
                : idx === 6
                  ? 'text-[#007aff] dark:text-[#0a84ff]'
                  : 'text-[#8e8e93] dark:text-[#98989d]'
            }`}
          >
            {dw}
          </div>
        ))}
      </div>

      {/* 7열 달력 그리드 (좌우 스와이프 월 이동 · 남은 높이에 맞춰 자동 분배 · 세로 스크롤 없음) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 grid grid-cols-7 auto-rows-fr w-full border-l border-[#e5e5ea] dark:border-[#2c2c2e] bg-white dark:bg-[#1c1c1e] touch-pan-x"
      >
        {Array.from({ length: firstDow }).map((_, idx) => (
          <div
            key={`lead-${idx}`}
            className="border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f2f2f7]/60 dark:bg-[#141416]"
          />
        ))}

        {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((d) => {
          const dow = (firstDow + d - 1) % 7;
          const info = dailyMap[d];
          const hasBoth = (info?.extIn ?? 0) > 0 && (info?.extOut ?? 0) > 0;
          const isSelected = daySheetOpen && selectedDay === d;
          const numColor =
            dow === 0
              ? 'text-[#ff3b30] dark:text-[#ff453a]'
              : dow === 6
                ? 'text-[#007aff] dark:text-[#0a84ff]'
                : 'text-[#1c1c1e] dark:text-[#f2f2f7]';

          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                if (Date.now() < suppressClickUntilRef.current) return;
                onSelectDay(d);
              }}
              className={`min-h-0 px-0.5 py-1 border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] flex flex-col justify-between text-left cursor-pointer transition overflow-hidden ${
                isSelected
                  ? 'bg-[#e5f1ff] dark:bg-[#0a84ff]/20 ring-1 ring-inset ring-[#007aff] dark:ring-[#0a84ff]'
                  : 'bg-white dark:bg-[#1c1c1e] hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e]'
              }`}
            >
              <div className="flex items-center justify-between w-full px-0.5">
                <span
                  className={`text-[11px] font-semibold leading-none ${
                    isSelected
                      ? 'px-1 py-0.5 rounded bg-[#007aff] dark:bg-[#0a84ff] text-white'
                      : numColor
                  }`}
                >
                  {d}
                </span>
                {info?.hasTransfer && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#ff9500]"
                    title="이체 있음"
                  />
                )}
              </div>

              <div className="w-full text-right space-y-px overflow-hidden">
                {(info?.extIn ?? 0) > 0 && (
                  <div className="text-[9px] leading-[1.18] tracking-tight text-[#007aff] dark:text-[#409cff] font-semibold tabular-nums whitespace-nowrap">
                    {formatNumber(info.extIn)}
                  </div>
                )}
                {(info?.extOut ?? 0) > 0 && (
                  <div className="text-[9px] leading-[1.18] tracking-tight text-[#ff3b30] dark:text-[#ff6961] font-semibold tabular-nums whitespace-nowrap">
                    {formatNumber(info.extOut)}
                  </div>
                )}
                {hasBoth && (
                  <div className="text-[9px] leading-[1.18] tracking-tight text-[#1c1c1e] dark:text-[#f2f2f7] font-bold tabular-nums whitespace-nowrap">
                    {formatNumber(info.net)}
                  </div>
                )}
              </div>
            </button>
          );
        })}

        {Array.from({ length: trailingCount }).map((_, idx) => (
          <div
            key={`trail-${idx}`}
            className="border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f2f2f7]/60 dark:bg-[#141416]"
          />
        ))}
      </div>
    </div>
  );
}
