import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Delete, X } from 'lucide-react';
import { evalCalcExpression } from '../domain/calculations';
import { findDuplicateEntries, type DuplicateMatch } from '../domain/duplicateCheck';
import { useIsDesktop } from '../hooks/useIsDesktop';
import type {
  AccountCode,
  CodeMasterItem,
  EntryDraft,
  EntryMode,
  JournalEntry,
} from '../types/ledger';
import {
  formatPcAmountInput,
  formatYyyyMmDd,
  sanitizeDateInput,
  shouldShowDateError,
  validateDateInput,
} from '../utils/dateInput';
import {
  formatInputDateLabel,
  formatKrw,
  formatNumber,
  getDayOfWeekShort,
  pad2,
} from '../utils/format';
import { focusAfterEnter } from '../utils/formKeyboard';
import { AccountSelect } from './AccountSelect';

interface EntryModalProps {
  open: boolean;
  codeMaster: readonly CodeMasterItem[];
  existingEntries?: readonly JournalEntry[];
  editingEntry: JournalEntry | null;
  counterpartEntry: JournalEntry | null;
  defaultYear: number;
  defaultMonth: number;
  defaultDay: number;
  defaultAccountCode?: AccountCode;
  onClose: () => void;
  onSave: (draft: EntryDraft, editingEntry: JournalEntry | null) => Promise<void>;
  onDelete: (entry: JournalEntry) => Promise<void>;
}

type ActivePicker = 'none' | 'date' | 'amount';

const CALC_KEYS: readonly { label: string; kind: 'op' | 'num' | 'eq' | 'back' | 'ok' }[] = [
  { label: '+', kind: 'op' },
  { label: '-', kind: 'op' },
  { label: '×', kind: 'op' },
  { label: '÷', kind: 'op' },
  { label: '7', kind: 'num' },
  { label: '8', kind: 'num' },
  { label: '9', kind: 'num' },
  { label: '=', kind: 'eq' },
  { label: '4', kind: 'num' },
  { label: '5', kind: 'num' },
  { label: '6', kind: 'num' },
  { label: '.', kind: 'num' },
  { label: '1', kind: 'num' },
  { label: '2', kind: 'num' },
  { label: '3', kind: 'num' },
  { label: '⌫', kind: 'back' },
  { label: '00', kind: 'num' },
  { label: '0', kind: 'num' },
  { label: '000', kind: 'num' },
  { label: '확인', kind: 'ok' },
];

/**
 * ⑤ 가계부 입력 모달 (신규/수정/삭제의 유일한 창구)
 * - PC(768px 이상): 크기 고정(700x568) 2열 노션 다이얼로그
 *   - 입금/출금/이체 버튼을 우측 입력 폼 상단으로 이동
 *   - Enter 순차 이동: 날짜 -> 금액 -> 통장(이체 시 보내는->받는) -> 내용 -> 비고 -> 저장
 *   - Ctrl+Enter 즉시 저장 / Esc 닫기
 *   - 이체 시 중복 통장 선택 방지
 */
