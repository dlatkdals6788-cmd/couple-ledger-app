import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, X } from 'lucide-react';
import { isPcWebEnvironment } from '../utils/supabaseConfig';

interface QuickLoginModalProps {
  open: boolean;
  projectUrl: string;
  email: string;
  initialSessionOnly: boolean;
  submitting: boolean;
  errorMsg: string;
  onSubmit: (password: string, sessionOnly: boolean) => Promise<void>;
  onClose: () => void;
  onGoToSettings: () => void;
}

/**
 * PC 즐겨찾기 링크 접속 또는 브라우저 재시작 시 홈 화면 위에 바로 뜨는 비밀번호 전용 빠른 로그인 팝업
 */
export function QuickLoginModal({
  open,
  projectUrl,
  email,
  initialSessionOnly,
  submitting,
  errorMsg,
  onSubmit,
  onClose,
  onGoToSettings,
}: QuickLoginModalProps) {
  const isPcWeb = isPcWebEnvironment();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sessionOnly, setSessionOnly] = useState(isPcWeb || initialSessionOnly);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPassword('');
    setShowPassword(false);
    setSessionOnly(isPcWebEnvironment() || initialSessionOnly);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, initialSessionOnly]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const hostLabel = projectUrl.replace(/^https?:\/\//, '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || submitting) return;
    void onSubmit(password, sessionOnly);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="빠른 로그인"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-[400px] max-w-[92vw] rounded-xl bg-white dark:bg-[#2a2c31] border border-[#e3e3e0] dark:border-[#3e424a] shadow-2xl overflow-hidden text-[#37352f] dark:text-[#ecebe8]"
      >
        <header className="px-5 py-3.5 border-b border-[#e8e8e5] dark:border-[#3e424a] bg-[#fbfbfa] dark:bg-[#26282d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#787774] dark:text-[#9b9a97]" />
            <h2 className="text-sm font-bold tracking-tight">DB 로그인</h2>
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#787774] hover:bg-[#efefec] dark:hover:bg-[#32353b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <div className="rounded-lg bg-[#f7f7f5] dark:bg-[#32353b] border border-[#e8e8e5] dark:border-[#3e424a] px-3.5 py-2.5 text-xs space-y-0.5">
            <div className="font-semibold text-[#37352f] dark:text-white truncate">{email}</div>
            {hostLabel && (
              <div className="text-[11px] text-[#787774] dark:text-[#9b9a97] truncate">
                {hostLabel}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="quick-login-password"
              className="block text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]"
            >
              비밀번호
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                id="quick-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력"
                className="flex-1 min-w-0 rounded-lg border border-[#e3e3e0] dark:border-[#3e424a] bg-white dark:bg-[#222428] px-3 py-2 text-sm outline-none focus:border-[#37352f] dark:focus:border-[#9b9a97]"
              />
              <button
                type="button"
                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                onClick={() => setShowPassword((v) => !v)}
                className="w-9 h-9 rounded-lg border border-[#e3e3e0] dark:border-[#3e424a] bg-[#f7f7f5] dark:bg-[#32353b] text-[#787774] dark:text-[#b8b8b5] flex items-center justify-center cursor-pointer shrink-0"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 text-[11px] text-[#5a5854] dark:text-[#c7c7c4] cursor-pointer">
            <span>
              {isPcWeb
                ? 'PC에서는 컴퓨터 재시작 시 비밀번호를 다시 입력합니다'
                : 'PC·브라우저 종료 시 자동 로그아웃 (보안 기본)'}
            </span>
            <input
              type="checkbox"
              checked={isPcWeb ? true : sessionOnly}
              disabled={isPcWeb}
              onChange={(e) => setSessionOnly(e.target.checked)}
              className="w-4 h-4 accent-[#37352f] disabled:opacity-60"
            />
          </label>

          {errorMsg && (
            <div className="rounded-lg bg-[#fff5f5] dark:bg-[#3a1f1f] border border-[#f5c2c0] dark:border-[#632f2f] px-3 py-2 text-xs font-medium text-[#c92a2a] dark:text-[#ff8787]">
              {errorMsg}
            </div>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-[#e8e8e5] dark:border-[#3e424a] bg-[#fbfbfa] dark:bg-[#26282d] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onGoToSettings}
            className="text-[11px] font-medium text-[#787774] dark:text-[#9b9a97] hover:text-[#37352f] dark:hover:text-white underline underline-offset-2 cursor-pointer"
          >
            계정 변경(설정)
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="w-16 py-1.5 rounded-lg border border-[#e3e3e0] dark:border-[#3e424a] bg-white dark:bg-[#32353b] text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              닫기
            </button>
            <button
              type="submit"
              disabled={!password || submitting}
              className="min-w-[84px] px-4 py-1.5 rounded-lg bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              {submitting ? '확인 중...' : '로그인'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
