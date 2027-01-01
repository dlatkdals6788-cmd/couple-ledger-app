import { useState } from 'react';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import {
  calculatePcPlanTotals,
  calculateStatsAggregation,
} from '../domain/calculations';
import { groupMobilePlanItems } from '../domain/planUtils';
import type {
  CodeMasterItem,
  JournalEntry,
  OpeningBalanceItem,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import { formatKrw, formatNumber } from '../utils/format';

interface StatsPageProps {
  year: number;
  month: number;
  codeMaster: readonly CodeMasterItem[];
  entries: readonly JournalEntry[];
  openingBalances: readonly OpeningBalanceItem[];
  pcPlans: readonly PcMonthlySettlementPlan[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

type StatsTab = 'agg' | 'plan';

/**
 * ③ 통계: 집계표(B19~Q32 원장 실시간 집계) + 월 정산(B3~N16 PC 시트 읽기 전용 조회)
 */
export function StatsPage({
  year,
  month,
  codeMaster,
  entries,
  openingBalances,
  pcPlans,
  onPrevMonth,
  onNextMonth,
}: StatsPageProps) {
  const [tab, setTab] = useState<StatsTab>('agg');

  const allAggRows = calculateStatsAggregation(entries, codeMaster, year, month, openingBalances);
  const aggRows = allAggRows.filter(
    (r) =>
      r.account.active !== false ||
      r.inSum !== 0 ||
      r.outSum !== 0 ||
      r.endingBalance !== 0,
  );
  const totalIn = aggRows.reduce((s, r) => s + r.inSum, 0);
  const totalOut = aggRows.reduce((s, r) => s + r.outSum, 0);
  const totalBalance = aggRows.reduce((s, r) => s + r.endingBalance, 0);
  const maxBalance = Math.max(...aggRows.map((r) => Math.max(0, r.endingBalance)), 1);

  const matchedPlan = pcPlans.find((p) => p.year === year && p.month === month);

  return (
    <div className="flex flex-col md:max-w-6xl md:mx-auto md:px-6 md:py-5 md:space-y-4">
      {/* PC 상단 노션 헤더 */}
      <div className="hidden md:flex md:items-center md:justify-between md:border-b md:border-[#e8e8e5] md:dark:border-[#2f2f2f] md:pb-4">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#37352f] dark:text-[#e6e6e4]">
              통계
            </h1>
            <p className="text-xs text-[#787774] dark:text-[#9b9a97] mt-0.5">
              통장별 입출금 집계표와 PC에서 관리하는 월 정산 내역을 확인합니다.
            </p>
          </div>
          <div className="flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5">
            <button
              type="button"
              aria-label="이전 달"
              onClick={onPrevMonth}
              className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-xs font-semibold tabular-nums whitespace-nowrap text-[#37352f] dark:text-[#e6e6e4]">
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
          </div>
        </div>

        <div className="inline-flex bg-[#f1f1ef] dark:bg-[#2a2a2a] p-0.5 rounded-lg text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('agg')}
            className={`px-3 py-1.5 rounded-md cursor-pointer transition ${
              tab === 'agg'
                ? 'bg-white dark:bg-[#404040] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
            }`}
          >
            집계표 (B19~Q32)
          </button>
          <button
            type="button"
            onClick={() => setTab('plan')}
            className={`px-3 py-1.5 rounded-md cursor-pointer transition ${
              tab === 'plan'
                ? 'bg-white dark:bg-[#404040] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
            }`}
          >
            월 정산 (B3~N16)
          </button>
        </div>
      </div>

      {/* 모바일 연월 이동 바 */}
      <div className="md:hidden bg-white dark:bg-[#1c1c1e] px-4 py-2.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between">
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

      {/* 모바일 집계표 | 월 정산 세그먼트 */}
      <div className="md:hidden bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e]">
        <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('agg')}
            className={`py-1.5 rounded-[10px] cursor-pointer transition ${
              tab === 'agg'
                ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                : 'text-[#636366] dark:text-[#98989d]'
            }`}
          >
            집계표 (B19~Q32)
          </button>
          <button
            type="button"
            onClick={() => setTab('plan')}
            className={`py-1.5 rounded-[10px] cursor-pointer transition ${
              tab === 'plan'
                ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                : 'text-[#636366] dark:text-[#98989d]'
            }`}
          >
            월 정산 (B3~N16)
          </button>
        </div>
      </div>

      <div className="p-4 md:p-0 space-y-4">
        {tab === 'agg' ? (
          <>
            <p className="text-xs text-[#8e8e93] dark:text-[#98989d] md:text-[#787774] px-1 md:px-0">
              사용일지(원장) 입력 즉시 자동 계산되는 통장별 입금·출금·잔액 집계표입니다.
            </p>

            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[1.35fr_1fr] lg:items-start lg:gap-5">
            {/* B19~Q32 집계 테이블 (천만 원 이상 금액도 겹치지 않도록 열 비율 및 간격 최적화) */}
            <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] overflow-hidden shadow-2xs md:shadow-none text-[11px] sm:text-xs">
              <div className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-2.5 bg-[#f9f9fb] md:bg-[#f7f7f5] dark:bg-[#2c2c2e]/70 md:dark:bg-[#262626] border-b border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] font-semibold text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
                <span>통장</span>
                <span className="text-right">입금</span>
                <span className="text-right">출금</span>
                <span className="text-right">누적 잔액</span>
              </div>
              <div className="divide-y divide-[#e5e5ea] md:divide-[#efefec] dark:divide-[#2c2c2e]">
                {aggRows.map(({ account, inSum, outSum, endingBalance }) => (
                  <div
                    key={account.code}
                    className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-3 items-center tabular-nums"
                  >
                    <span className="font-semibold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7] truncate">
                      <span className="font-mono text-[#8e8e93] dark:text-[#98989d] mr-1">
                        {account.code}
                      </span>
                      {account.name}
                    </span>
                    <span className="text-right text-[#007aff] md:text-[#1c7ed6] dark:text-[#409cff] md:dark:text-[#74c0fc] font-medium whitespace-nowrap">
                      {formatNumber(inSum)}
                    </span>
                    <span className="text-right text-[#ff3b30] md:text-[#c92a2a] dark:text-[#ff6961] md:dark:text-[#ff8787] font-medium whitespace-nowrap">
                      {formatNumber(outSum)}
                    </span>
                    <span className="text-right font-bold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7] whitespace-nowrap">
                      {formatNumber(endingBalance)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-3 bg-[#f9f9fb] md:bg-[#f7f7f5] dark:bg-[#2c2c2e]/70 md:dark:bg-[#262626] border-t border-[#d1d1d6] md:border-[#e8e8e5] dark:border-[#38383a] md:dark:border-[#2f2f2f] font-bold tabular-nums">
                <span className="text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">합계</span>
                <span className="text-right text-[#007aff] md:text-[#1c7ed6] dark:text-[#409cff] md:dark:text-[#74c0fc] whitespace-nowrap">
                  {formatNumber(totalIn)}
                </span>
                <span className="text-right text-[#ff3b30] md:text-[#c92a2a] dark:text-[#ff6961] md:dark:text-[#ff8787] whitespace-nowrap">
                  {formatNumber(totalOut)}
                </span>
                <span className="text-right text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7] whitespace-nowrap">
                  {formatNumber(totalBalance)}
                </span>
              </div>
            </div>

            {/* 통장별 잔액 비중 막대 */}
            <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] p-4 space-y-3 shadow-2xs md:shadow-none">
              <div className="text-xs font-semibold text-[#636366] md:text-[#787774] dark:text-[#98989d]">
                통장별 누적 잔액 비교
              </div>
              <div className="space-y-2.5">
                {aggRows.map(({ account, endingBalance }) => {
                  const pct = Math.max(0, Math.round((endingBalance / maxBalance) * 100));
                  return (
                    <div key={account.code} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-medium text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
                          {account.code} · {account.name}
                        </span>
                        <span className="font-semibold tabular-nums text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
                          {formatKrw(endingBalance)}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#f2f2f7] md:bg-[#efefec] dark:bg-[#2c2c2e] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#007aff] md:bg-[#37352f] dark:bg-[#0a84ff] md:dark:bg-[#d1d1ce] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] px-4 py-3 flex items-center gap-2 text-xs text-[#636366] dark:text-[#98989d] shadow-2xs md:shadow-none">
              <Lock className="w-4 h-4 text-[#8e8e93] shrink-0" />
              <span>
                PC [월정산] 화면에서 관리하는 공동통장 입금 전 정산표를 읽기 전용으로 조회합니다.
              </span>
            </div>

            {!matchedPlan ? (
              <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] py-12 px-4 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
                {year}년 {month}월에 등록된 PC 월 정산 데이터가 없습니다.
              </div>
            ) : (
              (() => {
                const totals = calculatePcPlanTotals(matchedPlan);
                return (
                  <div className="space-y-3 md:space-y-4">
                    <div className="space-y-3 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
                    {(
                      [
                        ['상민 월 정산', matchedPlan.sangmin, totals.sangminRemaining],
                        ['은지 월 정산', matchedPlan.eunji, totals.eunjiRemaining],
                      ] as const
                    ).map(([title, items, remaining]) => {
                      const hasGroups = items.some((it) => Boolean(it.mobileGroupName));
                      const groups = hasGroups ? groupMobilePlanItems(items) : [];
                      return (
                        <div
                          key={title}
                          className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs text-xs"
                        >
                          <div className="px-4 py-2.5 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex justify-between items-center font-semibold">
                            <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">{title}</span>
                            <span className="text-[#8e8e93] dark:text-[#98989d] font-normal">
                              PC 관리 · 읽기 전용
                            </span>
                          </div>
                          {hasGroups ? (
                            <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                              {groups.map((grp) => (
                                <div key={grp.groupCode}>
                                  <div className="px-4 py-1.5 bg-[#f2f2f7]/70 dark:bg-[#252528] flex justify-between items-center text-[11px] font-semibold text-[#636366] dark:text-[#aeaeb2]">
                                    <span>{grp.groupName}</span>
                                    <span
                                      className={`tabular-nums ${
                                        grp.subtotal >= 0
                                          ? 'text-[#007aff] dark:text-[#409cff]'
                                          : 'text-[#636366] dark:text-[#aeaeb2]'
                                      }`}
                                    >
                                      {formatNumber(grp.subtotal)}
                                    </span>
                                  </div>
                                  <div className="divide-y divide-[#f2f2f7] dark:divide-[#2c2c2e]/60">
                                    {grp.items.map((item, idx) => (
                                      <div
                                        key={`${grp.groupCode}-${item.itemCode ?? item.label}-${idx}`}
                                        className="px-4 py-2 flex justify-between items-center"
                                      >
                                        <span className="text-[#1c1c1e] dark:text-[#f2f2f7] pl-1">
                                          {item.label}
                                        </span>
                                        <span
                                          className={`tabular-nums font-medium ${
                                            item.amount >= 0
                                              ? 'text-[#007aff] dark:text-[#409cff]'
                                              : 'text-[#3a3a3c] dark:text-[#d1d1d6]'
                                          }`}
                                        >
                                          {formatNumber(item.amount)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                              {items.map((item) => (
                                <div
                                  key={item.label}
                                  className="px-4 py-2.5 flex justify-between items-center"
                                >
                                  <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">
                                    {item.label}
                                  </span>
                                  <span
                                    className={`tabular-nums font-medium ${
                                      item.amount >= 0
                                        ? 'text-[#007aff] dark:text-[#409cff]'
                                        : 'text-[#3a3a3c] dark:text-[#d1d1d6]'
                                    }`}
                                  >
                                    {formatNumber(item.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="px-4 py-3 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-t border-[#e5e5ea] dark:border-[#2c2c2e] flex justify-between items-center font-bold">
                            <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">
                              공동통장 보낼 돈
                            </span>
                            <span className="tabular-nums text-[#007aff] dark:text-[#409cff]">
                              {formatKrw(remaining)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    </div>

                    <div className="rounded-2xl md:rounded-lg bg-white md:bg-[#f7f7f5] dark:bg-[#1c1c1e] md:dark:bg-[#202020] border-2 md:border border-[#007aff] md:border-[#e3e3e0] dark:border-[#0a84ff] md:dark:border-[#333333] px-4 py-3.5 flex justify-between items-center text-sm font-bold shadow-2xs md:shadow-none">
                      <span className="text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
                        부부 합계 공동 입금 예정
                      </span>
                      <span className="tabular-nums text-[#007aff] md:text-[#37352f] dark:text-[#409cff] md:dark:text-white">
                        {formatKrw(totals.combinedRemaining)}
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </>
        )}
      </div>
    </div>
  );
}