export function EntryModal({
  open,
  codeMaster,
  existingEntries = [],
  editingEntry,
  counterpartEntry,
  defaultYear,
  defaultMonth,
  defaultDay,
  defaultAccountCode,
  onClose,
  onSave,
  onDelete,
}: EntryModalProps) {
  const isDesktop = useIsDesktop();
  const [mode, setMode] = useState<EntryMode>('withdraw');
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [day, setDay] = useState(defaultDay);
  const [dateText, setDateText] = useState(() =>
    formatYyyyMmDd(defaultYear, defaultMonth, defaultDay),
  );
  const [pickerYear, setPickerYear] = useState(defaultYear);
  const [pickerMonth, setPickerMonth] = useState(defaultMonth);
  const [activePicker, setActivePicker] = useState<ActivePicker>('none');
  const [calcExpr, setCalcExpr] = useState('');
  const [pcAmountText, setPcAmountText] = useState('');
  const [code, setCode] = useState<AccountCode>('C');
  const [fromCode, setFromCode] = useState<AccountCode>('A');
  const [toCode, setToCode] = useState<AccountCode>('B');
  const [desc, setDesc] = useState('');
  const [memo, setMemo] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [dateTouched, setDateTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    draft: EntryDraft;
    matches: DuplicateMatch[];
  } | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const dateInputRef = useRef<HTMLInputElement>(null);
  const dateSelectAllOnMouseUpRef = useRef(false);
  const datePointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const singleAccountRef = useRef<HTMLButtonElement>(null);
  const fromAccountRef = useRef<HTMLButtonElement>(null);
  const toAccountRef = useRef<HTMLButtonElement>(null);
  const descInputRef = useRef<HTMLInputElement>(null);
  const memoInputRef = useRef<HTMLInputElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);

  const isEdit = Boolean(editingEntry);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setDateTouched(false);
    setSubmitting(false);
    setActivePicker('none');
    setDuplicateConfirm(null);
    setDeleteConfirmOpen(false);

    if (editingEntry) {
      let nextMode: EntryMode = editingEntry.deposit > 0 ? 'deposit' : 'withdraw';
      let nextFrom = editingEntry.code;
      let nextTo: AccountCode = codeMaster[1]?.code ?? 'B';
      const amt = editingEntry.deposit > 0 ? editingEntry.deposit : editingEntry.withdraw;

      if (editingEntry.transferGroupId && counterpartEntry) {
        nextMode = 'transfer';
        if (editingEntry.withdraw > 0) {
          nextFrom = editingEntry.code;
          nextTo = counterpartEntry.code;
        } else {
          nextFrom = counterpartEntry.code;
          nextTo = editingEntry.code;
        }
      }

      setMode(nextMode);
      setYear(editingEntry.year);
      setMonth(editingEntry.month);
      setDay(editingEntry.day);
      setDateText(formatYyyyMmDd(editingEntry.year, editingEntry.month, editingEntry.day));
      setPickerYear(editingEntry.year);
      setPickerMonth(editingEntry.month);
      setCalcExpr(String(amt));
      setPcAmountText(amt > 0 ? formatNumber(amt) : '');
      setCode(editingEntry.code);
      setFromCode(nextFrom);
      setToCode(nextTo);
      setDesc(editingEntry.desc);
      setMemo(editingEntry.memo);
    } else {
      setMode('withdraw');
      setYear(defaultYear);
      setMonth(defaultMonth);
      setDay(defaultDay);
      setDateText(formatYyyyMmDd(defaultYear, defaultMonth, defaultDay));
      setPickerYear(defaultYear);
      setPickerMonth(defaultMonth);
      const enabledCodes = codeMaster.filter((c) => c.active !== false);
      const fallbackCode = enabledCodes[0]?.code ?? codeMaster[0]?.code ?? 'C';
      const preferredCode =
        defaultAccountCode && enabledCodes.some((c) => c.code === defaultAccountCode)
          ? defaultAccountCode
          : fallbackCode;
      const initialFrom = enabledCodes[0]?.code ?? codeMaster[0]?.code ?? 'A';
      const initialTo =
        enabledCodes.find((c) => c.code !== initialFrom)?.code ??
        codeMaster.find((c) => c.code !== initialFrom)?.code ??
        initialFrom;

      setCalcExpr('');
      setPcAmountText('');
      setCode(preferredCode);
      setFromCode(initialFrom);
      setToCode(initialTo);
      setDesc('');
      setMemo('');
    }
  }, [
    open,
    editingEntry,
    counterpartEntry,
    defaultYear,
    defaultMonth,
    defaultDay,
    defaultAccountCode,
    codeMaster,
  ]);

  // 신규 등록 시: PC는 금액 입력칸 포커스, 모바일은 금액 입력 상태(하단 숫자패드 자동 표시)
  useEffect(() => {
    if (!open || editingEntry) return;
    if (isDesktop) {
      const timer = window.setTimeout(() => {
        amountInputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
    setActivePicker('amount');
  }, [open, isDesktop, editingEntry]);

  // PC 모달 ESC 닫기 + Ctrl+Enter 즉시 저장 + 중복확인 Y/N 단축키
  const submitRef = useRef<(skipDuplicateCheck?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!open || !isDesktop) return;
    const handleKey = (event: KeyboardEvent) => {
      if (deleteConfirmOpen) {
        if (event.key === 'Escape' || event.key === 'n' || event.key === 'N') {
          event.preventDefault();
          event.stopPropagation();
          setDeleteConfirmOpen(false);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      if (duplicateConfirm) {
        if (event.key === 'Escape' || event.key === 'n' || event.key === 'N') {
          event.preventDefault();
          event.stopPropagation();
          setDuplicateConfirm(null);
        } else if (
          (event.key === 'Enter' || event.key === 'y' || event.key === 'Y') &&
          !submitting
        ) {
          event.preventDefault();
          event.stopPropagation();
          setDuplicateConfirm(null);
          void submitRef.current(true);
        }
        return;
      }
      if (event.key === 'Escape') {
        onClose();
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !submitting) {
        event.preventDefault();
        void submitRef.current(false);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, isDesktop, onClose, submitting, duplicateConfirm, deleteConfirmOpen]);

  if (!open) return null;

  const activeCodes = codeMaster.filter(
    (c) => c.active !== false || c.code === code || c.code === fromCode || c.code === toCode,
  );
  const pcAmountInfo = formatPcAmountInput(pcAmountText);
  const evaluatedAmount = isDesktop ? pcAmountInfo.evaluated : evalCalcExpression(calcExpr);

  const switchMode = (nextMode: EntryMode) => {
    setMode(nextMode);
    setErrorMsg('');
    if (nextMode === 'transfer' && fromCode === toCode) {
      const alt = activeCodes.find((c) => c.code !== fromCode);
      if (alt) setToCode(alt.code);
    }
  };

  const applyDate = (nextYear: number, nextMonth: number, nextDay: number) => {
    setYear(nextYear);
    setMonth(nextMonth);
    setDay(nextDay);
    setPickerYear(nextYear);
    setPickerMonth(nextMonth);
    setDateText(formatYyyyMmDd(nextYear, nextMonth, nextDay));
    setDateTouched(false);
    setErrorMsg('');
  };

  const handleDateTextChange = (raw: string) => {
    const cleaned = sanitizeDateInput(raw);
    setDateText(cleaned);
    setErrorMsg('');
    const result = validateDateInput(cleaned);
    if (result.valid) {
      setYear(result.year);
      setMonth(result.month);
      setDay(result.day);
      setPickerYear(result.year);
      setPickerMonth(result.month);
    }
  };

  const handlePcAmountChange = (raw: string) => {
    const info = formatPcAmountInput(raw);
    setPcAmountText(info.display);
    setCalcExpr(info.evaluated > 0 ? String(info.evaluated) : '');
    setErrorMsg('');
  };

  const handlePcAmountBlur = () => {
    if (pcAmountInfo.isExpression) {
      setPcAmountText(pcAmountInfo.evaluated > 0 ? formatNumber(pcAmountInfo.evaluated) : '');
    }
  };

  const handleCalcKey = (label: string, kind: string) => {
    setErrorMsg('');
    if (kind === 'ok') {
      setCalcExpr(evaluatedAmount > 0 ? String(evaluatedAmount) : '');
      setActivePicker('none');
      return;
    }
    if (kind === 'eq') {
      setCalcExpr(evaluatedAmount > 0 ? String(evaluatedAmount) : '');
      return;
    }
    if (kind === 'back') {
      setCalcExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (kind === 'op') {
      setCalcExpr((prev) => {
        if (!prev) return '';
        if (/[+\-×÷.]$/.test(prev)) {
          return prev.slice(0, -1) + label;
        }
        return prev + label;
      });
      return;
    }
    setCalcExpr((prev) => {
      if (label === '.') {
        const lastSegment = prev.split(/[+\-×÷]/).pop() ?? '';
        if (lastSegment.includes('.')) return prev;
        return prev ? `${prev}.` : '0.';
      }
      if (prev === '0' && (label === '0' || label === '00' || label === '000')) return '0';
      if (prev === '0') return label;
      return prev + label;
    });
  };

  const handlePickToday = () => {
    const now = new Date();
    applyDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
    if (!isDesktop) {
      setActivePicker('amount');
    }
  };

  const handleSubmit = async (skipDuplicateCheck = false) => {
    setErrorMsg('');
    let targetYear = year;
    let targetMonth = month;
    let targetDay = day;

    if (isDesktop) {
      const result = validateDateInput(dateText);
      if (!result.valid) {
        setDateTouched(true);
        setErrorMsg(result.message);
        dateInputRef.current?.focus();
        return;
      }
      targetYear = result.year;
      targetMonth = result.month;
      targetDay = result.day;
    }

    if (evaluatedAmount <= 0) {
      setErrorMsg('금액을 0원보다 크게 입력해 주세요.');
      if (isDesktop) {
        amountInputRef.current?.focus();
      } else {
        setActivePicker('amount');
      }
      return;
    }
    if (!desc.trim()) {
      setErrorMsg('내용을 입력해 주세요.');
      if (isDesktop) {
        descInputRef.current?.focus();
      } else {
        setActivePicker('none');
      }
      return;
    }
    if (mode === 'transfer' && fromCode === toCode) {
      setErrorMsg('보내는 통장과 받는 통장은 서로 달라야 합니다.');
      return;
    }

    const maxDayInMonth = new Date(targetYear, targetMonth, 0).getDate();
    const safeDay = Math.max(1, Math.min(targetDay, maxDayInMonth));

    const draft: EntryDraft = {
      mode,
      year: targetYear,
      month: targetMonth,
      day: safeDay,
      code,
      fromCode,
      toCode,
      amount: evaluatedAmount,
      desc: desc.trim(),
      memo: memo.trim(),
    };

    if (!skipDuplicateCheck) {
      const matches = findDuplicateEntries(existingEntries, draft, editingEntry);
      if (matches.length > 0) {
        setDuplicateConfirm({ draft, matches });
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSave(draft, editingEntry);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '저장 중 문제가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  submitRef.current = handleSubmit;

  const handleDelete = async () => {
    if (!editingEntry) return;
    setSubmitting(true);
    try {
      await onDelete(editingEntry);
      onClose();
    } catch (err) {
      setDeleteConfirmOpen(false);
      setErrorMsg(err instanceof Error ? err.message : '삭제 중 문제가 발생했습니다.');
      setSubmitting(false);
    }
  };

  const focusOnEnter = (
    event: ReactKeyboardEvent<HTMLInputElement>,
    nextFocus: () => void,
  ) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      nextFocus();
    }
  };

  const firstDow = new Date(pickerYear, pickerMonth - 1, 1).getDay();
  const daysInPickerMonth = new Date(pickerYear, pickerMonth, 0).getDate();
  const dateValidation = validateDateInput(dateText);
  const parsedDate = dateValidation.valid ? dateValidation : null;
  const showDateError = shouldShowDateError(dateText, dateTouched);
  const trailingCells = 42 - (firstDow + daysInPickerMonth);
  const accountNameMap = new Map(codeMaster.map((c) => [c.code, c.name]));

  const duplicateDialog = duplicateConfirm ? (
    <div
      className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-5"
      role="alertdialog"
      aria-modal="true"
      aria-label="동일 내역 확인"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setDuplicateConfirm(null);
      }}
    >
      <div className="w-full max-w-sm rounded-2xl md:rounded-xl bg-white dark:bg-[#1c1c1e] md:dark:bg-[#252525] border border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#38383a] shadow-2xl p-5 space-y-4 text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
        <div className="space-y-1">
          <h3 className="text-sm font-bold">동일 내역 확인</h3>
          <p className="text-xs text-[#636366] md:text-[#787774] dark:text-[#aeaeb2] leading-relaxed">
            동일내역이 등록되어있습니다. 등록하시겠습니까?
          </p>
        </div>

        <div className="rounded-xl md:rounded-lg bg-[#f2f2f7] md:bg-[#f7f7f5] dark:bg-[#2c2c2e] p-3 space-y-2 max-h-36 overflow-y-auto text-[11px]">
          {duplicateConfirm.matches.slice(0, 3).map((m) => {
            const nameA = accountNameMap.get(m.entry.code) ?? m.entry.code;
            const nameB = m.counterpart
              ? accountNameMap.get(m.counterpart.code) ?? m.counterpart.code
              : '';
            const amt = m.entry.deposit > 0 ? m.entry.deposit : m.entry.withdraw;
            return (
              <div key={m.entry.id} className="flex items-center justify-between gap-2 tabular-nums">
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    {m.entry.year}.{pad2(m.entry.month)}.{pad2(m.entry.day)} ·{' '}
                    {m.counterpart
                      ? `${nameA} ${m.isReverseTransfer ? '↔' : '→'} ${nameB}`
                      : nameA}
                  </div>
                  <div className="text-[#8e8e93] dark:text-[#98989d] truncate">
                    {m.entry.desc}
                    {m.isReverseTransfer ? ' (역방향 이체)' : ''}
                  </div>
                </div>
                <span className="font-bold shrink-0">{formatKrw(amt)}</span>
              </div>
            );
          })}
          {duplicateConfirm.matches.length > 3 && (
            <div className="text-[10px] text-[#8e8e93] text-right">
              외 {duplicateConfirm.matches.length - 3}건 더 있음
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDuplicateConfirm(null)}
            className="py-2.5 md:py-2 rounded-xl md:rounded-lg bg-[#f2f2f7] md:bg-white dark:bg-[#2c2c2e] border border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#38383a] text-xs font-semibold cursor-pointer hover:bg-[#e8e8e4] dark:hover:bg-[#3a3a3c]"
          >
            아니오
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setDuplicateConfirm(null);
              void handleSubmit(true);
            }}
            className="py-2.5 md:py-2 rounded-xl md:rounded-lg bg-[#007aff] md:bg-[#37352f] dark:bg-[#0a84ff] md:dark:bg-[#e6e6e4] text-white md:dark:text-[#191919] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            예, 등록
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const editingAmount = editingEntry
    ? editingEntry.deposit > 0
      ? editingEntry.deposit
      : editingEntry.withdraw
    : 0;
  const editingAccountLabel = editingEntry
    ? editingEntry.transferGroupId && counterpartEntry
      ? editingEntry.withdraw > 0
        ? `${accountNameMap.get(editingEntry.code) ?? editingEntry.code} → ${accountNameMap.get(counterpartEntry.code) ?? counterpartEntry.code}`
        : `${accountNameMap.get(counterpartEntry.code) ?? counterpartEntry.code} → ${accountNameMap.get(editingEntry.code) ?? editingEntry.code}`
      : accountNameMap.get(editingEntry.code) ?? editingEntry.code
    : '';

  const deleteDialog =
    deleteConfirmOpen && editingEntry ? (
      <div
        className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-5"
        role="alertdialog"
        aria-modal="true"
        aria-label="삭제 확인"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !submitting) setDeleteConfirmOpen(false);
        }}
      >
        <div className="w-full max-w-sm rounded-2xl md:rounded-xl bg-white dark:bg-[#1c1c1e] md:dark:bg-[#252525] border border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#38383a] shadow-2xl p-5 space-y-4 text-[#1c1c1e] md:text-[#37352f] dark:text-[#f2f2f7]">
          <div className="space-y-1">
            <h3 className="text-sm font-bold">내역 삭제 확인</h3>
            <p className="text-xs text-[#636366] md:text-[#787774] dark:text-[#aeaeb2] leading-relaxed">
              정말 이 내역을 삭제하시겠습니까?
              {editingEntry.transferGroupId && counterpartEntry && (
                <span className="block mt-0.5 text-[#c92a2a] dark:text-[#ff8787]">
                  이체 거래는 출금·입금 2건이 함께 삭제됩니다.
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl md:rounded-lg bg-[#f2f2f7] md:bg-[#f7f7f5] dark:bg-[#2c2c2e] p-3 flex items-center justify-between gap-2 text-xs tabular-nums">
            <div className="min-w-0">
              <div className="font-semibold truncate">
                {editingEntry.year}.{pad2(editingEntry.month)}.{pad2(editingEntry.day)} ·{' '}
                {editingAccountLabel}
              </div>
              <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate mt-0.5">
                {editingEntry.desc}
              </div>
            </div>
            <span className="font-bold shrink-0">{formatKrw(editingAmount)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDeleteConfirmOpen(false)}
              className="py-2.5 md:py-2 rounded-xl md:rounded-lg bg-[#f2f2f7] md:bg-white dark:bg-[#2c2c2e] border border-[#e5e5ea] md:border-[#e3e3e0] dark:border-[#38383a] text-xs font-semibold cursor-pointer hover:bg-[#e8e8e4] dark:hover:bg-[#3a3a3c] disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDelete()}
              className="py-2.5 md:py-2 rounded-xl md:rounded-lg bg-[#e03131] md:bg-[#c92a2a] text-white text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? '삭제 중...' : '예, 삭제'}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // --------------------------------------------------------------------------
  // PC 전용: 크기 고정(700x568) 2열 노션 다이얼로그
  // --------------------------------------------------------------------------
  if (isDesktop) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="가계부 입력"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !duplicateConfirm && !deleteConfirmOpen) onClose();
        }}
      >
        {duplicateDialog}
        {deleteDialog}
        <div className="w-[700px] max-w-[92vw] h-[568px] max-h-[90vh] bg-white dark:bg-[#202020] rounded-xl border border-[#e3e3e0] dark:border-[#333333] shadow-2xl flex flex-col overflow-visible text-[#37352f] dark:text-[#e6e6e4]">
          {/* 깔끔한 고정 상단 헤더 (거래 구분 탭은 아래 입력 영역으로 이동) */}
          <header className="px-5 py-3 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#242424] rounded-t-xl flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold tracking-tight">가계부 입력</h2>
              <span className="px-1.5 py-0.5 rounded bg-[#efefec] dark:bg-[#333333] text-[10px] font-medium text-[#787774] dark:text-[#9b9a97]">
                {isEdit ? '수정' : '신규'}
              </span>
            </div>

            <button
              type="button"
              aria-label="닫기"
              onClick={onClose}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#787774] hover:bg-[#efefec] dark:hover:bg-[#333333] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          {/* 고정 2열 본문 */}
          <div className="flex-1 min-h-0 grid grid-cols-[268px_1fr] divide-x divide-[#e8e8e5] dark:divide-[#2f2f2f]">
            {/* 좌측: YYYYMMDD 숫자 입력 + 항상 보이는 6행 고정 미니 달력 */}
            <div className="p-4 flex flex-col bg-[#fbfbfa] dark:bg-[#1d1d1d]">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="pc-entry-date"
                  className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]"
                >
                  날짜 (YYYYMMDD)
                </label>
                <button
                  type="button"
                  onClick={handlePickToday}
                  className="text-[11px] font-medium text-[#5a5854] dark:text-[#b8b8b5] hover:text-[#37352f] dark:hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  오늘
                </button>
              </div>

              <input
                ref={dateInputRef}
                id="pc-entry-date"
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={dateText}
                placeholder="예: 20270101 / 2027-01-01"
                aria-invalid={showDateError}
                onChange={(e) => handleDateTextChange(e.target.value)}
                onMouseDown={(e) => {
                  datePointerDownPosRef.current = { x: e.clientX, y: e.clientY };
                  if (document.activeElement !== e.currentTarget) {
                    dateSelectAllOnMouseUpRef.current = true;
                  }
                }}
                onFocus={(e) => e.currentTarget.select()}
                onMouseUp={(e) => {
                  const down = datePointerDownPosRef.current;
                  const isClick =
                    !down ||
                    (Math.abs(e.clientX - down.x) < 4 && Math.abs(e.clientY - down.y) < 4);
                  if (dateSelectAllOnMouseUpRef.current || isClick) {
                    e.preventDefault();
                    e.currentTarget.select();
                    dateSelectAllOnMouseUpRef.current = false;
                  }
                }}
                onClick={(e) => {
                  const down = datePointerDownPosRef.current;
                  datePointerDownPosRef.current = null;
                  const isClick =
                    !down ||
                    (Math.abs(e.clientX - down.x) < 4 && Math.abs(e.clientY - down.y) < 4);
                  if (isClick) {
                    e.currentTarget.select();
                  }
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  e.currentTarget.select();
                }}
                onBlur={() => setDateTouched(true)}
                onKeyDown={(e) =>
                  focusOnEnter(e, () => {
                    if (!dateValidation.valid) {
                      setDateTouched(true);
                      setErrorMsg(dateValidation.message);
                      return;
                    }
                    focusAfterEnter(amountInputRef.current);
                  })
                }
                className={`w-full px-3 py-2 rounded-lg border text-[13px] font-medium tabular-nums bg-white dark:bg-[#2a2a2a] outline-none transition ${
                  showDateError
                    ? 'border-[#e03131] focus:ring-1 focus:ring-[#e03131]/30'
                    : 'border-[#e3e3e0] dark:border-[#383838] focus:border-[#37352f] dark:focus:border-[#9b9a97]'
                }`}
              />

              <div className="min-h-5 mt-1 flex items-center text-[11px] leading-snug tabular-nums">
                {parsedDate ? (
                  <span className="text-[#5a5854] dark:text-[#b8b8b5]">
                    {parsedDate.iso} ({getDayOfWeekShort(parsedDate.year, parsedDate.month, parsedDate.day)})
                  </span>
                ) : showDateError && !dateValidation.valid ? (
                  <span className="text-[#c92a2a] dark:text-[#ff8787]">
                    {dateValidation.message}
                  </span>
                ) : null}
              </div>

              {/* 미니 달력 (항상 6행 × 7열 = 42칸 고정 높이) */}
              <div className="mt-2 pt-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f] flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <button
                    type="button"
                    aria-label="이전 달"
                    onClick={() => {
                      if (pickerMonth === 1) {
                        setPickerYear((y) => y - 1);
                        setPickerMonth(12);
                      } else {
                        setPickerMonth((m) => m - 1);
                      }
                    }}
                    className="w-6 h-6 rounded flex items-center justify-center text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="w-24 text-center text-xs font-semibold tabular-nums whitespace-nowrap">
                    {pickerYear}년 {pad2(pickerMonth)}월
                  </span>
                  <button
                    type="button"
                    aria-label="다음 달"
                    onClick={() => {
                      if (pickerMonth === 12) {
                        setPickerYear((y) => y + 1);
                        setPickerMonth(1);
                      } else {
                        setPickerMonth((m) => m + 1);
                      }
                    }}
                    className="w-6 h-6 rounded flex items-center justify-center text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-y-0.5 text-center">
                  {['일', '월', '화', '수', '목', '금', '토'].map((dw, idx) => (
                    <div
                      key={dw}
                      className={`text-[10px] font-medium h-6 flex items-center justify-center ${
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
                  {Array.from({ length: firstDow }).map((_, idx) => (
                    <div key={`lead-${idx}`} className="h-8" />
                  ))}
                  {Array.from({ length: daysInPickerMonth }, (_, idx) => idx + 1).map((d) => {
                    const isSelected =
                      parsedDate?.year === pickerYear &&
                      parsedDate?.month === pickerMonth &&
                      parsedDate?.day === d;
                    const dow = (firstDow + d - 1) % 7;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => applyDate(pickerYear, pickerMonth, d)}
                        className={`h-8 w-full rounded-md text-xs font-medium tabular-nums cursor-pointer transition ${
                          isSelected
                            ? 'bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-semibold'
                            : dow === 0
                              ? 'text-[#c92a2a] dark:text-[#ff8787] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f]'
                              : dow === 6
                                ? 'text-[#1c7ed6] dark:text-[#74c0fc] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f]'
                                : 'text-[#37352f] dark:text-[#e6e6e4] hover:bg-[#efefec] dark:hover:bg-[#2f2f2f]'
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                  {Array.from({ length: Math.max(0, trailingCells) }).map((_, idx) => (
                    <div key={`trail-${idx}`} className="h-8" />
                  ))}
                </div>
              </div>
            </div>

            {/* 우측: 거래 구분 + 키보드 입력 폼 (숫자 키패드 없음) */}
            <div className="p-5 flex flex-col justify-between overflow-visible">
              <div className="space-y-3.5">
                {/* 거래 구분 (헤더에서 입력 영역 상단으로 이동) */}
                <div>
                  <div className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] mb-1">
                    거래 구분
                  </div>
                  <div className="grid grid-cols-3 bg-[#efefec] dark:bg-[#2f2f2f] p-0.5 rounded-lg text-xs font-medium">
                    {(
                      [
                        ['deposit', '입금'],
                        ['withdraw', '출금'],
                        ['transfer', '이체'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => switchMode(value)}
                        className={`py-1.5 rounded-md transition cursor-pointer ${
                          mode === value
                            ? 'bg-white dark:bg-[#424242] text-[#37352f] dark:text-white font-semibold shadow-2xs'
                            : 'text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-[#e6e6e4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 금액 (키보드 전용 + 간단 수식 지원) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="pc-entry-amount"
                      className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]"
                    >
                      금액 (원)
                    </label>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      ref={amountInputRef}
                      id="pc-entry-amount"
                      type="text"
                      inputMode="numeric"
                      value={pcAmountText}
                      placeholder="0"
                      onChange={(e) => handlePcAmountChange(e.target.value)}
                      onBlur={handlePcAmountBlur}
                      onKeyDown={(e) =>
                        focusOnEnter(e, () => {
                          if (pcAmountInfo.isExpression) {
                            setPcAmountText(
                              pcAmountInfo.evaluated > 0 ? formatNumber(pcAmountInfo.evaluated) : '',
                            );
                          }
                          focusAfterEnter(
                            mode === 'transfer'
                              ? fromAccountRef.current
                              : singleAccountRef.current,
                          );
                        })
                      }
                      className={`w-full pl-3 pr-9 py-2 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-right text-xl font-bold tabular-nums outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97] transition ${
                        mode === 'deposit'
                          ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
                          : mode === 'withdraw'
                            ? 'text-[#c92a2a] dark:text-[#ff8787]'
                            : 'text-[#37352f] dark:text-white'
                      }`}
                    />
                    <span className="absolute right-3 text-xs font-medium text-[#787774] dark:text-[#9b9a97] pointer-events-none">
                      원
                    </span>
                  </div>
                  <div className="h-4 mt-0.5 text-right text-[11px] text-[#787774] dark:text-[#9b9a97] tabular-nums">
                    {pcAmountInfo.isExpression ? `= ${formatKrw(pcAmountInfo.evaluated)}` : ''}
                  </div>
                </div>

                {/* 통장 선택 (커스텀 노션 드롭다운 · 중복 선택 방지) */}
                {mode === 'transfer' ? (
                  <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-end">
                    <AccountSelect
                      label="보내는 통장"
                      buttonRef={fromAccountRef}
                      value={fromCode}
                      options={activeCodes}
                      disabledCodes={[toCode]}
                      selectFirstOnOpen={!isEdit}
                      onChange={(next) => {
                        setFromCode(next);
                        setErrorMsg('');
                      }}
                      onEnterAdvance={() => focusAfterEnter(toAccountRef.current)}
                    />
                    <button
                      type="button"
                      aria-label="보내는 통장과 받는 통장 바꾸기"
                      title="보내는/받는 통장 바꾸기"
                      onClick={() => {
                        setFromCode(toCode);
                        setToCode(fromCode);
                        setErrorMsg('');
                      }}
                      className="h-[38px] w-8 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-[#f7f7f5] dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] flex items-center justify-center text-[#5a5854] dark:text-[#b8b8b5] cursor-pointer transition"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                    <AccountSelect
                      label="받는 통장"
                      buttonRef={toAccountRef}
                      value={toCode}
                      options={activeCodes}
                      disabledCodes={[fromCode]}
                      selectFirstOnOpen={!isEdit}
                      align="right"
                      onChange={(next) => {
                        setToCode(next);
                        setErrorMsg('');
                      }}
                      onEnterAdvance={() => focusAfterEnter(descInputRef.current)}
                    />
                  </div>
                ) : (
                  <AccountSelect
                    label="자산(통장)"
                    buttonRef={singleAccountRef}
                    value={code}
                    options={activeCodes}
                    selectFirstOnOpen={!isEdit}
                    onChange={(next) => {
                      setCode(next);
                      setErrorMsg('');
                    }}
                    onEnterAdvance={() => focusAfterEnter(descInputRef.current)}
                  />
                )}

                {/* 내용 */}
                <div>
                  <label
                    htmlFor="pc-entry-desc"
                    className="block text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] mb-1"
                  >
                    내용
                  </label>
                  <input
                    ref={descInputRef}
                    id="pc-entry-desc"
                    type="text"
                    value={desc}
                    placeholder="예: 마트 장보기, 월급 입금"
                    onChange={(e) => {
                      setDesc(e.target.value);
                      setErrorMsg('');
                    }}
                    onKeyDown={(e) => focusOnEnter(e, () => focusAfterEnter(memoInputRef.current))}
                    className="w-full px-3 py-2 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-[13px] outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                  />
                </div>

                {/* 비고 */}
                <div>
                  <label
                    htmlFor="pc-entry-memo"
                    className="block text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] mb-1"
                  >
                    비고
                  </label>
                  <input
                    ref={memoInputRef}
                    id="pc-entry-memo"
                    type="text"
                    value={memo}
                    placeholder="선택 입력"
                    onChange={(e) => setMemo(e.target.value)}
                    onKeyDown={(e) => focusOnEnter(e, () => focusAfterEnter(saveBtnRef.current))}
                    className="w-full px-3 py-2 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] text-[13px] outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
                  />
                </div>
              </div>

              {/* 고정 높이 피드백 영역 */}
              <div className="h-8 flex items-center mt-2">
                {errorMsg ? (
                  <div className="w-full rounded-md bg-[#fff5f5] dark:bg-[#3a1f1f] border border-[#f5c2c0] dark:border-[#632f2f] px-3 py-1.5 text-xs font-medium text-[#c92a2a] dark:text-[#ff8787] truncate">
                    {errorMsg}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* 고정 하단 푸터 */}
          <footer className="px-5 py-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f] bg-[#fbfbfa] dark:bg-[#242424] rounded-b-xl flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              {isEdit && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#f5c2c0] dark:border-[#632f2f] bg-[#fff5f5] dark:bg-[#3a1f1f] hover:bg-[#ffe3e3] dark:hover:bg-[#4a2626] text-[#c92a2a] dark:text-[#ff8787] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  삭제
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="w-16 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2b2b2b] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-medium cursor-pointer"
              >
                닫기
              </button>
              <button
                ref={saveBtnRef}
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="min-w-[72px] px-4 py-1.5 rounded-lg bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] hover:opacity-90 text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-[#37352f] dark:focus:ring-[#e6e6e4]"
              >
                {submitting ? '저장 중...' : '저장'}
              </button>
            </div>
          </footer>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // 모바일 전용: 기존 iOS 스타일 풀스크린 시트
  // --------------------------------------------------------------------------
  return (
    <div
      className="fixed inset-0 z-50 bg-[#f2f2f7] dark:bg-black flex items-stretch justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="가계부 입력"
    >
      {duplicateDialog}
      {deleteDialog}
      <div className="w-full h-full pt-[var(--ios-top-edge,0px)] bg-[#f2f2f7] dark:bg-[#141416] flex flex-col overflow-hidden">
        {/* 상단 헤더 */}
        <header className="bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#2c2c2e] px-4 py-3.5 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-[#007aff] dark:text-[#0a84ff] w-14 text-left cursor-pointer"
          >
            닫기
          </button>
          <h2 className="text-base font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">가계부 입력</h2>
          <span className="w-14 text-right text-xs font-medium text-[#8e8e93] dark:text-[#98989d]">
            {isEdit ? '수정' : '신규'}
          </span>
        </header>

        {/* 본문 입력 영역 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* 입금 | 출금 | 이체 세그먼트 */}
          <div className="grid grid-cols-3 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-xs font-semibold">
            {(
              [
                ['deposit', '입금'],
                ['withdraw', '출금'],
                ['transfer', '이체'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                className={`py-2 rounded-[10px] transition cursor-pointer ${
                  mode === value
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#ff3b30]/10 border border-[#ff3b30]/30 px-3.5 py-2.5 text-xs font-medium text-[#ff3b30] dark:text-[#ff6961]">
              {errorMsg}
            </div>
          )}

          {/* 그룹 폼 카드 */}
          <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-visible shadow-2xs text-sm">
            {/* 날짜 행 */}
            <button
              type="button"
              onClick={() => setActivePicker((prev) => (prev === 'date' ? 'none' : 'date'))}
              className={`w-full px-4 py-3.5 rounded-t-2xl flex items-center justify-between text-left cursor-pointer transition ${
                activePicker === 'date'
                  ? 'bg-[#f2f2f7] dark:bg-[#2c2c2e]'
                  : 'bg-white dark:bg-[#1c1c1e]'
              }`}
            >
              <span className="text-[#636366] dark:text-[#98989d] font-medium">날짜</span>
              <span
                className={`font-semibold tabular-nums ${
                  activePicker === 'date'
                    ? 'text-[#007aff] dark:text-[#0a84ff] underline underline-offset-4'
                    : 'text-[#1c1c1e] dark:text-[#f2f2f7]'
                }`}
              >
                {formatInputDateLabel(year, month, day)}
              </span>
            </button>

            {/* 금액 행 */}
            <button
              type="button"
              onClick={() => setActivePicker((prev) => (prev === 'amount' ? 'none' : 'amount'))}
              className={`w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer transition ${
                activePicker === 'amount'
                  ? 'bg-[#f2f2f7] dark:bg-[#2c2c2e]'
                  : 'bg-white dark:bg-[#1c1c1e]'
              }`}
            >
              <span className="text-[#636366] dark:text-[#98989d] font-medium">금액</span>
              <div className="text-right">
                <div
                  className={`text-base font-bold tabular-nums ${
                    evaluatedAmount > 0
                      ? mode === 'deposit'
                        ? 'text-[#007aff] dark:text-[#409cff]'
                        : mode === 'withdraw'
                          ? 'text-[#ff3b30] dark:text-[#ff6961]'
                          : 'text-[#1c1c1e] dark:text-[#f2f2f7]'
                      : 'text-[#aeaeb2] dark:text-[#636366]'
                  }`}
                >
                  {evaluatedAmount > 0 ? formatKrw(evaluatedAmount) : '금액 입력'}
                </div>
                {/[+\-×÷]/.test(calcExpr) && (
                  <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] font-mono">
                    {calcExpr}
                  </div>
                )}
              </div>
            </button>

            {/* 자산(통장) — 커스텀 AccountSelect + 중복 선택 방지 */}
            {mode === 'transfer' ? (
              <>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                    보내는 통장
                  </span>
                  <AccountSelect
                    compact
                    align="right"
                    ariaLabel="보내는 통장"
                    value={fromCode}
                    options={activeCodes}
                    disabledCodes={[toCode]}
                    selectFirstOnOpen={!isEdit}
                    onChange={(next) => {
                      setFromCode(next);
                      setErrorMsg('');
                    }}
                    onOpenChange={(isOpen) => {
                      if (isOpen) setActivePicker('none');
                    }}
                  />
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                    받는 통장
                  </span>
                  <AccountSelect
                    compact
                    align="right"
                    ariaLabel="받는 통장"
                    value={toCode}
                    options={activeCodes}
                    disabledCodes={[fromCode]}
                    selectFirstOnOpen={!isEdit}
                    onChange={(next) => {
                      setToCode(next);
                      setErrorMsg('');
                    }}
                    onOpenChange={(isOpen) => {
                      if (isOpen) setActivePicker('none');
                    }}
                  />
                </div>
              </>
            ) : (
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                  자산(통장)
                </span>
                <AccountSelect
                  compact
                  align="right"
                  ariaLabel="자산(통장)"
                  value={code}
                  options={activeCodes}
                  selectFirstOnOpen={!isEdit}
                  onChange={(next) => {
                    setCode(next);
                    setErrorMsg('');
                  }}
                  onOpenChange={(isOpen) => {
                    if (isOpen) setActivePicker('none');
                  }}
                />
              </div>
            )}

            {/* 내용 */}
            <label className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">내용</span>
              <input
                type="text"
                value={desc}
                placeholder="예: 마트 장보기"
                onChange={(e) => setDesc(e.target.value)}
                onFocus={() => setActivePicker('none')}
                className="flex-1 text-right text-[16px] text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] bg-transparent outline-none"
              />
            </label>

            {/* 비고 */}
            <label className="px-4 py-3.5 rounded-b-2xl flex items-center justify-between gap-3">
              <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">비고</span>
              <input
                type="text"
                value={memo}
                placeholder="선택 입력"
                onChange={(e) => setMemo(e.target.value)}
                onFocus={() => setActivePicker('none')}
                className="flex-1 text-right text-[16px] text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] bg-transparent outline-none"
              />
            </label>
          </div>

          {/* 하단 버튼 */}
          <div className="flex gap-2.5 pt-1">
            {isEdit && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDeleteConfirmOpen(true)}
                className="flex-1 py-3.5 rounded-2xl bg-[#ff3b30] text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
              >
                삭제
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className={`${
                isEdit ? 'flex-[2]' : 'w-full'
              } py-3.5 rounded-2xl bg-[#007aff] dark:bg-[#0a84ff] text-white font-semibold text-sm cursor-pointer disabled:opacity-50`}
            >
              저장
            </button>
          </div>
        </div>

        {/* 하단 인라인 달력 피커 */}
        {activePicker === 'date' && (
          <div className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] shrink-0 pb-[max(32px,calc(22px+env(safe-area-inset-bottom)))]">
            <div className="px-4 py-2.5 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#e5e5ea] dark:border-[#38383a] flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">날짜</span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handlePickToday}
                  className="font-semibold text-[#007aff] dark:text-[#0a84ff] cursor-pointer"
                >
                  오늘
                </button>
                <button
                  type="button"
                  aria-label="날짜 선택 닫기"
                  onClick={() => setActivePicker('none')}
                  className="text-[#636366] dark:text-[#98989d] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-4 py-2 flex items-center justify-between text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
              <button
                type="button"
                aria-label="이전 달"
                onClick={() => {
                  if (pickerMonth === 1) {
                    setPickerYear((y) => y - 1);
                    setPickerMonth(12);
                  } else {
                    setPickerMonth((m) => m - 1);
                  }
                }}
                className="p-1 text-[#007aff] dark:text-[#0a84ff] cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span>
                {pickerYear}년 {pad2(pickerMonth)}월
              </span>
              <button
                type="button"
                aria-label="다음 달"
                onClick={() => {
                  if (pickerMonth === 12) {
                    setPickerYear((y) => y + 1);
                    setPickerMonth(1);
                  } else {
                    setPickerMonth((m) => m + 1);
                  }
                }}
                className="p-1 text-[#007aff] dark:text-[#0a84ff] cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-0.5 px-3 pb-3 text-center">
              {['일', '월', '화', '수', '목', '금', '토'].map((dw, idx) => (
                <div
                  key={dw}
                  className={`text-[11px] font-medium py-1 ${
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
                <div key={`empty-${idx}`} />
              ))}
              {Array.from({ length: daysInPickerMonth }, (_, idx) => idx + 1).map((d) => {
                const isSelected = year === pickerYear && month === pickerMonth && day === d;
                const dow = (firstDow + d - 1) % 7;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      applyDate(pickerYear, pickerMonth, d);
                      setActivePicker('amount');
                    }}
                    className={`h-9 rounded-xl text-sm font-semibold tabular-nums cursor-pointer transition ${
                      isSelected
                        ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                        : dow === 0
                          ? 'text-[#ff3b30] dark:text-[#ff453a] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e]'
                          : dow === 6
                            ? 'text-[#007aff] dark:text-[#0a84ff] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e]'
                            : 'text-[#1c1c1e] dark:text-[#f2f2f7] hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 하단 계산기 키패드 (모바일 전용 · 아이폰 하단 네비게이션바 여백 확보) */}
        {activePicker === 'amount' && (
          <div className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] shrink-0 pb-[max(32px,calc(22px+env(safe-area-inset-bottom)))]">
            <div className="px-4 py-2 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#e5e5ea] dark:border-[#38383a] flex items-center justify-between text-xs">
              <span className="font-semibold text-[#636366] dark:text-[#98989d]">
                금액:{' '}
                <span className="font-mono text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {calcExpr || '0'}
                </span>
              </span>
              <button
                type="button"
                aria-label="키패드 닫기"
                onClick={() => setActivePicker('none')}
                className="text-[#636366] dark:text-[#98989d] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-px bg-[#d1d1d6] dark:bg-[#38383a]">
              {CALC_KEYS.map((key) => (
                <button
                  key={key.label}
                  type="button"
                  onClick={() => handleCalcKey(key.label, key.kind)}
                  className={`h-12 text-base font-semibold flex items-center justify-center cursor-pointer active:opacity-75 ${
                    key.kind === 'ok'
                      ? 'bg-[#ff5a4f] text-white font-bold'
                      : key.kind === 'op' || key.kind === 'eq' || key.kind === 'back'
                        ? 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#1c1c1e] dark:text-[#f2f2f7]'
                        : 'bg-white dark:bg-[#1c1c1e] text-[#1c1c1e] dark:text-[#f2f2f7]'
                  }`}
                >
                  {key.kind === 'back' ? <Delete className="w-5 h-5" /> : key.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
