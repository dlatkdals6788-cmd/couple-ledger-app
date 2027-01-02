import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { calculatePlanItemSum } from '../domain/planUtils';
import type { CodeDetailItem, FixedExpenseItem, PlanCalcDetail } from '../types/master';
import { handleEnterFocusNext } from '../utils/formKeyboard';
import { formatKrw, formatNumber } from '../utils/format';

export type CalcDraftRow = {
  tempId: string;
  categoryCode: string;
  subItemName: string;
  amount: number;
  memo: string;
};

interface PlanCalcModalProps {
  open: boolean;
  year: number;
  month: number;
  ownerName: '상민' | '은지';
  itemName: string;
  calcTypeCode: string;
  initialDetails: readonly Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>[];
  fixedCatCodes: readonly CodeDetailItem[];
  fixedMasterDefaults: readonly FixedExpenseItem[];
  onLoadPrevDetails: () => Promise<Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>[]>;
  onClose: () => void;
  onApply: (
    total: number,
    details: Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>[],
  ) => void;
}

function makeTempId(): string {
  return `calc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseDigits(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

function toDraftRows(
  details: readonly Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>[],
): CalcDraftRow[] {
  return details.map((d) => ({
    tempId: makeTempId(),
    categoryCode: d.categoryCode || 'ETC',
    subItemName: d.subItemName,
    amount: Math.max(0, Math.round(Number(d.amount) || 0)),
    memo: d.memo ?? '',
  }));
}

/**
 * PC 월정산 항목별 세부 계산기 팝업 (100% 불투명 카드, 노션 미니멀 스타일)
 */
export function PlanCalcModal({
  open,
  year,
  month,
  ownerName,
  itemName,
  calcTypeCode: _calcTypeCode,
  initialDetails,
  fixedCatCodes,
  fixedMasterDefaults,
  onLoadPrevDetails,
  onClose,
  onApply,
}: PlanCalcModalProps) {
  const defaultCategory = fixedCatCodes[0]?.code ?? 'ETC';
  const [rows, setRows] = useState<CalcDraftRow[]>([]);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [helperMsg, setHelperMsg] = useState('');
  const modalCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setHelperMsg('');
    if (initialDetails.length > 0) {
      setRows(toDraftRows(initialDetails));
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
      setHelperMsg('기준정보 기본 항목을 불러왔습니다. 필요 시 금액을 수정하고 적용하세요.');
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

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        tempId: makeTempId(),
        categoryCode: defaultCategory,
        subItemName: '',
        amount: 0,
        memo: '',
      },
    ]);
  };

  const handleUpdateRow = (tempId: string, patch: Partial<CalcDraftRow>) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  };

  const handleRemoveRow = (tempId: string) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId));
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
    setHelperMsg('기준정보(TB_FIXED_EXP_MST) 기본 항목으로 다시 채웠습니다.');
  };

  const handleLoadPrev = async () => {
    setLoadingPrev(true);
    setHelperMsg('');
    try {
      const prevRows = await onLoadPrevDetails();
      if (prevRows.length === 0) {
        setHelperMsg('전월에 저장된 세부 내역이 없습니다.');
      } else {
        setRows(toDraftRows(prevRows));
        setHelperMsg(`전월 세부 내역 ${prevRows.length}건을 불러왔습니다.`);
      }
    } catch (err) {
      setHelperMsg(err instanceof Error ? err.message : '전월 내역을 불러오지 못했습니다.');
    } finally {
      setLoadingPrev(false);
    }
  };

  const handleApply = () => {
    const cleaned = rows
      .map((r) => ({
        subItemName: r.subItemName.trim(),
        categoryCode: r.categoryCode || 'ETC',
        amount: Math.max(0, Math.round(Number(r.amount) || 0)),
        memo: r.memo.trim(),
      }))
      .filter((r) => r.subItemName.length > 0)
      .map((r, idx) => ({
        ...r,
        sortOrder: idx + 1,
      }));
    const finalTotal = calculatePlanItemSum(cleaned);
    onApply(finalTotal, cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${ownerName} ${itemName} 계산기`}
    >
      <div
        ref={modalCardRef}
        onKeyDown={(e) => handleEnterFocusNext(e, modalCardRef.current)}
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-lg bg-white dark:bg-[#202020] border border-[#e3e3e0] dark:border-[#333333] shadow-xl text-[#37352f] dark:text-[#e6e6e4] overflow-hidden"
      >
        {/* 헤더 */}
        <div className="px-5 py-3.5 border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex items-center justify-between bg-[#f7f7f5] dark:bg-[#262626]">
          <div>
            <h2 className="text-sm font-semibold">
              {ownerName} · {itemName} 계산기
            </h2>
            <p className="text-[11px] text-[#787774] dark:text-[#9b9a97] mt-0.5 tabular-nums">
              {year}년 {month}월 세부 내역 합산 (적용 후 상단 [저장]을 눌러야 DB에 반영됩니다)
            </p>
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#787774] hover:bg-[#e8e8e4] dark:hover:bg-[#333333] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 툴바 */}
        <div className="px-5 py-2.5 border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#202020]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={loadingPrev}
              onClick={() => void handleLoadPrev()}
              className="px-2.5 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-[#f7f7f5] dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Copy className="w-3.5 h-3.5 opacity-75" />
              {loadingPrev ? '불러오는 중...' : '전월 내역 불러오기'}
            </button>
            {fixedMasterDefaults.length > 0 && (
              <button
                type="button"
                onClick={handleLoadDefaults}
                className="px-2.5 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-[#f7f7f5] dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 opacity-75" />
                기본 항목 불러오기
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleAddRow}
            className="px-2.5 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            항목 추가
          </button>
        </div>

        {helperMsg && (
          <div className="px-5 py-2 bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[11px] text-[#5a5854] dark:text-[#b8b8b5]">
            {helperMsg}
          </div>
        )}

        {/* 본문 테이블 */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#787774] dark:text-[#9b9a97] border border-dashed border-[#e3e3e0] dark:border-[#383838] rounded-md">
              등록된 세부 항목이 없습니다. [+ 항목 추가]를 눌러 내역을 입력해 주세요.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#e8e8e5] dark:border-[#2f2f2f] text-[#787774] dark:text-[#9b9a97] font-medium">
                    <th className="py-2 pr-2 text-left w-28">분류</th>
                    <th className="py-2 px-2 text-left">세부 항목명</th>
                    <th className="py-2 px-2 text-right w-32">금액 (원)</th>
                    <th className="py-2 px-2 text-left w-40">메모</th>
                    <th className="py-2 pl-2 text-center w-12">삭제</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efefec] dark:divide-[#2b2b2b]">
                  {rows.map((row) => (
                    <tr key={row.tempId}>
                      <td className="py-1.5 pr-2">
                        <select
                          value={row.categoryCode}
                          onChange={(e) =>
                            handleUpdateRow(row.tempId, { categoryCode: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                        >
                          {fixedCatCodes.length === 0 ? (
                            <option value="ETC">기타</option>
                          ) : (
                            fixedCatCodes.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.codeName}
                              </option>
                            ))
                          )}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.subItemName}
                          placeholder="예: 통신비, 관리비"
                          onChange={(e) =>
                            handleUpdateRow(row.tempId, { subItemName: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={row.amount === 0 ? '' : formatNumber(row.amount)}
                          placeholder="0"
                          onChange={(e) =>
                            handleUpdateRow(row.tempId, { amount: parseDigits(e.target.value) })
                          }
                          className="w-full px-2 py-1.5 rounded border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-xs text-right tabular-nums outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.memo}
                          placeholder="선택 입력"
                          onChange={(e) => handleUpdateRow(row.tempId, { memo: e.target.value })}
                          className="w-full px-2 py-1.5 rounded border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-xs outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                        />
                      </td>
                      <td className="py-1.5 pl-2 text-center">
                        <button
                          type="button"
                          aria-label="행 삭제"
                          onClick={() => handleRemoveRow(row.tempId)}
                          className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-[#fee4e2] dark:hover:bg-[#3f2020] text-[#787774] hover:text-[#c92a2a] dark:hover:text-[#ff8787] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 푸터 */}
        <div className="px-5 py-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#f7f7f5] dark:bg-[#262626] flex items-center justify-between gap-3">
          <div className="text-xs flex items-baseline gap-2">
            <span className="text-[#787774] dark:text-[#9b9a97]">합계</span>
            <span className="text-base font-bold tabular-nums text-[#37352f] dark:text-white">
              {formatKrw(total)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-medium cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              data-enter-save="true"
              onClick={handleApply}
              className="px-3.5 py-1.5 rounded-md bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] hover:opacity-90 text-xs font-semibold cursor-pointer"
            >
              결과 적용
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
