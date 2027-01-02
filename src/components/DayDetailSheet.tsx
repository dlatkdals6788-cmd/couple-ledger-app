import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { dedupeTransferDisplayEntries } from '../domain/transferDisplay';
import type { AccountCode, CodeMasterItem, JournalEntry } from '../types/ledger';
import { formatKrw, getDayOfWeekLong, pad2 } from '../utils/format';

interface DayDetailSheetProps {
  open: boolean;
  year: number;
  month: number;
  day: number;
  daysInMonth: number;
  entries: readonly JournalEntry[];
  codeMaster: readonly CodeMasterItem[];
  accountFilter?: AccountCode | 'ALL';
  onClose: () => void;
  onChangeDay: (nextDay: number) => void;
  onPrevDay?: () => void;
  onNextDay?: () => void;
  onAddNew: () => void;
  onEditEntry: (entry: JournalEntry) => void;
}

/**
 * ① 가계부 달력 날짜 터치 시 하단에서 스윽 올라오는 일자 상세 패널
 */
export function DayDetailSheet({
  open,
  year,
  month,
  day,
  entries,
  codeMaster,
  accountFilter = 'ALL',
  onClose,
  onChangeDay,
  onPrevDay,
  onNextDay,
  onAddNew,
  onEditEntry,
}: DayDetailSheetProps) {
  if (!open) return null;

  const accountMap = new Map(codeMaster.map((c) => [c.code, c]));
  const selectedCode = accountFilter === 'ALL' ? null : accountFilter;
  const dayEntries = entries.filter(
    (e) =>
      e.year === year &&
      e.month === month &&
      e.day === day &&
      (!selectedCode || e.code === selectedCode),
  );
  const displayDayEntries = dedupeTransferDisplayEntries(dayEntries, !selectedCode);
  const extIn = selectedCode
    ? dayEntries.reduce((s, e) => s + e.deposit, 0)
    : dayEntries.filter((e) => !e.transferGroupId).reduce((s, e) => s + e.deposit, 0);
  const extOut = selectedCode
    ? dayEntries.reduce((s, e) => s + e.withdraw, 0)
    : dayEntries.filter((e) => !e.transferGroupId).reduce((s, e) => s + e.withdraw, 0);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/50 flex items-end justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${month}월 ${day}일 상세 내역`}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#1c1c1e] rounded-t-3xl border-t border-[#d1d1d6] dark:border-[#38383a] shadow-2xl flex flex-col max-h-[72vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 상단 날짜 & 당일 입금/출금 요약 */}
        <div className="px-5 py-3.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-3xl font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7]">
              {day}
            </span>
            <div className="leading-tight">
              <div className="text-xs text-[#8e8e93] dark:text-[#98989d]">
                {year}. {pad2(month)}.
              </div>
              <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[11px] font-medium text-[#3a3a3c] dark:text-[#e5e5ea]">
                {getDayOfWeekLong(year, month, day)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
            <span className="text-[#007aff] dark:text-[#409cff]">{formatKrw(extIn)}</span>
            <span className="text-[#ff3b30] dark:text-[#ff6961]">{formatKrw(extOut)}</span>
          </div>
        </div>

        {/* 일자 거래 목록 (최대 6줄까지 바로 보이고, 7줄 이상부터 내부 스크롤) */}
        <div className="max-h-[348px] overflow-y-auto divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
          {displayDayEntries.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
              이 날짜에 기록된 내역이 없습니다.
            </div>
          ) : (
            displayDayEntries.map((entry) => {
              const isIn = entry.deposit > 0;
              const amt = isIn ? entry.deposit : entry.withdraw;
              const accName = accountMap.get(entry.code)?.name ?? entry.code;
              const counterpart = entry.transferGroupId
                ? entries.find(
                    (other) => other.transferGroupId === entry.transferGroupId && other.id !== entry.id,
                  )
                : undefined;
              const counterpartName = counterpart
                ? accountMap.get(counterpart.code)?.name ?? counterpart.code
                : '';

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditEntry(entry)}
                  className="w-full min-h-[58px] px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer transition"
                >
                  <span className="w-16 shrink-0 text-xs text-[#8e8e93] dark:text-[#98989d] truncate">
                    {entry.transferGroupId ? '이체' : accName}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                      {entry.desc}
                    </div>
                    <div className="text-xs text-[#8e8e93] dark:text-[#98989d] truncate">
                      {entry.transferGroupId && counterpart
                        ? isIn
                          ? `${counterpartName} → ${accName}`
                          : `${accName} → ${counterpartName}`
                        : accName}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-bold tabular-nums ${
                      entry.transferGroupId
                        ? 'text-[#1c1c1e] dark:text-[#f2f2f7]'
                        : isIn
                          ? 'text-[#007aff] dark:text-[#409cff]'
                          : 'text-[#ff3b30] dark:text-[#ff6961]'
                    }`}
                  >
                    {formatKrw(amt)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* 하단 조작 바 */}
        <div className="px-5 pt-3 pb-[max(26px,calc(16px+env(safe-area-inset-bottom)))] border-t border-[#e5e5ea] dark:border-[#2c2c2e] bg-white dark:bg-[#1c1c1e] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-6">
            <button
              type="button"
              aria-label="이전 날짜"
              onClick={() => (onPrevDay ? onPrevDay() : onChangeDay(day - 1))}
              className="p-1.5 text-[#3a3a3c] dark:text-[#e5e5ea] cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="다음 날짜"
              onClick={() => (onNextDay ? onNextDay() : onChangeDay(day + 1))}
              className="p-1.5 text-[#3a3a3c] dark:text-[#e5e5ea] cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#007aff] dark:bg-[#0a84ff] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
