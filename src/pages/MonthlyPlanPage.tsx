import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, ChevronLeft, ChevronRight, Copy, RefreshCw, Save } from 'lucide-react';
import { AnnualMonthlyPlanView } from '../components/AnnualMonthlyPlanView';
import { MobileMonthlyPlanEditor } from '../components/MobileMonthlyPlanEditor';
import { PcHeaderKpi, PcWorkspaceHeader } from '../components/PcWorkspaceHeader';
import { PlanCalcModal } from '../components/PlanCalcModal';
import { calculateAnnualPlanMatrix } from '../domain/annualPlan';
import { getOwnerOrder, type PlanOwner } from '../domain/ownerOrder';
import { buildDraftRowsForMonth, type DetailLite, type DraftPlanRow } from '../domain/planDraft';
import {
  buildMonthlyPlanViewData,
  calculateOwnerSettlement,
  getPreviousYearMonth,
  groupMobilePlanItems,
} from '../domain/planUtils';
import { useIsDesktop } from '../hooks/useIsDesktop';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type { PcMonthlySettlementPlan } from '../types/ledger';
import {
  getActiveCodes,
  resolveCodeName,
  type CodeDetailItem,
  type FixedExpenseItem,
  type PlanItemMaster,
} from '../types/master';
import { formatKrw, formatNumber } from '../utils/format';

