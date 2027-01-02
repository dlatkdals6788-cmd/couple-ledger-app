import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { AccountCode, CodeMasterItem } from '../types/ledger';

interface AccountSelectProps {
  label?: string;
  value: AccountCode;
  options: readonly CodeMasterItem[];
  disabledCodes?: readonly AccountCode[];
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onChange: (code: AccountCode) => void;
  onOpenChange?: (open: boolean) => void;
  onEnterAdvance?: () => void;
  /** 신규 입력 등 열었을 때 맨 위(선택 가능한 첫 항목)에 하이라이트 표시 */
  selectFirstOnOpen?: boolean;
  compact?: boolean;
  align?: 'left' | 'right';
  ariaLabel?: string;
}

/**
 * 커스텀 통장 선택 드롭다운 (기본 브라우저 <select> 대체)
 * - 키보드 지원: ↑/↓ 이동, Home/End, Enter 선택 후 다음 칸 이동, Esc/Tab 닫기
 * - 신규 모드: 맨 위 선택 가능 항목이 기본 강조됨
 * - 모바일(compact): 한 줄 압축 + 화면 하단 여유 계산으로 가급적 스크롤 없이 표시
 */
export function AccountSelect({
  label,
  value,
  options,
  disabledCodes,
  buttonRef,
  onChange,
  onOpenChange,
  onEnterAdvance,
  selectFirstOnOpen = false,
  compact = false,
  align = 'left',
  ariaLabel,
}: AccountSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [placement, setPlacement] = useState<{ openUpward: boolean; maxHeight: number }>({
    openUpward: false,
    maxHeight: 420,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const localBtnRef = useRef<HTMLButtonElement>(null);

  const selected = options.find((opt) => opt.code === value);

  const isDisabledOpt = (opt: CodeMasterItem) =>
    Boolean(opt.code !== value && disabledCodes?.includes(opt.code));

  const findFirstSelectableIndex = (ignoreCurrentValue = false) => {
    const idx = options.findIndex((opt) =>
      ignoreCurrentValue ? !disabledCodes?.includes(opt.code) : !isDisabledOpt(opt),
    );
    return idx >= 0 ? idx : 0;
  };

  const findInitialHighlightIndex = () => {
    if (selectFirstOnOpen) {
      // 신규 모드: value가 맨 위 선택 가능 항목이면 그대로, 아니어도 맨 위 항목 강조
      return findFirstSelectableIndex(false);
    }
    const currentIdx = options.findIndex((opt) => opt.code === value && !isDisabledOpt(opt));
    return currentIdx >= 0 ? currentIdx : findFirstSelectableIndex(false);
  };

  const computePlacement = () => {
    if (typeof window === 'undefined' || !containerRef.current) {
      return { openUpward: false, maxHeight: 420 };
    }
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 16);
    const spaceAbove = Math.max(0, rect.top - 16);
    const rowHeight = compact ? 38 : 50;
    const neededHeight = options.length * rowHeight + 12;
    const openUpward = spaceBelow < neededHeight && spaceAbove > spaceBelow;
    const available = openUpward ? spaceAbove : spaceBelow;
    // 화면에 들어가는 만큼 최대한 넓게 열어 스크롤을 최소화 (정말 공간이 부족할 때만 스크롤)
    return {
      openUpward,
      maxHeight: Math.max(140, Math.floor(available)),
    };
  };

  const updateOpen = (next: boolean) => {
    if (next) {
      setPlacement(computePlacement());
      setHighlightedIndex(findInitialHighlightIndex());
    }
    setOpen(next);
    onOpenChange?.(next);
  };

  const moveHighlight = (delta: 1 | -1) => {
    if (options.length === 0) return;
    setHighlightedIndex((prev) => {
      for (let step = 1; step <= options.length; step++) {
        const nextIdx = (prev + delta * step + options.length) % options.length;
        if (!isDisabledOpt(options[nextIdx])) {
          return nextIdx;
        }
      }
      return prev;
    });
  };

  const selectAndClose = (opt: CodeMasterItem, advanceAfter: boolean) => {
    if (isDisabledOpt(opt)) return;
    onChange(opt.code);
    updateOpen(false);
    if (advanceAfter && onEnterAdvance) {
      onEnterAdvance();
    } else {
      (buttonRef?.current ?? localBtnRef.current)?.focus();
    }
  };

  // 키보드 이동 시 해당 옵션이 보이지 않을 때만 최소 스크롤
  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[highlightedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        updateOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        updateOpen(false);
        (buttonRef?.current ?? localBtnRef.current)?.focus();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.stopPropagation();
        event.preventDefault();
        moveHighlight(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.stopPropagation();
        event.preventDefault();
        moveHighlight(-1);
        return;
      }
      if (event.key === 'Home') {
        event.stopPropagation();
        event.preventDefault();
        setHighlightedIndex(findFirstSelectableIndex(false));
        return;
      }
      if (event.key === 'End') {
        event.stopPropagation();
        event.preventDefault();
        for (let i = options.length - 1; i >= 0; i--) {
          if (!isDisabledOpt(options[i])) {
            setHighlightedIndex(i);
            break;
          }
        }
        return;
      }
      if (event.key === 'Enter') {
        event.stopPropagation();
        event.preventDefault();
        const target = options[highlightedIndex];
        if (target && !isDisabledOpt(target)) {
          selectAndClose(target, true);
        }
        return;
      }
      if (event.key === 'Tab') {
        updateOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, highlightedIndex, options, value, disabledCodes]);

  const setMergedBtnRef = (node: HTMLButtonElement | null) => {
    localBtnRef.current = node;
    if (buttonRef) {
      (buttonRef as { current: HTMLButtonElement | null }).current = node;
    }
  };

  return (
    <div ref={containerRef} className={`relative ${compact ? 'inline-block' : 'w-full'}`}>
      {label && (
        <div className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] mb-1">
          {label}
        </div>
      )}
      <button
        ref={setMergedBtnRef}
        type="button"
        aria-label={ariaLabel ?? label ?? '통장 선택'}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => updateOpen(!open)}
        onKeyDown={(e) => {
          if (!open && e.key === 'Enter' && onEnterAdvance) {
            e.preventDefault();
            e.stopPropagation();
            onEnterAdvance();
          } else if (!open && (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            updateOpen(true);
          }
        }}
        className={`flex items-center justify-between gap-2 rounded-lg border transition cursor-pointer outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97] focus:ring-1 focus:ring-[#37352f]/15 dark:focus:ring-white/15 ${
          compact
            ? 'px-2.5 py-1.5 border-[#e3e3e0] dark:border-[#383838] bg-[#f7f7f5] dark:bg-[#2a2a2a] hover:bg-[#efefec] dark:hover:bg-[#333333] text-xs font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]'
            : 'w-full px-3 py-2 border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#2a2a2a] hover:bg-[#f7f7f5] dark:hover:bg-[#323232] text-[13px] font-medium text-[#37352f] dark:text-[#e6e6e4]'
        } ${open ? 'border-[#37352f] dark:border-[#9b9a97] ring-1 ring-[#37352f]/15 dark:ring-white/15' : ''}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded bg-[#efefec] dark:bg-[#383838] font-mono text-[11px] font-semibold text-[#5a5854] dark:text-[#d1d1ce] shrink-0">
            {selected?.code ?? value}
          </span>
          <span className="truncate">{selected?.name ?? value}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#787774] dark:text-[#9b9a97] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel ?? label ?? '통장 목록'}
          style={{ maxHeight: `${placement.maxHeight}px` }}
          className={`absolute z-50 overflow-y-auto rounded-xl md:rounded-lg bg-white dark:bg-[#252525] border border-[#e3e3e0] dark:border-[#3a3a3a] shadow-lg py-1 ${
            placement.openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${
            compact
              ? 'min-w-[250px] max-w-[calc(100vw-2.5rem)]'
              : 'min-w-[220px] w-full'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.code === value;
            const isHighlighted = idx === highlightedIndex;
            const isDisabled = isDisabledOpt(opt);
            return (
              <li
                key={opt.code}
                role="option"
                aria-selected={isSelected}
                aria-disabled={isDisabled}
              >
                <button
                  ref={(node) => {
                    optionRefs.current[idx] = node;
                  }}
                  type="button"
                  disabled={isDisabled}
                  onMouseEnter={() => {
                    if (!isDisabled) setHighlightedIndex(idx);
                  }}
                  onClick={() => selectAndClose(opt, false)}
                  className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition ${
                    isDisabled
                      ? 'opacity-40 cursor-not-allowed text-[#787774]'
                      : isHighlighted
                        ? 'bg-[#ececeb] dark:bg-[#4a505b] text-[#1c1c1e] dark:text-white cursor-pointer'
                        : isSelected
                          ? 'bg-[#f8f8f7] dark:bg-[#3d424b] text-[#37352f] dark:text-white cursor-pointer'
                          : 'text-[#37352f] dark:text-[#e6e6e4] hover:bg-[#f8f8f7] dark:hover:bg-[#3d424b] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1 rounded bg-[#efefec] dark:bg-[#3a3a3a] font-mono text-[11px] font-semibold text-[#5a5854] dark:text-[#d1d1ce] shrink-0">
                      {opt.code}
                    </span>
                    {compact ? (
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-[13px] font-medium whitespace-nowrap">
                          {opt.name}
                        </span>
                        {opt.memo && (
                          <span className="text-[10.5px] text-[#787774] dark:text-[#9b9a97] truncate">
                            {opt.memo}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate leading-tight">
                          {opt.name}
                        </div>
                        {opt.memo && (
                          <div className="text-[11px] text-[#787774] dark:text-[#9b9a97] truncate leading-tight mt-0.5">
                            {opt.memo}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {isSelected ? (
                    <Check className="w-3.5 h-3.5 text-[#37352f] dark:text-white shrink-0" />
                  ) : isDisabled ? (
                    <span className="text-[10px] text-[#787774] shrink-0">선택됨</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
