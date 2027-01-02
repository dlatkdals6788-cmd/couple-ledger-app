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
  compact?: boolean;
  align?: 'left' | 'right';
  ariaLabel?: string;
}

/**
 * 노션 스타일 커스텀 통장 선택 드롭다운 (기본 브라우저 <select> 대체)
 * - 바깥 클릭 및 ESC 키로 안전하게 닫힘 (ESC는 상위 모달보다 먼저 소비)
 * - disabledCodes로 중복 통장 선택 방지
 * - 닫힌 상태에서 Enter 시 다음 입력칸 이동 지원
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
  compact = false,
  align = 'left',
  ariaLabel,
}: AccountSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((opt) => opt.code === value);

  const updateOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        updateOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        updateOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${compact ? 'inline-block' : 'w-full'}`}>
      {label && (
        <div className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] mb-1">
          {label}
        </div>
      )}
      <button
        ref={buttonRef}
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
          } else if (!open && (e.key === ' ' || e.key === 'ArrowDown')) {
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
          className={`absolute top-full mt-1.5 z-50 min-w-[220px] w-full max-h-56 overflow-y-auto rounded-lg bg-white dark:bg-[#252525] border border-[#e3e3e0] dark:border-[#3a3a3a] shadow-lg py-1 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((opt) => {
            const isSelected = opt.code === value;
            const isDisabled = Boolean(!isSelected && disabledCodes?.includes(opt.code));
            return (
              <li key={opt.code} role="option" aria-selected={isSelected} aria-disabled={isDisabled}>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    if (isDisabled) return;
                    onChange(opt.code);
                    updateOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition ${
                    isDisabled
                      ? 'opacity-40 cursor-not-allowed text-[#787774]'
                      : isSelected
                        ? 'bg-[#f1f1ef] dark:bg-[#333333] text-[#37352f] dark:text-white cursor-pointer'
                        : 'text-[#37352f] dark:text-[#e6e6e4] hover:bg-[#f7f7f5] dark:hover:bg-[#2e2e2e] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1 rounded bg-[#efefec] dark:bg-[#3a3a3a] font-mono text-[11px] font-semibold text-[#5a5854] dark:text-[#d1d1ce] shrink-0">
                      {opt.code}
                    </span>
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