interface MonthlyPlanPageProps {
  repository: SupabaseRepository | null;
  year: number;
  month: number;
  primaryOwner?: PlanOwner;
  pcPlans?: readonly PcMonthlySettlementPlan[];
  planItemMasters?: readonly PlanItemMaster[];
  codeDetails?: readonly CodeDetailItem[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onPrevYear?: () => void;
  onNextYear?: () => void;
  onGoCurrentMonth?: () => void;
  onGoCurrentYear?: () => void;
  onSelectMonth?: (nextMonth: number) => void;
  onRefreshLedger: () => Promise<void>;
  onMobileOverlayChange?: (closeFn: (() => void) | null) => void;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

type PlanPageMode = 'monthly' | 'annual';
type MobilePlanMode = 'view' | 'edit';

function parseDigits(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

/**
 * 월정산 · 계산기 화면 (PC 노션 / 모바일 iOS 반응형)
 * - 월별 입력: TB_PLAN_ITEM_MST 유효기간 기준으로 상민/은지 정산 항목 자동 구성 및 저장
 * - 연간 보기: 1~12월 공동 입금 추이 및 항목별 전월 대비 변경 내역
 */
export function MonthlyPlanPage({
  repository,
  year,
  month,
  primaryOwner = '상민',
  pcPlans = [],
  planItemMasters = [],
  codeDetails: codeDetailsProp = [],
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
}: MonthlyPlanPageProps) {
  const isDesktop = useIsDesktop();
  const [viewMode, setViewMode] = useState<PlanPageMode>('monthly');
  const [mobileMode, setMobileMode] = useState<MobilePlanMode>('view');
  const [codeDetails, setCodeDetails] = useState<CodeDetailItem[]>([]);
  const [fixedMasters, setFixedMasters] = useState<FixedExpenseItem[]>([]);
  const [draftRows, setDraftRows] = useState<DraftPlanRow[]>([]);
  const [calcDetailsMap, setCalcDetailsMap] = useState<Record<string, DetailLite[]>>({});
  const [touchedCalcCodes, setTouchedCalcCodes] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copyingPrev, setCopyingPrev] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [modalRowKey, setModalRowKey] = useState<string | null>(null);
  const amountInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const ownerOrder = useMemo(() => getOwnerOrder(primaryOwner), [primaryOwner]);
  const effectiveCodeDetails = codeDetails.length > 0 ? codeDetails : codeDetailsProp;

  const monthlyViewData = useMemo(
    () =>
      buildMonthlyPlanViewData({
        pcPlans,
        planItemMasters,
        codeDetails: effectiveCodeDetails,
        year,
        month,
      }),
    [pcPlans, planItemMasters, effectiveCodeDetails, year, month],
  );

  const annualMatrix = useMemo(
    () => calculateAnnualPlanMatrix(pcPlans, year, planItemMasters),
    [pcPlans, year, planItemMasters],
  );

  const loadMonthData = useCallback(async () => {
    if (!repository) return;
    setLoading(true);
    setLoadError('');
    try {
      const [details, masters, fixed, savedRows, calcDetails] = await Promise.all([
        repository.getCodeDetails(),
        repository.getPlanItemMasters(),
        repository.getFixedExpenseItems(),
        repository.getMonthlyPlanRows(year, month),
        repository.getPlanCalcDetails(year, month),
      ]);
      setCodeDetails(details);
      setFixedMasters(fixed.filter((f) => f.active));
      setDraftRows(buildDraftRowsForMonth(masters, savedRows, year, month));

      const detailMap: Record<string, DetailLite[]> = {};
      for (const d of calcDetails) {
        if (!detailMap[d.planItemCode]) detailMap[d.planItemCode] = [];
        detailMap[d.planItemCode].push({
          subItemName: d.subItemName,
          categoryCode: d.categoryCode,
          amount: d.amount,
          sortOrder: d.sortOrder,
          memo: d.memo,
        });
      }
      setCalcDetailsMap(detailMap);
      setTouchedCalcCodes(new Set());
      setDirty(false);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '월정산 데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [repository, year, month]);

  useEffect(() => {
    void loadMonthData();
  }, [loadMonthData]);

  const fixedCatCodes = useMemo(() => getActiveCodes(codeDetails, 'FIXED_CAT'), [codeDetails]);

  const sangminRows = useMemo(
    () => draftRows.filter((r) => r.ownerName === '상민'),
    [draftRows],
  );
  const eunjiRows = useMemo(
    () => draftRows.filter((r) => r.ownerName === '은지'),
    [draftRows],
  );

  const sangminTotals = useMemo(() => calculateOwnerSettlement(sangminRows), [sangminRows]);
  const eunjiTotals = useMemo(() => calculateOwnerSettlement(eunjiRows), [eunjiRows]);
  const combinedRemaining = sangminTotals.remaining + eunjiTotals.remaining;

  const activeModalRow = useMemo(
    () => (modalRowKey ? draftRows.find((r) => r.rowKey === modalRowKey) ?? null : null),
    [draftRows, modalRowKey],
  );

  const activeModalDefaults = useMemo(() => {
    if (!activeModalRow?.itemCode) return [];
    return fixedMasters
      .filter((f) => f.planItemCode === activeModalRow.itemCode)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [fixedMasters, activeModalRow]);

  // --------------------------------------------------------------------------
  // 모바일 전용: 심플 iOS 월정산 화면 (월별 조회 나란히 | 입력 · 오늘/이번 달 버튼 없음)
  // --------------------------------------------------------------------------
  if (!isDesktop) {
    return (
      <div className="flex flex-col bg-transparent min-h-full">
        {/* 상단 연월 이동 바 (심플 버전 — 버튼 없음, 하단 탭으로 초기화) */}
        <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2.5 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between shrink-0">
          <button
            type="button"
            aria-label="이전 달"
            onClick={onPrevMonth}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="w-28 text-center text-base font-bold tabular-nums whitespace-nowrap text-[#1c1c1e] dark:text-[#f2f2f7]">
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

        {/* 월별 조회 | 입력 세그먼트 */}
        <div className="bg-white dark:bg-[#1c1c1e] px-4 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] shrink-0">
          <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMobileMode('view')}
              className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                mobileMode === 'view'
                  ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              월별 조회
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('edit')}
              className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                mobileMode === 'edit'
                  ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              입력
            </button>
          </div>
        </div>

        <div className="p-3 pb-8">
          {mobileMode === 'view' ? (
            <div className="space-y-3">
              {/* 부부 나란히 2열 카드 (로그인 사용자 왼쪽 우선) */}
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs grid grid-cols-2 divide-x divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                {ownerOrder.map((ownerName) => {
                  const ownerData =
                    ownerName === '상민' ? monthlyViewData.sangmin : monthlyViewData.eunji;
                  const { items, hasSaved, remaining } = ownerData;
                  const hasGroups = items.some((it) => Boolean(it.mobileGroupName));
                  const groups = hasGroups ? groupMobilePlanItems(items) : [];
                  const isMe = ownerName === primaryOwner;

                  return (
                    <div key={ownerName} className="flex flex-col min-w-0">
                      <div className="px-2.5 py-2.5 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                          {ownerName}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-[#e8f2ff] dark:bg-[#1f2c3f] text-[9.5px] font-bold text-[#007aff] dark:text-[#66adff] shrink-0 leading-none">
                            나
                          </span>
                        )}
                      </div>

                      {items.length === 0 ? (
                        <div className="flex-1 min-h-[120px]" />
                      ) : hasGroups ? (
                        <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] flex-1">
                          {groups.map((grp) => (
                            <div key={grp.groupCode}>
                              <div className="px-2.5 py-1.5 bg-[#f2f2f7]/70 dark:bg-[#252528] flex items-center justify-between gap-1 text-[10px] font-semibold text-[#636366] dark:text-[#aeaeb2]">
                                <span className="truncate min-w-0">{grp.groupName}</span>
                                <span
                                  className={`tabular-nums whitespace-nowrap shrink-0 text-right ${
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
                                    className="px-2.5 py-2 flex items-center justify-between gap-1.5 text-[11px]"
                                  >
                                    <span className="text-[#1c1c1e] dark:text-[#f2f2f7] truncate min-w-0">
                                      {item.label}
                                    </span>
                                    <span
                                      className={`tabular-nums font-medium whitespace-nowrap shrink-0 text-right ${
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
                        <div className="divide-y divide-[#f2f2f7] dark:divide-[#2c2c2e]/60 flex-1">
                          {items.map((item, idx) => (
                            <div
                              key={`${item.itemCode ?? item.label}-${idx}`}
                              className="px-2.5 py-2 flex items-center justify-between gap-1.5 text-[11px]"
                            >
                              <span className="text-[#1c1c1e] dark:text-[#f2f2f7] truncate min-w-0">
                                {item.label}
                              </span>
                              <span
                                className={`tabular-nums font-medium whitespace-nowrap shrink-0 text-right ${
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

                      <div className="mt-auto px-2.5 py-2.5 bg-[#f9f9fb] dark:bg-[#2c2c2e]/70 border-t border-[#e5e5ea] dark:border-[#2c2c2e] min-h-[54px] flex flex-col justify-center gap-0.5">
                        <span className="text-[10px] font-semibold text-[#8e8e93] dark:text-[#98989d] whitespace-nowrap">
                          공동통장 보낼 돈
                        </span>
                        <span className="text-xs font-bold tabular-nums text-[#007aff] dark:text-[#409cff] whitespace-nowrap min-h-[1rem]">
                          {hasSaved ? formatKrw(remaining) : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border-2 border-[#007aff] dark:border-[#0a84ff] px-4 py-3 flex justify-between items-center text-sm font-bold shadow-2xs min-h-[50px]">
                <span className="text-[#1c1c1e] dark:text-[#f2f2f7]">
                  부부 합계 공동 입금 예정
                </span>
                <span className="tabular-nums text-[#007aff] dark:text-[#409cff] whitespace-nowrap min-w-[4rem] text-right">
                  {monthlyViewData.hasAnySaved ? formatKrw(monthlyViewData.combinedRemaining) : ''}
                </span>
              </div>
            </div>
          ) : (
            <MobileMonthlyPlanEditor
              repository={repository}
              year={year}
              month={month}
              primaryOwner={primaryOwner}
              onRefreshLedger={onRefreshLedger}
              onNotify={onNotify}
              onMobileOverlayChange={onMobileOverlayChange}
            />
          )}
        </div>
      </div>
    );
  }

  const renderViewModeToggle = () => (
    <div className="inline-flex items-center bg-[#efefec] dark:bg-[#2a2a2a] p-0.5 rounded-md text-xs font-medium shrink-0">
      <button
        type="button"
        onClick={() => setViewMode('monthly')}
        className={`px-3 py-1 rounded cursor-pointer transition whitespace-nowrap ${
          viewMode === 'monthly'
            ? 'bg-white dark:bg-[#3f444e] text-[#37352f] dark:text-white font-semibold shadow-2xs'
            : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
        }`}
      >
        월별 입력
      </button>
      <button
        type="button"
        onClick={() => setViewMode('annual')}
        className={`px-3 py-1 rounded cursor-pointer transition whitespace-nowrap ${
          viewMode === 'annual'
            ? 'bg-white dark:bg-[#3f444e] text-[#37352f] dark:text-white font-semibold shadow-2xs'
            : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
        }`}
      >
        연간 보기 (1~12월)
      </button>
    </div>
  );

  if (!repository && viewMode === 'monthly') {
    return (
      <div className="min-h-full flex flex-col bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4]">
        <PcWorkspaceHeader
          title="월정산"
          left={renderViewModeToggle()}
        />
        <div className="p-6 max-w-6xl w-full mx-auto">
          <div className="rounded-lg border border-[#e3e3e0] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] p-6 text-sm text-[#5a5854] dark:text-[#b8b8b5] leading-relaxed">
            PC <strong>월정산 · 계산기</strong> 입력은{' '}
            <strong>Supabase DB 로그인 연결</strong> 후 사용할 수 있습니다.
            <br />
            왼쪽 메뉴의 <strong>설정</strong>에서 먼저 Supabase DB에 연결해 주세요.
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === 'annual' || !repository) {
    return (
      <div className="min-h-full flex flex-col bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4]">
        <PcWorkspaceHeader
          title="월정산"
          left={
            <div className="flex items-center gap-0.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] px-1 py-0.5">
              <button
                type="button"
                aria-label="이전 연도"
                onClick={onPrevYear ?? onPrevMonth}
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="w-20 text-center text-xs font-semibold tabular-nums whitespace-nowrap">
                {year}년
              </span>
              <button
                type="button"
                aria-label="다음 연도"
                onClick={onNextYear ?? onNextMonth}
                className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {(onGoCurrentYear ?? onGoCurrentMonth) && (
                <button
                  type="button"
                  onClick={onGoCurrentYear ?? onGoCurrentMonth}
                  className="ml-0.5 px-2 py-1 rounded text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer whitespace-nowrap"
                >
                  올해
                </button>
              )}
            </div>
          }
          right={
            <>
              {ownerOrder.map((name) => (
                <PcHeaderKpi
                  key={name}
                  label={`연간 ${name}`}
                  value={formatNumber(
                    name === '상민'
                      ? annualMatrix.annualSangminRemaining
                      : annualMatrix.annualEunjiRemaining,
                  )}
                />
              ))}
              <PcHeaderKpi
                label="연간 공동 입금"
                value={formatKrw(annualMatrix.annualCombinedRemaining)}
                tone="in"
              />
            </>
          }
        />

        <div className="px-6 py-2 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] flex items-center justify-between gap-2 shrink-0">
          {renderViewModeToggle()}
          <span className="text-[11px] text-[#787774] dark:text-[#9b9a97] tabular-nums">
            월 헤더를 클릭하면 해당 월 입력으로 이동합니다
          </span>
        </div>

        <div className="p-4 md:p-6 max-w-6xl w-full mx-auto">
          <AnnualMonthlyPlanView
            year={year}
            pcPlans={pcPlans}
            planItemMasters={planItemMasters}
            primaryOwner={primaryOwner}
            onSelectMonth={(m) => {
              onSelectMonth?.(m);
              setViewMode('monthly');
            }}
          />
        </div>
      </div>
    );
  }

  const handleAmountChange = (rowKey: string, nextAmount: number) => {
    setDraftRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, amount: nextAmount } : r)),
    );
    setDirty(true);
  };

  const handleCopyPrevMonth = async () => {
    setCopyingPrev(true);
    try {
      const prev = getPreviousYearMonth(year, month);
      const [prevRows, prevDetails] = await Promise.all([
        repository.getMonthlyPlanRows(prev.year, prev.month),
        repository.getPlanCalcDetails(prev.year, prev.month),
      ]);

      if (prevRows.length === 0 && prevDetails.length === 0) {
        onNotify(`${prev.year}년 ${prev.month}월에 저장된 월정산 데이터가 없습니다.`, 'err');
        return;
      }

      const prevByCode = new Map<string, number>();
      const prevByName = new Map<string, number>();
      for (const r of prevRows) {
        const amt = Math.max(0, Math.round(Number(r.plan_amt) || 0));
        if (r.item_cd) prevByCode.set(r.item_cd, amt);
        prevByName.set(`${r.owner_nm}::${r.item_nm.trim()}`, amt);
      }

      let matchedCount = 0;
      setDraftRows((current) =>
        current.map((row) => {
          const fromCode = row.itemCode ? prevByCode.get(row.itemCode) : undefined;
          const fromName = prevByName.get(`${row.ownerName}::${row.itemName.trim()}`);
          const resolved = fromCode !== undefined ? fromCode : fromName;
          if (resolved !== undefined) {
            matchedCount += 1;
            return { ...row, amount: resolved };
          }
          return row;
        }),
      );

      if (prevDetails.length > 0) {
        const nextMap: Record<string, DetailLite[]> = { ...calcDetailsMap };
        const nextTouched = new Set(touchedCalcCodes);
        const grouped = new Map<string, DetailLite[]>();
        for (const d of prevDetails) {
          if (!grouped.has(d.planItemCode)) grouped.set(d.planItemCode, []);
          grouped.get(d.planItemCode)!.push({
            subItemName: d.subItemName,
            categoryCode: d.categoryCode,
            amount: d.amount,
            sortOrder: d.sortOrder,
            memo: d.memo,
          });
        }
        const activeCodes = new Set(
          draftRows.map((r) => r.itemCode).filter((c): c is string => Boolean(c)),
        );
        for (const [code, list] of grouped.entries()) {
          if (activeCodes.has(code)) {
            nextMap[code] = list;
            nextTouched.add(code);
          }
        }
        setCalcDetailsMap(nextMap);
        setTouchedCalcCodes(nextTouched);
      }

      setDirty(true);
      onNotify(
        `${prev.year}년 ${prev.month}월 값(${matchedCount}개 항목)을 불러왔습니다. 확인 후 [저장]을 눌러 주세요.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '전월 불러오기 실패', 'err');
    } finally {
      setCopyingPrev(false);
    }
  };

  const handleApplyCalc = (total: number, details: DetailLite[]) => {
    if (!activeModalRow) return;
    setDraftRows((prev) =>
      prev.map((r) => (r.rowKey === activeModalRow.rowKey ? { ...r, amount: total } : r)),
    );
    if (activeModalRow.itemCode) {
      const code = activeModalRow.itemCode;
      setCalcDetailsMap((prev) => ({ ...prev, [code]: details }));
      setTouchedCalcCodes((prev) => {
        const next = new Set(prev);
        next.add(code);
        return next;
      });
    }
    setDirty(true);
    setModalRowKey(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await repository.saveMonthlyPlan(
        year,
        month,
        draftRows.map((r) => ({
          ownerName: r.ownerName,
          itemName: r.itemName,
          itemCode: r.itemCode,
          signCode: r.signCode,
          amount: r.amount,
          sortOrder: r.sortOrder,
        })),
      );

      for (const itemCode of touchedCalcCodes) {
        const details = calcDetailsMap[itemCode] ?? [];
        await repository.savePlanCalcDetails(year, month, itemCode, details);
      }

      setTouchedCalcCodes(new Set());
      setDirty(false);
      await onRefreshLedger();
      await loadMonthData();
      onNotify(`${year}년 ${month}월 월정산을 저장했습니다.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '월정산 저장 중 오류가 발생했습니다.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const renderOwnerCard = (
    ownerTitle: string,
    rows: readonly DraftPlanRow[],
    totals: ReturnType<typeof calculateOwnerSettlement>,
  ) => (
    <section
      key={ownerTitle}
      className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#f7f7f5] dark:bg-[#262626] flex items-center justify-between">
        <h2 className="text-[13px] font-semibold text-[#37352f] dark:text-[#e6e6e4]">
          {ownerTitle}
        </h2>
        <span className="text-[11px] text-[#787774] dark:text-[#9b9a97] tabular-nums">
          {rows.length}개 항목
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-10 text-center text-xs text-[#787774] dark:text-[#9b9a97]">
          {year}년 {month}월에 해당하는 정산 항목이 없습니다.
          <br />
          [기준정보 관리]에서 월정산 항목을 추가해 주세요.
        </div>
      ) : (
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                <th className="py-2 pl-4 pr-2 text-left w-20">구분</th>
                <th className="py-2 px-2 text-left">항목명</th>
                <th className="py-2 px-2 text-center w-14">부호</th>
                <th className="py-2 px-2 text-right w-32">금액 (원)</th>
                <th className="py-2 pl-2 pr-4 text-right w-32">세부</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efefec] dark:divide-[#2b2b2b]">
              {rows.map((row) => {
                const groupLabel = resolveCodeName(
                  codeDetails,
                  'MOBILE_GROUP',
                  row.mobileGroupCode,
                  row.mobileGroupCode,
                );
                const detailCount = row.itemCode
                  ? (calcDetailsMap[row.itemCode]?.length ?? 0)
                  : 0;
                const usesCalculator = Boolean(row.itemCode && row.calcTypeCode !== 'NONE');
                const orderedKeys = (
                  ownerOrder[0] === '은지'
                    ? [...eunjiRows, ...sangminRows]
                    : [...sangminRows, ...eunjiRows]
                ).map((r) => r.rowKey);
                return (
                  <tr key={row.rowKey} className="hover:bg-[#fafaf8] dark:hover:bg-[#252525]">
                    <td className="py-2 pl-4 pr-2">
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[#f1f1ef] dark:bg-[#2d2d2d] text-[#5a5854] dark:text-[#b8b8b5] text-[10px] font-medium whitespace-nowrap">
                        {groupLabel}
                      </span>
                    </td>
                    <td className="py-2 px-2 font-medium text-[#37352f] dark:text-[#e6e6e4]">
                      {row.itemName}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                          row.signCode === 'IN'
                            ? 'bg-[#e7f3ef] text-[#2b6f47] dark:bg-[#1f352b] dark:text-[#57c283]'
                            : 'bg-[#f1f1ef] text-[#6b6964] dark:bg-[#2e2e2e] dark:text-[#a8a7a3]'
                        }`}
                      >
                        {row.signCode === 'IN' ? '+입금' : '-공제'}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        ref={(node) => {
                          amountInputRefs.current[row.rowKey] = node;
                        }}
                        type="text"
                        inputMode="numeric"
                        aria-label={`${row.ownerName} ${row.itemName} 금액`}
                        value={row.amount === 0 ? '' : formatNumber(row.amount)}
                        placeholder="0"
                        onChange={(e) => handleAmountChange(row.rowKey, parseDigits(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            const curIdx = orderedKeys.indexOf(row.rowKey);
                            const nextKey = orderedKeys[curIdx + 1];
                            if (nextKey) {
                              const nextEl = amountInputRefs.current[nextKey];
                              nextEl?.focus();
                              nextEl?.select();
                            }
                          }
                        }}
                        className="w-full px-2 py-1 rounded border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-right tabular-nums text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                      />
                    </td>
                    <td className="py-2 pl-2 pr-4 text-right">
                      {usesCalculator ? (
                        <button
                          type="button"
                          onClick={() => setModalRowKey(row.rowKey)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#e3e3e0] dark:border-[#383838] bg-[#f7f7f5] dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-[11px] font-medium text-[#37352f] dark:text-[#e6e6e4] whitespace-nowrap cursor-pointer"
                        >
                          <Calculator className="w-3 h-3 opacity-70" />
                          <span>계산기</span>
                          {detailCount > 0 && (
                            <span className="text-[10px] text-[#787774] dark:text-[#9b9a97] tabular-nums">
                              ({detailCount})
                            </span>
                          )}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#b4b4b0]">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-4 py-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#f7f7f5] dark:bg-[#262626] space-y-1 text-xs tabular-nums">
        <div className="flex justify-between text-[#787774] dark:text-[#9b9a97]">
          <span>입금 합계 / 공제 합계</span>
          <span>
            +{formatNumber(totals.totalIn)} / -{formatNumber(totals.totalOut)}
          </span>
        </div>
        <div className="flex justify-between font-bold text-[#37352f] dark:text-white text-[13px]">
          <span>공동통장 보낼 돈</span>
          <span>{formatKrw(totals.remaining)}</span>
        </div>
      </div>
    </section>
  );

  return (
    <div className="min-h-full flex flex-col bg-white dark:bg-[#191919] text-[#37352f] dark:text-[#e6e6e4]">
      {/* 상단 헤더 (전 화면 동일 높이 96px) */}
      <PcWorkspaceHeader
        title="월정산"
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
            {onGoCurrentMonth && (
              <button
                type="button"
                onClick={onGoCurrentMonth}
                className="ml-0.5 px-2 py-1 rounded text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer whitespace-nowrap"
              >
                이번 달
              </button>
            )}
          </div>
        }
        right={
          <>
            {ownerOrder.map((name) => (
              <PcHeaderKpi
                key={name}
                label={name}
                value={formatNumber(
                  name === '상민' ? sangminTotals.remaining : eunjiTotals.remaining,
                )}
              />
            ))}
            <PcHeaderKpi
              label="공동 입금 예정"
              value={formatKrw(combinedRemaining)}
              tone="in"
            />
          </>
        }
      />

      {/* 작업 버튼 서브 바 */}
      <div className="px-6 py-2 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#1d1d1d] flex flex-wrap items-center justify-between gap-2 shrink-0">
        {renderViewModeToggle()}
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={loading || copyingPrev}
          onClick={() => void handleCopyPrevMonth()}
          className="min-w-[136px] px-3 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] hover:bg-[#efefec] dark:hover:bg-[#2c2c2c] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Copy className="w-3.5 h-3.5 opacity-75" />
          {copyingPrev ? '불러오는 중...' : '전월 전체 불러오기'}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMonthData()}
          className="min-w-[82px] px-2.5 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] hover:bg-[#efefec] dark:hover:bg-[#2c2c2c] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 opacity-75 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
        <button
          type="button"
          disabled={saving || loading}
          onClick={() => void handleSave()}
          className="min-w-[82px] px-3.5 py-1.5 rounded-md bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {dirty && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-[#f59f00]"
              aria-label="저장되지 않은 변경 사항"
            />
          )}
          <Save className="w-3.5 h-3.5" />
          {saving ? '저장 중...' : '저장'}
        </button>
        </div>
      </div>

      <div className="p-4 md:p-6 max-w-6xl w-full mx-auto space-y-5">
        {loadError && (
          <div className="rounded-md border border-[#f5c2c0] bg-[#fff5f5] dark:bg-[#2f1d1d] dark:border-[#5e2a2a] px-4 py-3 text-xs text-[#c92a2a] dark:text-[#ff8787]">
            {loadError}
          </div>
        )}

        {loading && draftRows.length === 0 ? (
          <div className="py-16 text-center text-xs text-[#787774] dark:text-[#9b9a97]">
            {year}년 {month}월 월정산 데이터를 불러오는 중입니다...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {ownerOrder.map((name) =>
                name === '상민'
                  ? renderOwnerCard('상민 월정산', sangminRows, sangminTotals)
                  : renderOwnerCard('은지 월정산', eunjiRows, eunjiTotals),
              )}
            </div>

            <div className="rounded-lg border border-[#e3e3e0] dark:border-[#333333] bg-[#f7f7f5] dark:bg-[#202020] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#5a5854] dark:text-[#b8b8b5]">
                <strong className="text-[#37352f] dark:text-white">부부 합계 공동 입금 예정액</strong>
                <span className="ml-2 text-[#787774] dark:text-[#9b9a97] tabular-nums">
                  (
                  {ownerOrder
                    .map(
                      (name) =>
                        `${name} ${formatKrw(name === '상민' ? sangminTotals.remaining : eunjiTotals.remaining)}`,
                    )
                    .join(' + ')}
                  )
                </span>
              </div>
              <span className="text-lg font-bold tabular-nums text-[#37352f] dark:text-white">
                {formatKrw(combinedRemaining)}
              </span>
            </div>
          </>
        )}
      </div>

      {activeModalRow && activeModalRow.itemCode && (
        <PlanCalcModal
          open={Boolean(activeModalRow)}
          year={year}
          month={month}
          ownerName={activeModalRow.ownerName}
          itemName={activeModalRow.itemName}
          calcTypeCode={activeModalRow.calcTypeCode}
          initialDetails={calcDetailsMap[activeModalRow.itemCode] ?? []}
          fixedCatCodes={fixedCatCodes}
          fixedMasterDefaults={activeModalDefaults}
          onLoadPrevDetails={async () => {
            const prev = getPreviousYearMonth(year, month);
            const prevDetails = await repository.getPlanCalcDetails(
              prev.year,
              prev.month,
              activeModalRow.itemCode!,
            );
            return prevDetails.map((d) => ({
              subItemName: d.subItemName,
              categoryCode: d.categoryCode,
              amount: d.amount,
              sortOrder: d.sortOrder,
              memo: d.memo,
            }));
          }}
          onClose={() => setModalRowKey(null)}
          onApply={handleApplyCalc}
        />
      )}
    </div>
  );
}
