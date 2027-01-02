import { Fragment, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { AnnualMonthlyPlanView } from '../components/AnnualMonthlyPlanView';
import {
  AssetScopeToggle,
  CashFlowDashboard,
  getGroupColorClass,
} from '../components/CashFlowCharts';
import { MobileMonthlyPlanEditor } from '../components/MobileMonthlyPlanEditor';
import { PcHeaderKpi, PcWorkspaceHeader } from '../components/PcWorkspaceHeader';
import {
  calculateAnnualAccountMatrix,
  calculatePcPlanTotals,
  calculateScopedAnnualCashFlow,
  calculateStatsAggregation,
  filterAccountsByScope,
  getAssetGroupNames,
  type AssetScope,
} from '../domain/calculations';
import { groupMobilePlanItems, isPlanItemActiveForYm } from '../domain/planUtils';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type {
  CodeMasterItem,
  JournalEntry,
  OpeningBalanceItem,
  PcMonthlyPlanItem,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import {
  resolveCodeName,
  type CodeDetailItem,
  type PlanItemMaster,
} from '../types/master';
import { formatKrw, formatNumber } from '../utils/format';

interface StatsPageProps {
  year: number;
  month: number;
  codeMaster: readonly CodeMasterItem[];
  entries: readonly JournalEntry[];
  openingBalances: readonly OpeningBalanceItem[];
  pcPlans: readonly PcMonthlySettlementPlan[];
  planItemMasters?: readonly PlanItemMaster[];
  codeDetails?: readonly CodeDetailItem[];
  supabaseRepository?: SupabaseRepository | null;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onPrevYear?: () => void;
  onNextYear?: () => void;
  onGoCurrentMonth?: () => void;
  onGoCurrentYear?: () => void;
  onSelectMonth?: (nextMonth: number) => void;
  onRefreshLedger?: () => Promise<void>;
  onMobileOverlayChange?: (closeFn: (() => void) | null) => void;
  onNotify?: (msg: string, kind?: 'ok' | 'err') => void;
}

type StatsTab = 'flow' | 'agg' | 'annual' | 'plan';
type AnnualViewMode = 'balance' | 'in' | 'out' | 'detail';
type PlanSubMode = 'view' | 'annual' | 'edit';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * ③ 통계
 * - PC · 모바일 공통: 현금흐름 | 집계표 | 연간 표 (1~12월) | 월 정산
 * - 모바일 월 정산: 조회 | 입력(상민/은지 + 계산기 키패드 + 세부 계산기)
 * - 자산그룹 동적 필터: 전체 + 코드마스터/DB의 자산그룹명
 */
export function StatsPage({
  year,
  month,
  codeMaster,
  entries,
  openingBalances,
  pcPlans,
  planItemMasters = [],
  codeDetails = [],
  supabaseRepository = null,
  onPrevMonth,
  onNextMonth,
  onPrevYear,
  onNextYear,
  onGoCurrentMonth,
  onGoCurrentYear,
  onSelectMonth,
  onRefreshLedger,
  onMobileOverlayChange,
  onNotify,
}: StatsPageProps) {
  const [tab, setTab] = useState<StatsTab>('flow');
  const [scope, setScope] = useState<AssetScope>('ALL');
  const [annualMode, setAnnualMode] = useState<AnnualViewMode>('balance');
  const [planSubMode, setPlanSubMode] = useState<PlanSubMode>('view');

  const allAggRaw = useMemo(
    () => calculateStatsAggregation(entries, codeMaster, year, month, openingBalances),
    [entries, codeMaster, year, month, openingBalances],
  );
  const allActiveAggRows = useMemo(
    () =>
      allAggRaw.filter(
        (r) =>
          r.account.active !== false ||
          r.inSum !== 0 ||
          r.outSum !== 0 ||
          r.endingBalance !== 0,
      ),
    [allAggRaw],
  );

  const groupNames = useMemo(
    () => getAssetGroupNames(allActiveAggRows.map((r) => r.account)),
    [allActiveAggRows],
  );

  const effectiveScope: AssetScope =
    scope !== 'ALL' && !groupNames.includes(scope) ? 'ALL' : scope;

  const scopedCodeMaster = useMemo(
    () => filterAccountsByScope(codeMaster, effectiveScope),
    [codeMaster, effectiveScope],
  );

  const aggRows = useMemo(
    () =>
      allActiveAggRows.filter((r) =>
        scopedCodeMaster.some((a) => a.code === r.account.code),
      ),
    [allActiveAggRows, scopedCodeMaster],
  );

  const totalIn = aggRows.reduce((s, r) => s + r.inSum, 0);
  const totalOut = aggRows.reduce((s, r) => s + r.outSum, 0);
  const totalBalance = aggRows.reduce((s, r) => s + r.endingBalance, 0);
  const maxBalance = Math.max(...aggRows.map((r) => Math.max(0, r.endingBalance)), 1);

  const annualMatrix = useMemo(
    () => calculateAnnualAccountMatrix(entries, scopedCodeMaster, year, openingBalances),
    [entries, scopedCodeMaster, year, openingBalances],
  );

  const annualCashFlow = useMemo(
    () => calculateScopedAnnualCashFlow(entries, codeMaster, year, effectiveScope, openingBalances),
    [entries, codeMaster, year, effectiveScope, openingBalances],
  );

  // 월정산 읽기 전용 데이터: 저장된 값이 없어도 항목 템플릿(금액 빈칸)을 항상 표시
  const planView = useMemo(() => {
    const matched = pcPlans.find((p) => p.year === year && p.month === month);
    const buildTemplateForOwner = (owner: '상민' | '은지'): PcMonthlyPlanItem[] => {
      const fromMaster = planItemMasters
        .filter((m) => m.ownerName === owner && m.mobileVisible && isPlanItemActiveForYm(m, year, month))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.itemCode.localeCompare(b.itemCode));

      if (fromMaster.length > 0) {
        return fromMaster.map((m) => {
          const grpDetail = codeDetails.find(
            (d) => d.groupCode === 'MOBILE_GROUP' && d.code === m.mobileGroupCode,
          );
          return {
            label: m.itemName,
            amount: 0,
            itemCode: m.itemCode,
            mobileGroupCode: m.mobileGroupCode,
            mobileGroupName:
              resolveCodeName(codeDetails, 'MOBILE_GROUP', m.mobileGroupCode) || m.mobileGroupCode,
            mobileGroupSortOrder: grpDetail?.sortOrder ?? 99,
            calcTypeCode: m.calcTypeCode,
          };
        });
      }

      // 더미 모드 등 마스터가 비어 있으면 가장 최근 저장된 정산의 항목 구조를 참고
      const latestPlan = [...pcPlans]
        .sort((a, b) => b.year - a.year || b.month - a.month)
        .find((p) => (owner === '상민' ? p.sangmin.length > 0 : p.eunji.length > 0));
      if (!latestPlan) return [];
      const src = owner === '상민' ? latestPlan.sangmin : latestPlan.eunji;
      return src.map((item) => ({ ...item, amount: 0 }));
    };

    const sangminSaved = Boolean(matched && matched.sangmin.length > 0);
    const eunjiSaved = Boolean(matched && matched.eunji.length > 0);
    const sangminItems = sangminSaved ? matched!.sangmin : buildTemplateForOwner('상민');
    const eunjiItems = eunjiSaved ? matched!.eunji : buildTemplateForOwner('은지');
    const totals = matched
      ? calculatePcPlanTotals(matched)
      : { sangminRemaining: 0, eunjiRemaining: 0, combinedRemaining: 0 };

    return {
      sangmin: { items: sangminItems, hasSaved: sangminSaved, remaining: totals.sangminRemaining },
      eunji: { items: eunjiItems, hasSaved: eunjiSaved, remaining: totals.eunjiRemaining },
      hasAnySaved: sangminSaved || eunjiSaved,
      combinedRemaining: totals.combinedRemaining,
    };
  }, [pcPlans, planItemMasters, codeDetails, year, month]);

  const handleExportAnnualCsv = () => {
    const lines: string[] = [];
    if (annualMode === 'detail') {
      const header = [
        '월',
        ...annualMatrix.rows.flatMap((r) => [
          `${r.account.code}_${r.account.name}_입금`,
          `${r.account.code}_${r.account.name}_출금`,
          `${r.account.code}_${r.account.name}_말잔액`,
        ]),
        '합계_입금',
        '합계_출금',
        '합계_말잔액',
      ];
      lines.push(header.map(escapeCsvCell).join(','));
      for (let m = 1; m <= 12; m++) {
        const tot = annualMatrix.monthTotals[m - 1];
        const row = [
          `${m}월`,
          ...annualMatrix.rows.flatMap((r) => {
            const c = r.months[m - 1];
            return [c.inSum, c.outSum, c.endingBalance];
          }),
          tot.inSum,
          tot.outSum,
          tot.endingBalance,
        ];
        lines.push(row.map(escapeCsvCell).join(','));
      }
      lines.push(
        [
          '연간 합계',
          ...annualMatrix.rows.flatMap((r) => [r.annualInSum, r.annualOutSum, r.yearEndBalance]),
          annualMatrix.grandInSum,
          annualMatrix.grandOutSum,
          annualMatrix.grandYearEndBalance,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    } else {
      const metricLabel =
        annualMode === 'balance' ? '월말잔액' : annualMode === 'in' ? '월별입금' : '월별출금';
      const rightLabel = annualMode === 'balance' ? '연말잔액' : '연간합계';
      lines.push(
        ['통장', ...Array.from({ length: 12 }, (_, i) => `${i + 1}월`), rightLabel]
          .map(escapeCsvCell)
          .join(','),
      );
      for (const r of annualMatrix.rows) {
        const values = r.months.map((c) =>
          annualMode === 'balance' ? c.endingBalance : annualMode === 'in' ? c.inSum : c.outSum,
        );
        const rightVal =
          annualMode === 'balance'
            ? r.yearEndBalance
            : annualMode === 'in'
              ? r.annualInSum
              : r.annualOutSum;
        lines.push(
          [`${r.account.code} ${r.account.name}`, ...values, rightVal]
            .map(escapeCsvCell)
            .join(','),
        );
      }
      const totalValues = annualMatrix.monthTotals.map((c) =>
        annualMode === 'balance' ? c.endingBalance : annualMode === 'in' ? c.inSum : c.outSum,
      );
      const grandRight =
        annualMode === 'balance'
          ? annualMatrix.grandYearEndBalance
          : annualMode === 'in'
            ? annualMatrix.grandInSum
            : annualMatrix.grandOutSum;
      lines.push([`합계 (${metricLabel})`, ...totalValues, grandRight].map(escapeCsvCell).join(','));
    }

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `연간집계_${year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify?.(`${year}년 연간 집계표를 엑셀(CSV)로 내려받았습니다.`);
  };

  const handleJumpToMonth = (targetMonth: number) => {
    onSelectMonth?.(targetMonth);
    setTab('agg');
  };

  const isAnnual = tab === 'annual' || (tab === 'plan' && planSubMode === 'annual');
  const activeFlowMonth = annualCashFlow.months[month - 1];

  return (
    <div className="flex flex-col bg-transparent md:bg-white md:dark:bg-[#191919] md:min-h-full">
      {/* PC 상단 노션 헤더 (전 화면 동일 높이 96px) */}
      <PcWorkspaceHeader
        title="통계"
        className="hidden md:flex"
        left={
          <div className="flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5">
            <button
              type="button"
              aria-label={isAnnual ? '이전 연도' : '이전 달'}
              onClick={isAnnual ? (onPrevYear ?? onPrevMonth) : onPrevMonth}
              className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="w-24 text-center text-xs font-semibold tabular-nums whitespace-nowrap text-[#37352f] dark:text-[#e6e6e4]">
              {isAnnual ? `${year}년` : `${year}년 ${month}월`}
            </span>
            <button
              type="button"
              aria-label={isAnnual ? '다음 연도' : '다음 달'}
              onClick={isAnnual ? (onNextYear ?? onNextMonth) : onNextMonth}
              className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {(isAnnual ? onGoCurrentYear : onGoCurrentMonth) && (
              <button
                type="button"
                onClick={isAnnual ? onGoCurrentYear : onGoCurrentMonth}
                className="ml-0.5 px-2 py-1 rounded text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer whitespace-nowrap"
              >
                {isAnnual ? '올해' : '이번 달'}
              </button>
            )}
          </div>
        }
        right={
          tab === 'flow' ? (
            <>
              <PcHeaderKpi
                label="입금"
                value={formatNumber(activeFlowMonth?.inSum ?? 0)}
                tone="in"
              />
              <PcHeaderKpi
                label="출금"
                value={formatNumber(activeFlowMonth?.outSum ?? 0)}
                tone="out"
              />
              <PcHeaderKpi
                label="순흐름"
                value={
                  (activeFlowMonth?.net ?? 0) > 0
                    ? `+${formatNumber(activeFlowMonth?.net ?? 0)}`
                    : formatNumber(activeFlowMonth?.net ?? 0)
                }
                tone={(activeFlowMonth?.net ?? 0) >= 0 ? 'positive' : 'negative'}
              />
              <PcHeaderKpi label="잔액" value={formatKrw(totalBalance)} />
            </>
          ) : tab === 'annual' ? (
            <>
              <PcHeaderKpi label="연간 입금" value={formatNumber(annualMatrix.grandInSum)} tone="in" />
              <PcHeaderKpi label="연간 출금" value={formatNumber(annualMatrix.grandOutSum)} tone="out" />
              <PcHeaderKpi label="연말 잔액" value={formatKrw(annualMatrix.grandYearEndBalance)} />
            </>
          ) : tab === 'agg' ? (
            <>
              <PcHeaderKpi label="입금" value={formatNumber(totalIn)} tone="in" />
              <PcHeaderKpi label="출금" value={formatNumber(totalOut)} tone="out" />
              <PcHeaderKpi label="누적 잔액" value={formatKrw(totalBalance)} />
            </>
          ) : planView.hasAnySaved ? (
            <>
              <PcHeaderKpi label="상민" value={formatNumber(planView.sangmin.remaining)} />
              <PcHeaderKpi label="은지" value={formatNumber(planView.eunji.remaining)} />
              <PcHeaderKpi
                label="공동 입금 예정"
                value={formatKrw(planView.combinedRemaining)}
                tone="in"
              />
            </>
          ) : null
        }
      />

      {/* PC 서브 툴바: 4개 탭 + 자산 범위 필터(통장/투자 분리) */}
      <div className="hidden md:flex px-6 py-2 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] items-center justify-between gap-3 shrink-0">
        <div className="inline-flex bg-[#f1f1ef] dark:bg-[#2a2a2a] p-0.5 rounded-lg text-xs font-medium">
          {(
            [
              ['flow', '현금흐름'],
              ['agg', '집계표'],
              ['annual', '연간 표 (1~12월)'],
              ['plan', '월 정산'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1 rounded-md cursor-pointer transition whitespace-nowrap ${
                tab === key
                  ? 'bg-white dark:bg-[#404040] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                  : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {tab !== 'plan' && (
            <AssetScopeToggle scope={effectiveScope} groupNames={groupNames} onChange={setScope} />
          )}
          {isAnnual && (
            <button
              type="button"
              onClick={handleExportAnnualCsv}
              className="px-3 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#252525] hover:bg-[#efefec] dark:hover:bg-[#303030] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>엑셀(CSV)</span>
            </button>
          )}
        </div>
      </div>

      {/* 모바일 연월/연도 이동 바 */}
      <div className="md:hidden bg-white dark:bg-[#1c1c1e] px-4 py-2.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between">
        <button
          type="button"
          aria-label={isAnnual ? '이전 연도' : '이전 달'}
          onClick={isAnnual ? (onPrevYear ?? onPrevMonth) : onPrevMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-1.5">
          <span className="w-24 text-center text-base font-bold tabular-nums whitespace-nowrap text-[#1c1c1e] dark:text-[#f2f2f7]">
            {isAnnual ? `${year}년` : `${year}년 ${month}월`}
          </span>
          {(isAnnual ? onGoCurrentYear : onGoCurrentMonth) && (
            <button
              type="button"
              onClick={isAnnual ? onGoCurrentYear : onGoCurrentMonth}
              className="px-2 py-0.5 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[11px] font-semibold text-[#007aff] dark:text-[#0a84ff] cursor-pointer whitespace-nowrap"
            >
              {isAnnual ? '올해' : '이번 달'}
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label={isAnnual ? '다음 연도' : '다음 달'}
          onClick={isAnnual ? (onNextYear ?? onNextMonth) : onNextMonth}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* 모바일 4탭 + 자산그룹 필터 */}
      <div className="md:hidden bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] space-y-2">
        <div className="grid grid-cols-4 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-[11px] font-semibold">
          {(
            [
              ['flow', '현금흐름'],
              ['agg', '집계표'],
              ['annual', '연간 표'],
              ['plan', '월 정산'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                tab === key
                  ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'plan' && (
          <AssetScopeToggle
            scope={effectiveScope}
            groupNames={groupNames}
            onChange={setScope}
            compact
          />
        )}
      </div>

      <div
        className={`p-4 md:px-6 md:py-5 w-full md:mx-auto space-y-4 ${
          isAnnual ? 'md:max-w-[1440px]' : 'md:max-w-6xl'
        }`}
      >
        {tab === 'flow' ? (
          <CashFlowDashboard
            year={year}
            month={month}
            scope={effectiveScope}
            groupNames={groupNames}
            onChangeScope={setScope}
            aggRows={aggRows}
            allAggRows={allActiveAggRows}
            annualCashFlow={annualCashFlow}
            onSelectMonth={(nextMonth) => onSelectMonth?.(nextMonth)}
          />
        ) : tab === 'annual' ? (
          <div className="space-y-3">
            {/* 연간 표 보기 모드 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap bg-[#e5e5ea] md:bg-[#f1f1ef] dark:bg-[#2c2c2e] md:dark:bg-[#2a2a2a] p-0.5 rounded-xl md:rounded-lg text-[11px] md:text-xs font-medium">
                {(
                  [
                    ['balance', '월말 잔액'],
                    ['in', '월별 입금'],
                    ['out', '월별 출금'],
                    ['detail', '입·출·잔액'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAnnualMode(key)}
                    className={`px-2.5 md:px-3 py-1.5 rounded-[9px] md:rounded-md cursor-pointer transition whitespace-nowrap ${
                      annualMode === key
                        ? 'bg-white dark:bg-[#404040] text-[#1c1c1e] md:text-[#37352f] dark:text-white font-semibold shadow-2xs'
                        : 'text-[#636366] md:text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExportAnnualCsv}
                className="md:hidden px-3 py-1.5 rounded-xl border border-[#e5e5ea] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>

            {annualMode !== 'detail' ? (
              <div className="rounded-lg bg-white dark:bg-[#202020] border border-[#e8e8e5] dark:border-[#2f2f2f] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse tabular-nums">
                    <thead className="bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-semibold">
                      <tr>
                        <th className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] py-2.5 px-3 text-left whitespace-nowrap min-w-[128px] border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                          통장
                        </th>
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                          <th key={m} className="py-2.5 px-2.5 text-right whitespace-nowrap min-w-[82px]">
                            <button
                              type="button"
                              onClick={() => handleJumpToMonth(m)}
                              className="hover:text-[#37352f] dark:hover:text-white hover:underline cursor-pointer"
                            >
                              {m}월
                            </button>
                          </th>
                        ))}
                        <th className="sticky right-0 z-10 bg-[#f1f1ef] dark:bg-[#2c2f36] py-2.5 px-3 text-right whitespace-nowrap min-w-[100px] border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white">
                          {annualMode === 'balance' ? '연말 잔액' : '연간 합계'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#efefec] dark:divide-[#2c2c2e]">
                      {annualMatrix.rows.map((row) => {
                        const rightVal =
                          annualMode === 'balance'
                            ? row.yearEndBalance
                            : annualMode === 'in'
                              ? row.annualInSum
                              : row.annualOutSum;
                        return (
                          <tr
                            key={row.account.code}
                            className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626]/70 transition"
                          >
                            <td className="sticky left-0 z-10 bg-white dark:bg-[#202020] py-2.5 px-3 font-semibold text-[#37352f] dark:text-[#f2f2f7] whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                              <span className="font-mono text-[#787774] dark:text-[#9b9a97] mr-1.5">
                                {row.account.code}
                              </span>
                              {row.account.name}
                            </td>
                            {row.months.map((cell) => {
                              const value =
                                annualMode === 'balance'
                                  ? cell.endingBalance
                                  : annualMode === 'in'
                                    ? cell.inSum
                                    : cell.outSum;
                              const isUnrealized = !cell.hasActivity && annualMode === 'balance';
                              const colorClass =
                                isUnrealized || value === 0
                                  ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                  : annualMode === 'in'
                                    ? 'text-[#1c7ed6] dark:text-[#74c0fc] font-medium'
                                    : annualMode === 'out'
                                      ? 'text-[#c92a2a] dark:text-[#ff8787] font-medium'
                                      : 'text-[#37352f] dark:text-[#e6e6e4]';
                              return (
                                <td
                                  key={cell.month}
                                  className="py-2.5 px-2.5 text-right whitespace-nowrap"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleJumpToMonth(cell.month)}
                                    className={`cursor-pointer hover:underline ${colorClass}`}
                                  >
                                    {annualMode === 'balance'
                                      ? formatNumber(value)
                                      : value === 0
                                        ? '0'
                                        : formatNumber(value)}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="sticky right-0 z-10 bg-[#fbfbfa] dark:bg-[#262930] py-2.5 px-3 text-right font-bold whitespace-nowrap border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white">
                              {formatNumber(rightVal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-[#f7f7f5] dark:bg-[#262626] border-t border-[#e8e8e5] dark:border-[#2f2f2f] font-bold">
                      <tr>
                        <td className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] py-3 px-3 whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                          합계
                        </td>
                        {annualMatrix.monthTotals.map((tot) => {
                          const val =
                            annualMode === 'balance'
                              ? tot.endingBalance
                              : annualMode === 'in'
                                ? tot.inSum
                                : tot.outSum;
                          const muted = val === 0 || (!tot.hasActivity && annualMode === 'balance');
                          return (
                            <td
                              key={tot.month}
                              className={`py-3 px-2.5 text-right whitespace-nowrap ${
                                muted
                                  ? 'text-[#b4b4b0] dark:text-[#5d6068] font-medium'
                                  : annualMode === 'in'
                                    ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                                    : annualMode === 'out'
                                      ? 'text-[#c92a2a] dark:text-[#ff8787]'
                                      : 'text-[#37352f] dark:text-white'
                              }`}
                            >
                              {formatNumber(val)}
                            </td>
                          );
                        })}
                        <td className="sticky right-0 z-10 bg-[#f1f1ef] dark:bg-[#2c2f36] py-3 px-3 text-right whitespace-nowrap border-l border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-white">
                          {formatNumber(
                            annualMode === 'balance'
                              ? annualMatrix.grandYearEndBalance
                              : annualMode === 'in'
                                ? annualMatrix.grandInSum
                                : annualMatrix.grandOutSum,
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-white dark:bg-[#202020] border border-[#e8e8e5] dark:border-[#2f2f2f] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse tabular-nums">
                    <thead className="bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-semibold">
                      <tr>
                        <th
                          rowSpan={2}
                          className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] py-2 px-3 text-left whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]"
                        >
                          월
                        </th>
                        {annualMatrix.rows.map((r) => (
                          <th
                            key={r.account.code}
                            colSpan={3}
                            className="py-1.5 px-2 text-center whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f] text-[#37352f] dark:text-[#e6e6e4]"
                          >
                            {r.account.code} · {r.account.name}
                          </th>
                        ))}
                        <th
                          colSpan={3}
                          className="py-1.5 px-2 text-center whitespace-nowrap text-[#37352f] dark:text-white"
                        >
                          전체 합계
                        </th>
                      </tr>
                      <tr className="border-t border-[#e8e8e5] dark:border-[#2f2f2f] text-[10px]">
                        {annualMatrix.rows.map((r) => (
                          <Fragment key={`${r.account.code}-hdr`}>
                            <th className="py-1.5 px-2 text-right font-medium text-[#1c7ed6] dark:text-[#74c0fc]">
                              입금
                            </th>
                            <th className="py-1.5 px-2 text-right font-medium text-[#c92a2a] dark:text-[#ff8787]">
                              출금
                            </th>
                            <th className="py-1.5 px-2 text-right font-semibold border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                              잔액
                            </th>
                          </Fragment>
                        ))}
                        <th className="py-1.5 px-2 text-right font-medium text-[#1c7ed6] dark:text-[#74c0fc]">
                          입금
                        </th>
                        <th className="py-1.5 px-2 text-right font-medium text-[#c92a2a] dark:text-[#ff8787]">
                          출금
                        </th>
                        <th className="py-1.5 px-2 text-right font-semibold">잔액</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#efefec] dark:divide-[#2c2c2e]">
                      {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
                        const tot = annualMatrix.monthTotals[m - 1];
                        const mutedBal = !tot.hasActivity;
                        return (
                          <tr
                            key={m}
                            onClick={() => handleJumpToMonth(m)}
                            className="hover:bg-[#f7f7f5] dark:hover:bg-[#262626]/70 cursor-pointer transition"
                          >
                            <td className="sticky left-0 z-10 bg-white dark:bg-[#202020] py-2 px-3 font-semibold whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                              {m}월
                            </td>
                            {annualMatrix.rows.map((r) => {
                              const c = r.months[m - 1];
                              return (
                                <Fragment key={`${r.account.code}-${m}`}>
                                  <td
                                    className={`py-2 px-2 text-right whitespace-nowrap ${
                                      c.inSum === 0
                                        ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                        : 'text-[#1c7ed6] dark:text-[#74c0fc]'
                                    }`}
                                  >
                                    {formatNumber(c.inSum)}
                                  </td>
                                  <td
                                    className={`py-2 px-2 text-right whitespace-nowrap ${
                                      c.outSum === 0
                                        ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                        : 'text-[#c92a2a] dark:text-[#ff8787]'
                                    }`}
                                  >
                                    {formatNumber(c.outSum)}
                                  </td>
                                  <td
                                    className={`py-2 px-2 text-right whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f] ${
                                      !c.hasActivity || c.endingBalance === 0
                                        ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                        : 'font-semibold'
                                    }`}
                                  >
                                    {formatNumber(c.endingBalance)}
                                  </td>
                                </Fragment>
                              );
                            })}
                            <td
                              className={`py-2 px-2 text-right whitespace-nowrap ${
                                tot.inSum === 0
                                  ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                  : 'font-semibold text-[#1c7ed6] dark:text-[#74c0fc]'
                              }`}
                            >
                              {formatNumber(tot.inSum)}
                            </td>
                            <td
                              className={`py-2 px-2 text-right whitespace-nowrap ${
                                tot.outSum === 0
                                  ? 'text-[#b4b4b0] dark:text-[#5d6068]'
                                  : 'font-semibold text-[#c92a2a] dark:text-[#ff8787]'
                              }`}
                            >
                              {formatNumber(tot.outSum)}
                            </td>
                            <td
                              className={`py-2 px-2 text-right whitespace-nowrap ${
                                mutedBal ? 'text-[#b4b4b0] dark:text-[#5d6068]' : 'font-bold'
                              }`}
                            >
                              {formatNumber(tot.endingBalance)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-[#f7f7f5] dark:bg-[#262626] border-t border-[#e8e8e5] dark:border-[#2f2f2f] font-bold">
                      <tr>
                        <td className="sticky left-0 z-10 bg-[#f7f7f5] dark:bg-[#262626] py-2.5 px-3 whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                          합계
                        </td>
                        {annualMatrix.rows.map((r) => (
                          <Fragment key={`${r.account.code}-sum`}>
                            <td className="py-2.5 px-2 text-right whitespace-nowrap text-[#1c7ed6] dark:text-[#74c0fc]">
                              {formatNumber(r.annualInSum)}
                            </td>
                            <td className="py-2.5 px-2 text-right whitespace-nowrap text-[#c92a2a] dark:text-[#ff8787]">
                              {formatNumber(r.annualOutSum)}
                            </td>
                            <td className="py-2.5 px-2 text-right whitespace-nowrap border-r border-[#e8e8e5] dark:border-[#2f2f2f]">
                              {formatNumber(r.yearEndBalance)}
                            </td>
                          </Fragment>
                        ))}
                        <td className="py-2.5 px-2 text-right whitespace-nowrap text-[#1c7ed6] dark:text-[#74c0fc]">
                          {formatNumber(annualMatrix.grandInSum)}
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap text-[#c92a2a] dark:text-[#ff8787]">
                          {formatNumber(annualMatrix.grandOutSum)}
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          {formatNumber(annualMatrix.grandYearEndBalance)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : tab === 'agg' ? (
          <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[1.35fr_1fr] lg:items-start lg:gap-5">
            {/* 집계 테이블 */}
            <div className="rounded-2xl md:rounded-lg bg-white dark:bg-[#1c1c1e] md:dark:bg-[#202020] border border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] overflow-hidden shadow-2xs md:shadow-none text-[11px] sm:text-xs">
              <div className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-2.5 bg-[#f9f9fb] md:bg-[#f7f7f5] dark:bg-[#2c2c2e]/70 md:dark:bg-[#262626] border-b border-[#e5e5ea] md:border-[#e8e8e5] dark:border-[#2c2c2e] md:dark:border-[#2f2f2f] font-semibold text-[#8e8e93] md:text-[#787774] dark:text-[#98989d]">
                <span>통장</span>
                <span className="text-right">입금</span>
                <span className="text-right">출금</span>
                <span className="text-right">누적 잔액</span>
              </div>
              <div className="divide-y divide-[#e5e5ea] md:divide-[#efefec] dark:divide-[#2c2c2e]">
                {effectiveScope === 'ALL' && groupNames.length > 1
                  ? groupNames.map((grpName) => {
                      const items = aggRows.filter(
                        (r) => ((r.account.group ?? '').trim() || '기타') === grpName,
                      );
                      if (items.length === 0) return null;
                      const gIn = items.reduce((s, r) => s + r.inSum, 0);
                      const gOut = items.reduce((s, r) => s + r.outSum, 0);
                      const gBal = items.reduce((s, r) => s + r.endingBalance, 0);
                      const dotColor = getGroupColorClass(grpName, groupNames);
                      return (
                        <Fragment key={grpName}>
                          <div className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-1.5 bg-[#f2f2f7]/75 md:bg-[#f7f7f5]/80 dark:bg-[#252528] text-[11px] font-semibold text-[#636366] md:text-[#787774] dark:text-[#aeaeb2] tabular-nums">
                            <span className="flex items-center gap-1.5 truncate">
                              <span className={`w-2 h-2 rounded-xs shrink-0 ${dotColor}`} />
                              <span className="truncate">{grpName}</span>
                            </span>
                            <span className="text-right text-[#007aff]/80 md:text-[#1c7ed6]/80 dark:text-[#74c0fc]/80 whitespace-nowrap">
                              {formatNumber(gIn)}
                            </span>
                            <span className="text-right text-[#ff3b30]/80 md:text-[#c92a2a]/80 dark:text-[#ff8787]/80 whitespace-nowrap">
                              {formatNumber(gOut)}
                            </span>
                            <span className="text-right whitespace-nowrap">
                              {formatNumber(gBal)}
                            </span>
                          </div>
                          {items.map(({ account, inSum, outSum, endingBalance }) => (
                            <div
                              key={account.code}
                              className="grid grid-cols-[minmax(74px,1.05fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.2fr)] gap-x-1.5 px-3 md:px-4 py-3 items-center tabular-nums"
                            >
                              <span className="font-semibold text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7] truncate pl-1">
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
                        </Fragment>
                      );
                    })
                  : aggRows.map(({ account, inSum, outSum, endingBalance }) => (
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
                  const barColor = getGroupColorClass(
                    (account.group ?? '').trim() || '기타',
                    groupNames,
                  );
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
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 md:space-y-4">
            {/* PC 전용: 월별 | 연간 (1~12월) 전환 */}
            <div className="hidden md:flex items-center justify-between gap-2">
              <div className="inline-flex items-center bg-[#efefec] dark:bg-[#2a2a2a] p-0.5 rounded-md text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setPlanSubMode('view')}
                  className={`px-3 py-1 rounded cursor-pointer transition whitespace-nowrap ${
                    planSubMode !== 'annual'
                      ? 'bg-white dark:bg-[#3f444e] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                      : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                  }`}
                >
                  월별 보기
                </button>
                <button
                  type="button"
                  onClick={() => setPlanSubMode('annual')}
                  className={`px-3 py-1 rounded cursor-pointer transition whitespace-nowrap ${
                    planSubMode === 'annual'
                      ? 'bg-white dark:bg-[#3f444e] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                      : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                  }`}
                >
                  연간 보기 (1~12월)
                </button>
              </div>
              {planSubMode === 'annual' && (
                <span className="text-[11px] text-[#787774] dark:text-[#9b9a97]">
                  월 헤더를 클릭하면 해당 월 상세로 이동합니다
                </span>
              )}
            </div>

            {/* 모바일 전용: 월별 조회 | 연간 추이 | 입력 전환 */}
            <div className="md:hidden grid grid-cols-3 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPlanSubMode('view')}
                className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                  planSubMode === 'view'
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                월별 조회
              </button>
              <button
                type="button"
                onClick={() => setPlanSubMode('annual')}
                className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                  planSubMode === 'annual'
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                연간 추이
              </button>
              <button
                type="button"
                onClick={() => setPlanSubMode('edit')}
                className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                  planSubMode === 'edit'
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                입력
              </button>
            </div>

            {planSubMode === 'annual' && (
              <AnnualMonthlyPlanView
                year={year}
                pcPlans={pcPlans}
                planItemMasters={planItemMasters}
                onSelectMonth={(m) => {
                  onSelectMonth?.(m);
                  setPlanSubMode('view');
                }}
              />
            )}

            {planSubMode === 'edit' && (
              <div className="md:hidden">
                <MobileMonthlyPlanEditor
                  repository={supabaseRepository}
                  year={year}
                  month={month}
                  onRefreshLedger={onRefreshLedger ?? (async () => {})}
                  onNotify={onNotify ?? (() => {})}
                  onMobileOverlayChange={onMobileOverlayChange}
                />
              </div>
            )}

            <div
              className={`space-y-3 md:space-y-4 ${
                planSubMode === 'annual'
                  ? 'hidden'
                  : planSubMode === 'edit'
                    ? 'hidden md:block'
                    : ''
              }`}
            >
              <div className="space-y-3 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
                {(
                  [
                    ['상민 월 정산', planView.sangmin],
                    ['은지 월 정산', planView.eunji],
                  ] as const
                ).map(([title, ownerData]) => {
                  const { items, hasSaved, remaining } = ownerData;
                  const hasGroups = items.some((it) => Boolean(it.mobileGroupName));
                  const groups = hasGroups ? groupMobilePlanItems(items) : [];
                  return (
                    <div
                      key={title}
                      className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs text-xs flex flex-col"
                    >
                      <div className="px-4 py-2.5 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex justify-between items-center font-semibold">
                        <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">{title}</span>
                      </div>
                      {items.length === 0 ? (
                        <div className="flex-1 min-h-[120px]" />
                      ) : hasGroups ? (
                        <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] flex-1">
                          {groups.map((grp) => (
                            <div key={grp.groupCode}>
                              <div className="px-4 py-1.5 bg-[#f2f2f7]/70 dark:bg-[#252528] flex justify-between items-center text-[11px] font-semibold text-[#636366] dark:text-[#aeaeb2]">
                                <span>{grp.groupName}</span>
                                <span
                                  className={`tabular-nums min-w-[3rem] text-right ${
                                    grp.subtotal >= 0
                                      ? 'text-[#007aff] dark:text-[#409cff]'
                                      : 'text-[#636366] dark:text-[#aeaeb2]'
                                  }`}
                                >
                                  {hasSaved ? formatNumber(grp.subtotal) : ''}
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
                                      className={`tabular-nums font-medium min-w-[3rem] text-right ${
                                        item.amount >= 0
                                          ? 'text-[#007aff] dark:text-[#409cff]'
                                          : 'text-[#3a3a3c] dark:text-[#d1d1d6]'
                                      }`}
                                    >
                                      {hasSaved ? formatNumber(item.amount) : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] flex-1">
                          {items.map((item) => (
                            <div
                              key={item.label}
                              className="px-4 py-2.5 flex justify-between items-center"
                            >
                              <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">
                                {item.label}
                              </span>
                              <span
                                className={`tabular-nums font-medium min-w-[3rem] text-right ${
                                  item.amount >= 0
                                    ? 'text-[#007aff] dark:text-[#409cff]'
                                    : 'text-[#3a3a3c] dark:text-[#d1d1d6]'
                                }`}
                              >
                                {hasSaved ? formatNumber(item.amount) : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="px-4 py-3 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-t border-[#e5e5ea] dark:border-[#2c2c2e] flex justify-between items-center font-bold min-h-[42px]">
                        <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">
                          공동통장 보낼 돈
                        </span>
                        <span className="tabular-nums text-[#007aff] dark:text-[#409cff] min-w-[4rem] text-right">
                          {hasSaved ? formatKrw(remaining) : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl md:rounded-lg bg-white md:bg-[#f7f7f5] dark:bg-[#1c1c1e] md:dark:bg-[#202020] border-2 md:border border-[#007aff] md:border-[#e3e3e0] dark:border-[#0a84ff] md:dark:border-[#333333] px-4 py-3.5 flex justify-between items-center text-sm font-bold shadow-2xs md:shadow-none min-h-[50px]">
                <span className="text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
                  부부 합계 공동 입금 예정
                </span>
                <span className="tabular-nums text-[#007aff] md:text-[#37352f] dark:text-[#409cff] md:dark:text-white min-w-[4rem] text-right">
                  {planView.hasAnySaved ? formatKrw(planView.combinedRemaining) : ''}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
