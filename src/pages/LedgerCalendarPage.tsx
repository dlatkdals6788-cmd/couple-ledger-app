import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  calculateMonthlyDailySummaries,
  calculateMonthlyExternalFlow,
} from '../domain/calculations';
import type { JournalEntry } from '../types/ledger';
import { formatNumber } from '../utils/format';

interface LedgerCalendarPageProps {
  year: number;
  month: number;
  selectedDay: number;
  daySheetOpen: boolean;
  entries: readonly JournalEntry[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDay: (day: number) => void;
}

const WEEK_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/**
 * ① 가계부: 달력 전용 화면 (스크롤 없이 한눈에 보고 날짜 터치 시 하단 상세 패널 오픈)
 */
export function LedgerCalendarPage({
  year,
  month,
  selectedDay,
  daySheetOpen,
  entries,
  onPrevMonth,
  onNextMonth,
  onSelectDay,
}: LedgerCalendarPageProps) {
  const flow = calculateMonthlyExternalFlow(entries, year, month);
  const dailyMap = calculateMonthlyDailySummaries(entries, year, month);

  const firstDow = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const trailingCount = (7 - ((firstDow + daysInMonth) % 7)) % 7;

  return (
    <div className="flex flex-col bg-[#f2f2f7] dark:bg-black">
      {/* 상단 연월 이동 바 */}
      <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between">
        <button
          type="button"
          aria-label="이전 달"
          onClick={onPrevMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-base font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7]">
          {year}년 {month}월
        </span>
        <button
          type="button"
          aria-label="다음 달"
          onClick={onNextMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* 당월 입금 / 출금 / 합계 요약 띠 */}
      <div className="grid grid-cols-3 bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#38383a] py-2.5 px-2 text-center">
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

      {/* 7열 달력 그리드 */}
      <div className="grid grid-cols-7 w-full border-l border-[#e5e5ea] dark:border-[#2c2c2e] bg-white dark:bg-[#1c1c1e]">
        {WEEK_LABELS.map((dw, idx) => (
          <div
            key={dw}
            className={`text-center text-[11px] py-1.5 font-semibold border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f9f9fb] dark:bg-[#1c1c1e] ${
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

        {Array.from({ length: firstDow }).map((_, idx) => (
          <div
            key={`lead-${idx}`}
            className="min-h-[68px] md:min-h-[82px] border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f2f2f7]/60 dark:bg-[#141416]"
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
              onClick={() => onSelectDay(d)}
              className={`min-h-[68px] md:min-h-[82px] px-0.5 py-1 border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] flex flex-col justify-between text-left cursor-pointer transition ${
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
                  <div className="text-[9px] md:text-[11px] leading-[1.2] tracking-tight text-[#007aff] dark:text-[#409cff] font-semibold tabular-nums whitespace-nowrap">
                    {formatNumber(info.extIn)}
                  </div>
                )}
                {(info?.extOut ?? 0) > 0 && (
                  <div className="text-[9px] md:text-[11px] leading-[1.2] tracking-tight text-[#ff3b30] dark:text-[#ff6961] font-semibold tabular-nums whitespace-nowrap">
                    {formatNumber(info.extOut)}
                  </div>
                )}
                {hasBoth && (
                  <div className="text-[9px] md:text-[11px] leading-[1.2] tracking-tight text-[#1c1c1e] dark:text-[#f2f2f7] font-bold tabular-nums whitespace-nowrap">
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
            className="min-h-[68px] md:min-h-[82px] border-b border-r border-[#e5e5ea] dark:border-[#2c2c2e] bg-[#f2f2f7]/60 dark:bg-[#141416]"
          />
        ))}
      </div>

      <div className="px-4 py-2.5 text-[11px] text-[#8e8e93] dark:text-[#98989d] flex items-center justify-between">
        <span>날짜를 누르면 하단에 상세 내역이 올라옵니다</span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#ff9500] inline-block" />
          이체 포함
        </span>
      </div>
    </div>
  );
}
