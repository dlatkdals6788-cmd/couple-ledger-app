import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Delete, X } from 'lucide-react';
import { evalCalcExpression } from '../domain/calculations';
import type {
  AccountCode,
  CodeMasterItem,
  EntryDraft,
  EntryMode,
  JournalEntry,
} from '../types/ledger';
import { formatInputDateLabel, formatKrw, pad2 } from '../utils/format';

interface EntryModalProps {
  open: boolean;
  codeMaster: readonly CodeMasterItem[];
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
 * ⑤ 가계부 입력 모달 (100% 불투명 풀스크린/모달 · 신규/수정/삭제의 유일한 창구)
 */
export function EntryModal({
  open,
  codeMaster,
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
  const [mode, setMode] = useState<EntryMode>('withdraw');
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [day, setDay] = useState(defaultDay);
  const [pickerYear, setPickerYear] = useState(defaultYear);
  const [pickerMonth, setPickerMonth] = useState(defaultMonth);
  const [activePicker, setActivePicker] = useState<ActivePicker>('amount');
  const [calcExpr, setCalcExpr] = useState('');
  const [code, setCode] = useState<AccountCode>('C');
  const [fromCode, setFromCode] = useState<AccountCode>('A');
  const [toCode, setToCode] = useState<AccountCode>('B');
  const [desc, setDesc] = useState('');
  const [memo, setMemo] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isEdit = Boolean(editingEntry);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setSubmitting(false);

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
      setPickerYear(editingEntry.year);
      setPickerMonth(editingEntry.month);
      setActivePicker('none');
      setCalcExpr(String(amt));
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
      setPickerYear(defaultYear);
      setPickerMonth(defaultMonth);
      setActivePicker('amount');
      const enabledCodes = codeMaster.filter((c) => c.active !== false);
      const fallbackCode = enabledCodes[0]?.code ?? codeMaster[0]?.code ?? 'C';
      const preferredCode =
        defaultAccountCode && enabledCodes.some((c) => c.code === defaultAccountCode)
          ? defaultAccountCode
          : fallbackCode;
      const initialFrom = enabledCodes[0]?.code ?? codeMaster[0]?.code ?? 'A';
      const initialTo =
        enabledCodes[1]?.code ?? enabledCodes[0]?.code ?? codeMaster[1]?.code ?? initialFrom;

      setCalcExpr('');
      setCode(preferredCode);
      setFromCode(initialFrom);
      setToCode(initialTo);
      setDesc('');
      setMemo('');
    }
  }, [open, editingEntry, counterpartEntry, defaultYear, defaultMonth, defaultDay, defaultAccountCode, codeMaster]);

  if (!open) return null;

  const activeCodes = codeMaster.filter(
    (c) => c.active !== false || c.code === code || c.code === fromCode || c.code === toCode,
  );
  const evaluatedAmount = evalCalcExpression(calcExpr);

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
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    setYear(y);
    setMonth(m);
    setDay(d);
    setPickerYear(y);
    setPickerMonth(m);
    setActivePicker('none');
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (evaluatedAmount <= 0) {
      setErrorMsg('금액을 0원보다 크게 입력해 주세요.');
      setActivePicker('amount');
      return;
    }
    if (!desc.trim()) {
      setErrorMsg('내용을 입력해 주세요.');
      setActivePicker('none');
      return;
    }
    if (mode === 'transfer' && fromCode === toCode) {
      setErrorMsg('보내는 통장과 받는 통장은 서로 달라야 합니다.');
      return;
    }

    const maxDayInMonth = new Date(year, month, 0).getDate();
    const safeDay = Math.max(1, Math.min(day, maxDayInMonth));

    setSubmitting(true);
    try {
      await onSave(
        {
          mode,
          year,
          month,
          day: safeDay,
          code,
          fromCode,
          toCode,
          amount: evaluatedAmount,
          desc: desc.trim(),
          memo: memo.trim(),
        },
        editingEntry,
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '저장 중 문제가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEntry) return;
    setSubmitting(true);
    try {
      await onDelete(editingEntry);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '삭제 중 문제가 발생했습니다.');
      setSubmitting(false);
    }
  };

  const firstDow = new Date(pickerYear, pickerMonth - 1, 1).getDay();
  const daysInPickerMonth = new Date(pickerYear, pickerMonth, 0).getDate();

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f2f2f7] dark:bg-black md:bg-black/50 flex items-stretch md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="가계부 입력"
    >
      {/* 100% 불투명 모달 컨테이너 */}
      <div className="w-full h-full pt-[var(--ios-top-edge,0px)] md:pt-0 md:h-auto md:max-h-[90vh] md:max-w-md bg-[#f2f2f7] dark:bg-[#141416] md:rounded-3xl md:border md:border-[#d1d1d6] dark:md:border-[#38383a] md:shadow-2xl flex flex-col overflow-hidden">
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
                onClick={() => {
                  setMode(value);
                  setErrorMsg('');
                }}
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
          <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs text-sm">
            {/* 날짜 행 */}
            <button
              type="button"
              onClick={() => setActivePicker((prev) => (prev === 'date' ? 'none' : 'date'))}
              className={`w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer transition ${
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

            {/* 자산(통장) */}
            {mode === 'transfer' ? (
              <>
                <label className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                    보내는 통장
                  </span>
                  <select
                    value={fromCode}
                    onChange={(e) => setFromCode(e.target.value)}
                    onFocus={() => setActivePicker('none')}
                    className="text-right text-[16px] font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] bg-transparent outline-none cursor-pointer"
                  >
                    {activeCodes.map((a) => (
                      <option key={a.code} value={a.code} className="dark:bg-[#1c1c1e]">
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                    받는 통장
                  </span>
                  <select
                    value={toCode}
                    onChange={(e) => setToCode(e.target.value)}
                    onFocus={() => setActivePicker('none')}
                    className="text-right text-[16px] font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] bg-transparent outline-none cursor-pointer"
                  >
                    {activeCodes.map((a) => (
                      <option key={a.code} value={a.code} className="dark:bg-[#1c1c1e]">
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <label className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-[#636366] dark:text-[#98989d] font-medium shrink-0">
                  자산(통장)
                </span>
                <select
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  onFocus={() => setActivePicker('none')}
                  className="text-right text-[16px] font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] bg-transparent outline-none cursor-pointer"
                >
                  {activeCodes.map((a) => (
                    <option key={a.code} value={a.code} className="dark:bg-[#1c1c1e]">
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </label>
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
            <label className="px-4 py-3.5 flex items-center justify-between gap-3">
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

          {isEdit && editingEntry?.transferGroupId && (
            <p className="text-xs text-[#8e8e93] dark:text-[#98989d] px-1">
              ※ 이체 내역을 수정·삭제하면 연결된 상대 통장 거래(2줄)도 함께 반영됩니다.
            </p>
          )}

          {/* 하단 버튼 */}
          <div className="flex gap-2.5 pt-1">
            {isEdit && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDelete()}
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
          <div className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] shrink-0">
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
                      setYear(pickerYear);
                      setMonth(pickerMonth);
                      setDay(d);
                      setActivePicker('none');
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

        {/* 하단 계산기 키패드 */}
        {activePicker === 'amount' && (
          <div className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] shrink-0">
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
