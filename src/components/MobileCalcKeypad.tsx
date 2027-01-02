import { Delete, X } from 'lucide-react';
import { evalCalcExpression } from '../domain/calculations';
import { formatKrw } from '../utils/format';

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

interface MobileCalcKeypadProps {
  title: string;
  expr: string;
  onChangeExpr: (nextExpr: string) => void;
  onConfirm: (evaluatedAmount: number) => void;
  onClose: () => void;
}

/**
 * 모바일 전용 하단 계산기 키패드 (사칙연산 + 00/000 + 확인)
 * - 아이폰 하단 홈 인디케이터 여백 포함
 */
export function MobileCalcKeypad({
  title,
  expr,
  onChangeExpr,
  onConfirm,
  onClose,
}: MobileCalcKeypadProps) {
  const evaluated = Math.max(0, Math.round(evalCalcExpression(expr)));

  const handleKey = (label: string, kind: 'op' | 'num' | 'eq' | 'back' | 'ok') => {
    if (kind === 'ok') {
      onConfirm(evaluated);
      return;
    }
    if (kind === 'eq') {
      onChangeExpr(evaluated > 0 ? String(evaluated) : '');
      return;
    }
    if (kind === 'back') {
      onChangeExpr(expr.slice(0, -1));
      return;
    }
    if (kind === 'op') {
      if (!expr) return;
      if (/[+\-×÷.]$/.test(expr)) {
        onChangeExpr(expr.slice(0, -1) + label);
      } else {
        onChangeExpr(expr + label);
      }
      return;
    }
    if (label === '.') {
      const lastSegment = expr.split(/[+\-×÷]/).pop() ?? '';
      if (lastSegment.includes('.')) return;
      onChangeExpr(expr ? `${expr}.` : '0.');
      return;
    }
    if (expr === '0' && (label === '0' || label === '00' || label === '000')) {
      onChangeExpr('0');
      return;
    }
    if (expr === '0') {
      onChangeExpr(label);
      return;
    }
    onChangeExpr(expr + label);
  };

  return (
    <div
      className="bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#38383a] shrink-0 pb-[max(30px,calc(20px+env(safe-area-inset-bottom)))] shadow-[0_-6px_24px_rgba(0,0,0,0.08)]"
      role="region"
      aria-label={`${title} 계산기 키패드`}
    >
      <div className="px-4 py-2 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#e5e5ea] dark:border-[#38383a] flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0 flex items-center gap-2">
          <span className="font-semibold text-[#636366] dark:text-[#98989d] truncate max-w-[110px]">
            {title}
          </span>
          <span className="font-mono font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate tabular-nums">
            {expr || '0'}
          </span>
          {/[+\-×÷]/.test(expr) && (
            <span className="text-[11px] font-bold text-[#007aff] dark:text-[#409cff] tabular-nums shrink-0">
              = {formatKrw(evaluated)}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="키패드 닫기"
          onClick={onClose}
          className="p-1 text-[#636366] dark:text-[#98989d] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-px bg-[#d1d1d6] dark:bg-[#38383a]">
        {CALC_KEYS.map((key) => (
          <button
            key={key.label}
            type="button"
            onClick={() => handleKey(key.label, key.kind)}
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
  );
}
