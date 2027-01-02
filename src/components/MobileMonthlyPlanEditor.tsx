import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Copy, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { getOwnerOrder, type PlanOwner } from '../domain/ownerOrder';
import { buildDraftRowsForMonth, type DetailLite, type DraftPlanRow } from '../domain/planDraft';
import {
  calculateOwnerSettlement,
  calculatePlanItemSum,
  getPreviousYearMonth,
} from '../domain/planUtils';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import {
  getActiveCodes,
  resolveCodeName,
  type CodeDetailItem,
  type FixedExpenseItem,
} from '../types/master';
import { formatKrw, formatNumber } from '../utils/format';
import { MobileCalcKeypad } from './MobileCalcKeypad';

interface MobileMonthlyPlanEditorProps {
  repository: SupabaseRepository | null;
  year: number;
  month: number;
  primaryOwner?: PlanOwner;
  onRefreshLedger: () => Promise<void>;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
  onMobileOverlayChange?: (closeFn: (() => void) | null) => void;
}

interface CalcDraftRow {
  tempId: string;
  categoryCode: string;
  subItemName: string;
  amount: number;
  memo: string;
}

function makeTempId(): string {
  return `mcalc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toCalcDraftRows(details: readonly DetailLite[]): CalcDraftRow[] {
  return details.map((d) => ({
    tempId: makeTempId(),
    categoryCode: d.categoryCode || 'ETC',
    subItemName: d.subItemName,
    amount: Math.max(0, Math.round(Number(d.amount) || 0)),
    memo: d.memo ?? '',
  }));
}

interface MobilePlanCalcSheetProps {
  open: boolean;
  year: number;
  month: number;
  ownerName: '상민' | '은지';
  itemName: string;
  initialDetails: readonly DetailLite[];
  fixedCatCodes: readonly CodeDetailItem[];
  fixedMasterDefaults: readonly FixedExpenseItem[];
  onLoadPrevDetails: () => Promise<DetailLite[]>;
  onClose: () => void;
  onApply: (total: number, details: DetailLite[]) => void;
}

function MobilePlanCalcSheet({
  open,
  year,
  month,
  ownerName,
  itemName,
  initialDetails,
  fixedCatCodes,
  fixedMasterDefaults,
  onLoadPrevDetails,
  onClose,
  onApply,
}: MobilePlanCalcSheetProps) {
  const defaultCategory = fixedCatCodes[0]?.code ?? 'ETC';
  const [rows, setRows] = useState<CalcDraftRow[]>([]);
  const [activeAmountRowId, setActiveAmountRowId] = useState<string | null>(null);
  const [keypadExpr, setKeypadExpr] = useState('');
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [helperMsg, setHelperMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setHelperMsg('');
    setActiveAmountRowId(null);
    setKeypadExpr('');
    if (initialDetails.length > 0) {
      setRows(toCalcDraftRows(initialDetails));
    } else if (fixedMasterDefaults.length > 0) {
      setRows(
        fixedMasterDefaults.map((m) => ({
          tempId: makeTempId(),
          categoryCode: m.categoryCode || defaultCategory,
          subItemName: m.subItemName,
          amount: Math.max(0, Math.round(Number(m.defaultAmount) || 0)),
          memo: m.memo ?? '',
        })),
      );
      setHelperMsg('기본 항목을 불러왔습니다.');
    } else {
      setRows([
        {
          tempId: makeTempId(),
          categoryCode: defaultCategory,
          subItemName: '',
          amount: 0,
          memo: '',
        },
      ]);
    }
  }, [open, initialDetails, fixedMasterDefaults, defaultCategory]);

  const total = useMemo(() => calculatePlanItemSum(rows), [rows]);

  if (!open) return null;

  const activeRow = activeAmountRowId
    ? rows.find((r) => r.tempId === activeAmountRowId) ?? null
    : null;

  const handleOpenKeypad = (row: CalcDraftRow) => {
    setActiveAmountRowId(row.tempId);
    setKeypadExpr(row.amount > 0 ? String(row.amount) : '');
  };

  const handleAddRow = () => {
    const newId = makeTempId();
    setRows((prev) => [
      ...prev,
      {
        tempId: newId,
        categoryCode: defaultCategory,
        subItemName: '',
        amount: 0,
        memo: '',
      },
    ]);
    setActiveAmountRowId(null);
  };

  const handleLoadPrev = async () => {
    setLoadingPrev(true);
    setHelperMsg('');
    try {
      const prevRows = await onLoadPrevDetails();
      if (prevRows.length === 0) {
        setHelperMsg('전월 세부 내역이 없습니다.');
      } else {
        setRows(toCalcDraftRows(prevRows));
        setActiveAmountRowId(null);
        setHelperMsg(`전월 ${prevRows.length}건을 불러왔습니다.`);
      }
    } catch (err) {
      setHelperMsg(err instanceof Error ? err.message : '전월 내역을 불러오지 못했습니다.');
    } finally {
      setLoadingPrev(false);
    }
  };

  const handleLoadDefaults = () => {
    if (fixedMasterDefaults.length === 0) return;
    setRows(
      fixedMasterDefaults.map((m) => ({
        tempId: makeTempId(),
        categoryCode: m.categoryCode || defaultCategory,
        subItemName: m.subItemName,
        amount: Math.max(0, Math.round(Number(m.defaultAmount) || 0)),
        memo: m.memo ?? '',
      })),
    );
    setActiveAmountRowId(null);
    setHelperMsg('기본 항목으로 채웠습니다.');
  };

  const handleApply = () => {
    const cleaned = rows
      .map((r) => ({
        subItemName: r.subItemName.trim(),
        categoryCode: r.categoryCode || 'ETC',
        amount: Math.max(0, Math.round(Number(r.amount) || 0)),
        memo: r.memo.trim(),
      }))
      .filter((r) => r.subItemName.length > 0 || r.amount > 0)
      .map((r, idx) => ({
        ...r,
        subItemName: r.subItemName || `항목 ${idx + 1}`,
        sortOrder: idx + 1,
      }));
    onApply(calculatePlanItemSum(cleaned), cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f2f2f7] dark:bg-black flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`${ownerName} ${itemName} 세부 계산기`}
    >
      <div className="w-full h-full pt-[var(--ios-top-edge,0px)] flex flex-col overflow-hidden bg-[#f2f2f7] dark:bg-[#141416]">
        {/* 헤더 */}
        <header className="bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#2c2c2e] px-4 py-3 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-[#007aff] dark:text-[#0a84ff] w-14 text-left cursor-pointer"
          >
            닫기
          </button>
          <div className="text-center min-w-0">
            <h2 className="text-sm font-bold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
              {ownerName} · {itemName}
            </h2>
            <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] tabular-nums">
              {year}년 {month}월 세부 계산기
            </div>
          </div>
          <button
            type="button"
            onClick={handleApply}
            className="text-sm font-bold text-[#007aff] dark:text-[#0a84ff] w-14 text-right cursor-pointer"
          >
            적용
          </button>
        </header>

        {/* 보조 버튼 바 */}
        <div className="bg-white dark:bg-[#1c1c1e] px-3 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              disabled={loadingPrev}
              onClick={() => void handleLoadPrev()}
              className="px-2.5 py-1.5 rounded-lg bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[11px] font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Copy className="w-3 h-3" />
              {loadingPrev ? '불러오는 중' : '전월 불러오기'}
            </button>
            {fixedMasterDefaults.length > 0 && (
              <button
                type="button"
                onClick={handleLoadDefaults}
                className="px-2.5 py-1.5 rounded-lg bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[11px] font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                기본 항목
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleAddRow}
            className="px-2.5 py-1.5 rounded-lg bg-[#007aff] dark:bg-[#0a84ff] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            추가
          </button>
        </div>

        {helperMsg && (
          <div className="px-4 py-1.5 bg-[#e8f2ff] dark:bg-[#1f2c3f] text-[11px] font-medium text-[#0055b8] dark:text-[#8ec5ff] shrink-0">
            {helperMsg}
          </div>
        )}

        {/* 본문 카드 리스트 */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {rows.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8e8e93] dark:text-[#98989d] rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e]">
              세부 항목이 없습니다. [+ 추가]를 눌러 입력해 주세요.
            </div>
          ) : (
            rows.map((row) => {
              const isAmountActive = activeAmountRowId === row.tempId;
              return (
                <div
                  key={row.tempId}
                  className={`rounded-2xl bg-white dark:bg-[#1c1c1e] border overflow-hidden shadow-2xs transition ${
                    isAmountActive
                      ? 'border-[#007aff] dark:border-[#0a84ff]'
                      : 'border-[#e5e5ea] dark:border-[#2c2c2e]'
                  }`}
                >
                  <div className="px-3 py-2 flex items-center gap-2 border-b border-[#f2f2f7] dark:border-[#2c2c2e]">
                    {fixedCatCodes.length > 0 && (
                      <select
                        aria-label="분류"
                        value={row.categoryCode}
                        onFocus={() => setActiveAmountRowId(null)}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r) =>
                              r.tempId === row.tempId ? { ...r, categoryCode: e.target.value } : r,
                            ),
                          )
                        }
                        className="rounded-lg bg-[#f2f2f7] dark:bg-[#2c2c2e] px-2 py-1.5 text-xs font-medium text-[#1c1c1e] dark:text-[#f2f2f7] outline-none shrink-0 max-w-[92px]"
                      >
                        {fixedCatCodes.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.codeName}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={row.subItemName}
                      placeholder="항목명 (예: 통신비)"
                      onFocus={() => setActiveAmountRowId(null)}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.tempId === row.tempId ? { ...r, subItemName: e.target.value } : r,
                          ),
                        )
                      }
                      className="flex-1 min-w-0 bg-transparent text-[16px] font-medium text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] outline-none"
                    />
                    <button
                      type="button"
                      aria-label="항목 삭제"
                      onClick={() => {
                        setRows((prev) => prev.filter((r) => r.tempId !== row.tempId));
                        if (activeAmountRowId === row.tempId) setActiveAmountRowId(null);
                      }}
                      className="p-1.5 rounded-lg text-[#8e8e93] hover:text-[#ff3b30] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={row.memo}
                      placeholder="메모 (선택)"
                      onFocus={() => setActiveAmountRowId(null)}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.tempId === row.tempId ? { ...r, memo: e.target.value } : r,
                          ),
                        )
                      }
                      className="flex-1 min-w-0 bg-transparent text-[14px] text-[#636366] dark:text-[#aeaeb2] placeholder-[#aeaeb2] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleOpenKeypad(row)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-bold tabular-nums shrink-0 cursor-pointer transition ${
                        isAmountActive
                          ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                          : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#1c1c1e] dark:text-[#f2f2f7]'
                      }`}
                    >
                      {formatKrw(row.amount)}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 하단 합계 바 또는 계산기 키패드 */}
        {activeRow ? (
          <MobileCalcKeypad
            title={activeRow.subItemName || '금액'}
            expr={keypadExpr}
            onChangeExpr={setKeypadExpr}
            onConfirm={(amt) => {
              setRows((prev) =>
                prev.map((r) => (r.tempId === activeRow.tempId ? { ...r, amount: amt } : r)),
              );
              setActiveAmountRowId(null);
            }}
            onClose={() => setActiveAmountRowId(null)}
          />
        ) : (
          <footer className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] px-4 pt-3 pb-[max(28px,calc(18px+env(safe-area-inset-bottom)))] flex items-center justify-between gap-3 shrink-0">
            <div>
              <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">세부 합계</div>
              <div className="text-lg font-bold tabular-nums text-[#007aff] dark:text-[#409cff]">
                {formatKrw(total)}
              </div>
            </div>
            <button
              type="button"
              onClick={handleApply}
              className="px-5 py-3 rounded-2xl bg-[#007aff] dark:bg-[#0a84ff] text-white text-sm font-bold cursor-pointer"
            >
              합계 적용
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

/**
 * 모바일 전용 월정산 입력기 (상민 | 은지 선택 + 하단 계산기 키패드 + 세부 계산기 시트)
 */
export function MobileMonthlyPlanEditor({
  repository,
  year,
  month,
  primaryOwner = '상민',
  onRefreshLedger,
  onNotify,
  onMobileOverlayChange,
}: MobileMonthlyPlanEditorProps) {
  const [owner, setOwner] = useState<PlanOwner>(primaryOwner);
  const userSwitchedOwnerRef = useRef(false);
  const ownerOrder = useMemo(() => getOwnerOrder(primaryOwner), [primaryOwner]);

  useEffect(() => {
    if (!userSwitchedOwnerRef.current) {
      setOwner(primaryOwner);
    }
  }, [primaryOwner]);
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

  const [activeRowKey, setActiveRowKey] = useState<string | null>(null);
  const [keypadExpr, setKeypadExpr] = useState('');
  const [sheetRowKey, setSheetRowKey] = useState<string | null>(null);

  useEffect(() => {
    if (!onMobileOverlayChange) return;
    if (sheetRowKey) {
      onMobileOverlayChange(() => setSheetRowKey(null));
      return () => onMobileOverlayChange(null);
    }
    onMobileOverlayChange(null);
  }, [sheetRowKey, onMobileOverlayChange]);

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
      setActiveRowKey(null);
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
  const sangminRows = useMemo(() => draftRows.filter((r) => r.ownerName === '상민'), [draftRows]);
  const eunjiRows = useMemo(() => draftRows.filter((r) => r.ownerName === '은지'), [draftRows]);
  const sangminTotals = useMemo(() => calculateOwnerSettlement(sangminRows), [sangminRows]);
  const eunjiTotals = useMemo(() => calculateOwnerSettlement(eunjiRows), [eunjiRows]);
  const combinedRemaining = sangminTotals.remaining + eunjiTotals.remaining;

  const ownerRows = owner === '상민' ? sangminRows : eunjiRows;
  const ownerTotals = owner === '상민' ? sangminTotals : eunjiTotals;

  const activeKeypadRow = useMemo(
    () => (activeRowKey ? draftRows.find((r) => r.rowKey === activeRowKey) ?? null : null),
    [draftRows, activeRowKey],
  );
  const activeSheetRow = useMemo(
    () => (sheetRowKey ? draftRows.find((r) => r.rowKey === sheetRowKey) ?? null : null),
    [draftRows, sheetRowKey],
  );
  const activeSheetDefaults = useMemo(() => {
    if (!activeSheetRow?.itemCode) return [];
    return fixedMasters
      .filter((f) => f.planItemCode === activeSheetRow.itemCode)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [fixedMasters, activeSheetRow]);

  if (!repository) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-5 text-center text-xs text-[#636366] dark:text-[#aeaeb2] leading-relaxed">
        모바일 월정산 입력과 계산기는
        <br />
        <strong className="text-[#1c1c1e] dark:text-[#f2f2f7]">Supabase DB 연결</strong> 후 사용할
        수 있습니다.
      </div>
    );
  }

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
      onNotify(`${prev.year}년 ${prev.month}월 ${matchedCount}개 항목을 불러왔습니다.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '전월 불러오기 실패', 'err');
    } finally {
      setCopyingPrev(false);
    }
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
        await repository.savePlanCalcDetails(year, month, itemCode, calcDetailsMap[itemCode] ?? []);
      }

      setTouchedCalcCodes(new Set());
      setActiveRowKey(null);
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

  const handleApplySheetCalc = (total: number, details: DetailLite[]) => {
    if (!activeSheetRow) return;
    setDraftRows((prev) =>
      prev.map((r) => (r.rowKey === activeSheetRow.rowKey ? { ...r, amount: total } : r)),
    );
    if (activeSheetRow.itemCode) {
      const code = activeSheetRow.itemCode;
      setCalcDetailsMap((prev) => ({ ...prev, [code]: details }));
      setTouchedCalcCodes((prev) => {
        const next = new Set(prev);
        next.add(code);
        return next;
      });
    }
    setDirty(true);
    setSheetRowKey(null);
  };

  return (
    <div className={`space-y-3 ${activeKeypadRow ? 'pb-[310px]' : ''}`}>
      {/* 로그인 사용자 우선 2열 선택 탭 */}
      <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-bold">
        {ownerOrder.map((name) => {
          const active = owner === name;
          const rem = name === '상민' ? sangminTotals.remaining : eunjiTotals.remaining;
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                userSwitchedOwnerRef.current = true;
                setOwner(name);
                setActiveRowKey(null);
              }}
              className={`py-2 rounded-[10px] transition cursor-pointer flex items-center justify-center gap-1.5 ${
                active
                  ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              <span>{name}</span>
              <span className="text-[10px] font-semibold tabular-nums opacity-75">
                {formatNumber(rem)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 작업 버튼 바 */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={loading || copyingPrev}
          onClick={() => void handleCopyPrevMonth()}
          className="px-3 py-2 rounded-xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] text-xs font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Copy className="w-3.5 h-3.5" />
          {copyingPrev ? '불러오는 중...' : '전월 불러오기'}
        </button>
        <button
          type="button"
          disabled={saving || loading}
          onClick={() => void handleSave()}
          className="px-4 py-2 rounded-xl bg-[#007aff] dark:bg-[#0a84ff] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {dirty && <span className="w-1.5 h-1.5 rounded-full bg-[#ffd43b]" aria-label="미저장" />}
          <Save className="w-3.5 h-3.5" />
          {saving ? '저장 중...' : '저장'}
        </button>
      </div>

      {/* 요약 카드 */}
      <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] px-4 py-3 space-y-1 shadow-2xs">
        <div className="flex items-center justify-between text-xs text-[#636366] dark:text-[#aeaeb2]">
          <span>{owner} 공동통장 보낼 돈</span>
          <span className="tabular-nums text-[11px]">
            +{formatNumber(ownerTotals.totalIn)} / -{formatNumber(ownerTotals.totalOut)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xl font-bold tabular-nums text-[#007aff] dark:text-[#409cff]">
            {formatKrw(ownerTotals.remaining)}
          </span>
          <span className="text-[11px] font-medium text-[#8e8e93] dark:text-[#98989d] tabular-nums">
            합계 {formatKrw(combinedRemaining)}
          </span>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl bg-[#ff3b30]/10 border border-[#ff3b30]/30 px-3.5 py-2.5 text-xs text-[#ff3b30] dark:text-[#ff6961]">
          {loadError}
        </div>
      )}

      {/* 항목 리스트 */}
      {loading && draftRows.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
          월정산 항목을 불러오는 중...
        </div>
      ) : ownerRows.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-6 text-center text-xs text-[#8e8e93] dark:text-[#98989d]">
          {year}년 {month}월에 설정된 {owner} 정산 항목이 없습니다.
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          {ownerRows.map((row) => {
            const isSelected = activeRowKey === row.rowKey;
            const groupLabel = resolveCodeName(
              codeDetails,
              'MOBILE_GROUP',
              row.mobileGroupCode,
              row.mobileGroupCode,
            );
            const detailCount = row.itemCode ? (calcDetailsMap[row.itemCode]?.length ?? 0) : 0;
            const usesCalc = Boolean(row.itemCode && row.calcTypeCode !== 'NONE');

            return (
              <div
                key={row.rowKey}
                className={`px-4 py-3 flex items-center justify-between gap-2.5 transition ${
                  isSelected ? 'bg-[#f2f2f7] dark:bg-[#2c2c2e]' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                      {row.itemName}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        row.signCode === 'IN'
                          ? 'bg-[#e7f3ef] text-[#2b6f47] dark:bg-[#1f352b] dark:text-[#57c283]'
                          : 'bg-[#f2f2f7] text-[#636366] dark:bg-[#2c2c2e] dark:text-[#aeaeb2]'
                      }`}
                    >
                      {row.signCode === 'IN' ? '+입금' : '-공제'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                      {groupLabel}
                    </span>
                    {usesCalc && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRowKey(null);
                          setSheetRowKey(row.rowKey);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#e8f2ff] dark:bg-[#1f2c3f] text-[10.5px] font-semibold text-[#007aff] dark:text-[#66adff] cursor-pointer"
                      >
                        <Calculator className="w-3 h-3" />
                        세부 계산기{detailCount > 0 ? ` (${detailCount})` : ''}
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveRowKey(row.rowKey);
                    setKeypadExpr(row.amount > 0 ? String(row.amount) : '');
                  }}
                  className={`px-3 py-2 rounded-xl text-sm font-bold tabular-nums shrink-0 cursor-pointer transition min-w-[96px] text-right ${
                    isSelected
                      ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                      : row.amount > 0
                        ? row.signCode === 'IN'
                          ? 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#007aff] dark:text-[#409cff]'
                          : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#1c1c1e] dark:text-[#f2f2f7]'
                        : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#aeaeb2] dark:text-[#636366]'
                  }`}
                >
                  {row.amount > 0 ? formatKrw(row.amount) : '0원'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 화면 하단 고정 계산기 키패드 */}
      {activeKeypadRow && !activeSheetRow && (
        <div className="fixed inset-x-0 bottom-0 z-40">
          <MobileCalcKeypad
            title={activeKeypadRow.itemName}
            expr={keypadExpr}
            onChangeExpr={setKeypadExpr}
            onConfirm={(amt) => {
              setDraftRows((prev) =>
                prev.map((r) => (r.rowKey === activeKeypadRow.rowKey ? { ...r, amount: amt } : r)),
              );
              setDirty(true);
              setActiveRowKey(null);
            }}
            onClose={() => setActiveRowKey(null)}
          />
        </div>
      )}

      {/* 세부 계산기 풀스크린 시트 */}
      {activeSheetRow && activeSheetRow.itemCode && (
        <MobilePlanCalcSheet
          open={Boolean(activeSheetRow)}
          year={year}
          month={month}
          ownerName={activeSheetRow.ownerName}
          itemName={activeSheetRow.itemName}
          initialDetails={calcDetailsMap[activeSheetRow.itemCode] ?? []}
          fixedCatCodes={fixedCatCodes}
          fixedMasterDefaults={activeSheetDefaults}
          onLoadPrevDetails={async () => {
            const prev = getPreviousYearMonth(year, month);
            const prevDetails = await repository.getPlanCalcDetails(
              prev.year,
              prev.month,
              activeSheetRow.itemCode!,
            );
            return prevDetails.map((d) => ({
              subItemName: d.subItemName,
              categoryCode: d.categoryCode,
              amount: d.amount,
              sortOrder: d.sortOrder,
              memo: d.memo,
            }));
          }}
          onClose={() => setSheetRowKey(null)}
          onApply={handleApplySheetCalc}
        />
      )}
    </div>
  );
}
