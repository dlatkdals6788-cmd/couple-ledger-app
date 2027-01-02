import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
} from 'lucide-react';
import { MobileMasterViewModal } from '../components/MobileMasterViewModal';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type { CodeMasterItem, OpeningBalanceItem } from '../types/ledger';
import { APP_VERSION, type SavedSupabaseConnection } from '../utils/supabaseConfig';
import type { ThemeMode } from '../utils/theme';

interface SettingsPageProps {
  year: number;
  entryCount: number;
  theme: ThemeMode;
  supabaseConfig: SavedSupabaseConnection;
  supabaseRepository?: SupabaseRepository | null;
  demoPreviewMode?: boolean;
  onToggleDemoMode?: (nextDemo: boolean) => void;
  syncing: boolean;
  codeMaster: readonly CodeMasterItem[];
  openingBalances?: readonly OpeningBalanceItem[];
  iosShareLinkHint?: boolean;
  onApplySupabaseShareLink?: (raw: string) => boolean;
  onChangeTheme: (next: ThemeMode) => void;
  onConnectSupabase: (params: {
    projectUrl: string;
    anonKey: string;
    email: string;
    password: string;
    sessionOnly: boolean;
  }) => Promise<void>;
  onSyncSupabase: () => Promise<void>;
  onDisconnectSupabase: () => Promise<void>;
  onCopySupabaseShareLink: () => Promise<void>;
  onCopyPcBookmarkLink?: () => Promise<void>;
  onExportJson: () => Promise<void>;
  onImportJson: (file: File) => Promise<void>;
  onExportCsv: () => void;
  onImportCsv: (file: File) => Promise<void>;
  onResetToSeed: () => Promise<void>;
}

/**
 * ④ 설정: 화면 테마 · 데이터 모드(실제 DB / 더미 테스트) · Supabase DB · 기준정보 조회(모바일) · 백업/엑셀(CSV)
 */
export function SettingsPage({
  year,
  entryCount,
  theme,
  supabaseConfig,
  supabaseRepository = null,
  demoPreviewMode = false,
  onToggleDemoMode,
  syncing,
  codeMaster,
  openingBalances = [],
  iosShareLinkHint = false,
  onApplySupabaseShareLink,
  onChangeTheme,
  onConnectSupabase,
  onSyncSupabase,
  onDisconnectSupabase,
  onCopySupabaseShareLink,
  onCopyPcBookmarkLink,
  onExportJson,
  onImportJson,
  onExportCsv,
  onImportCsv,
  onResetToSeed,
}: SettingsPageProps) {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [masterViewOpen, setMasterViewOpen] = useState(false);

  const [sbUrl, setSbUrl] = useState(supabaseConfig.projectUrl);
  const [sbKey, setSbKey] = useState(supabaseConfig.anonKey);
  const [sbEmail, setSbEmail] = useState(supabaseConfig.userEmail);
  const [sbPassword, setSbPassword] = useState('');
  const [sbSessionOnly, setSbSessionOnly] = useState(supabaseConfig.sessionOnly);
  const [showSbKey, setShowSbKey] = useState(false);
  const [showSbPassword, setShowSbPassword] = useState(false);
  const [sbConnecting, setSbConnecting] = useState(false);
  const [editConnInfo, setEditConnInfo] = useState(
    () => !(supabaseConfig.projectUrl && supabaseConfig.anonKey),
  );
  const [pasteLinkInput, setPasteLinkInput] = useState('');
  const [showPasteInput, setShowPasteInput] = useState(false);
  const [pasteHint, setPasteHint] = useState('');
  const [refreshPhase, setRefreshPhase] = useState<'idle' | 'running' | 'done'>('idle');

  useEffect(() => {
    setSbUrl(supabaseConfig.projectUrl);
    setSbKey(supabaseConfig.anonKey);
    if (supabaseConfig.userEmail) setSbEmail(supabaseConfig.userEmail);
    setSbSessionOnly(supabaseConfig.sessionOnly);
    if (supabaseConfig.projectUrl && supabaseConfig.anonKey) {
      setEditConnInfo(false);
    }
  }, [
    supabaseConfig.projectUrl,
    supabaseConfig.anonKey,
    supabaseConfig.userEmail,
    supabaseConfig.sessionOnly,
  ]);

  useEffect(() => {
    if (
      !supabaseConfig.enabled &&
      supabaseConfig.projectUrl &&
      supabaseConfig.anonKey &&
      supabaseConfig.userEmail
    ) {
      const timer = window.setTimeout(() => passwordInputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [
    supabaseConfig.enabled,
    supabaseConfig.projectUrl,
    supabaseConfig.anonKey,
    supabaseConfig.userEmail,
  ]);

  const isSupabaseConnected = supabaseConfig.enabled;
  const isDummyActive = !isSupabaseConnected || demoPreviewMode;

  const handleSupabaseSubmit = async () => {
    setSbConnecting(true);
    try {
      await onConnectSupabase({
        projectUrl: sbUrl.trim(),
        anonKey: sbKey.trim(),
        email: sbEmail.trim(),
        password: sbPassword,
        sessionOnly: sbSessionOnly,
      });
      setSbPassword('');
    } finally {
      setSbConnecting(false);
    }
  };

  return (
    <div className="p-4 md:p-6 md:max-w-4xl md:mx-auto space-y-5 text-xs">
      <div className="hidden md:block border-b border-[#e8e8e5] dark:border-[#2f2f2f] pb-4">
        <h1 className="text-xl font-bold tracking-tight text-[#37352f] dark:text-[#e6e6e4]">
          설정
        </h1>
        <p className="text-xs text-[#787774] dark:text-[#9b9a97] mt-1">
          화면 테마, Supabase DB 연결 및 테스트 더미 모드 전환, 데이터 백업·엑셀(CSV) 내보내기를 관리합니다.
        </p>
      </div>

      {/* 화면 테마 선택 (일반 모드 / 다크 모드) */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">화면 테마</div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] p-2 shadow-2xs">
          <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl font-semibold">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`py-2 rounded-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition ${
                theme === 'light'
                  ? 'bg-white text-[#1c1c1e] shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>일반 모드</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`py-2 rounded-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition ${
                theme === 'dark'
                  ? 'bg-[#636366] text-white shadow-xs'
                  : 'text-[#636366] dark:text-[#98989d]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>다크 모드</span>
            </button>
          </div>
        </div>
      </section>

      {/* Supabase (PostgreSQL) DB 연동 & 쉬운 더미 모드 전환 */}
      <section className="space-y-1.5">
        <div className="px-1 flex items-center justify-between font-semibold text-[#636366] dark:text-[#98989d]">
          <span>Supabase DB 연결 · 데이터 모드</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              isSupabaseConnected && !demoPreviewMode
                ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#30d158]'
                : demoPreviewMode && isSupabaseConnected
                  ? 'bg-[#ff9500]/15 text-[#c93400] dark:text-[#ff9f0a]'
                  : 'bg-[#e5e5ea] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d]'
            }`}
          >
            {isSupabaseConnected && !demoPreviewMode
              ? '실제 DB 사용 중'
              : demoPreviewMode && isSupabaseConnected
                ? '테스트 더미 모드'
                : '미연결 (더미 모드)'}
          </span>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          {/* 로그인 유지 상태에서 1탭 실제 DB ↔ 더미 모드 전환 */}
          {isSupabaseConnected && onToggleDemoMode && (
            <div className="p-3 bg-[#f9f9fb] dark:bg-[#242426] space-y-2">
              <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl font-semibold">
                <button
                  type="button"
                  onClick={() => onToggleDemoMode(false)}
                  className={`py-2 rounded-[10px] cursor-pointer transition ${
                    !demoPreviewMode
                      ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                      : 'text-[#636366] dark:text-[#98989d]'
                  }`}
                >
                  실제 DB (운영)
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDemoMode(true)}
                  className={`py-2 rounded-[10px] cursor-pointer transition ${
                    demoPreviewMode
                      ? 'bg-[#ff9500] text-white shadow-xs'
                      : 'text-[#636366] dark:text-[#98989d]'
                  }`}
                >
                  더미 모드 (테스트)
                </button>
              </div>
              <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] leading-relaxed px-0.5">
                {demoPreviewMode
                  ? '지금은 테스트용 가짜 데이터로 동작하며, 실제 DB는 안전하게 보존됩니다.'
                  : '비밀번호를 다시 입력하지 않고도 언제든 테스트용 더미 모드로 전환해 볼 수 있습니다.'}
              </p>
            </div>
          )}

          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Database
                className={`w-4 h-4 shrink-0 ${
                  isSupabaseConnected && !demoPreviewMode
                    ? 'text-[#34c759]'
                    : demoPreviewMode && isSupabaseConnected
                      ? 'text-[#ff9500]'
                      : 'text-[#8e8e93]'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {isSupabaseConnected
                    ? `계정 연결됨 (${supabaseConfig.userEmail || '로그인됨'})`
                    : 'Supabase DB 로그인'}
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate">
                  {isSupabaseConnected && supabaseConfig.lastSyncedAt
                    ? `마지막 동기화: ${supabaseConfig.lastSyncedAt}`
                    : 'Project URL · Anon Key · 부부 계정 로그인'}
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-xs font-bold tabular-nums text-[#007aff] dark:text-[#409cff] shrink-0">
              총 {entryCount}건
            </span>
          </div>

          {!isSupabaseConnected ? (
            <>
              {iosShareLinkHint && (
                <div className="px-4 py-3 bg-[#fff8e6] dark:bg-[#332b16] text-[#7c5300] dark:text-[#ffd978] space-y-1">
                  <div className="text-xs font-bold">📱 아이폰 홈 화면 앱 설치 안내</div>
                  <p className="text-[11px] leading-relaxed">
                    사파리와 홈 화면 앱은 저장 공간이 분리되어 있습니다. 지금 이 화면에서 먼저 하단{' '}
                    <strong>[공유(□↑) → 홈 화면에 추가]</strong>를 누른 뒤, 홈 화면에 생긴{' '}
                    <strong>&lsquo;부부가계부&rsquo;</strong> 앱을 열면 DB 주소·키가 자동으로 채워져
                    있어 이메일·비밀번호만 입력하면 됩니다.
                  </p>
                </div>
              )}

              {onApplySupabaseShareLink && (
                <div className="px-4 py-3 bg-[#f9f9fb] dark:bg-[#242426] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#636366] dark:text-[#98989d]">
                      공유 링크로 자동 입력
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPasteInput((v) => !v)}
                      className="text-[11px] font-medium text-[#007aff] dark:text-[#409cff] cursor-pointer"
                    >
                      {showPasteInput ? '닫기' : '직접 붙여넣기'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setPasteHint('');
                      try {
                        const text = await navigator.clipboard.readText();
                        if (!text.trim()) {
                          setShowPasteInput(true);
                          setPasteHint('클립보드가 비어 있습니다. 아래 칸에 직접 붙여넣어 주세요.');
                          return;
                        }
                        const ok = onApplySupabaseShareLink(text);
                        if (!ok) {
                          setShowPasteInput(true);
                          setPasteLinkInput(text);
                        }
                      } catch {
                        setShowPasteInput(true);
                        setPasteHint(
                          '자동 읽기가 제한되었습니다. 아래 칸에 길게 눌러 붙여넣고 [적용]을 눌러 주세요.',
                        );
                      }
                    }}
                    className="w-full py-2 rounded-xl bg-white dark:bg-[#1c1c1e] border border-[#d1d1d6] dark:border-[#38383a] text-[#007aff] dark:text-[#409cff] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#f2f2f7] dark:hover:bg-[#2c2c2e]"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>카톡에서 복사한 링크 자동 붙여넣기</span>
                  </button>
                  {showPasteInput && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={pasteLinkInput}
                          onChange={(e) => setPasteLinkInput(e.target.value)}
                          placeholder="https://...?sbUrl=...&sbKey=..."
                          className="flex-1 min-w-0 rounded-xl bg-white dark:bg-[#1c1c1e] border border-[#d1d1d6] dark:border-[#38383a] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (onApplySupabaseShareLink(pasteLinkInput)) {
                              setPasteLinkInput('');
                              setShowPasteInput(false);
                              setPasteHint('');
                            }
                          }}
                          className="px-3 py-2 rounded-xl bg-[#007aff] dark:bg-[#0a84ff] text-white font-semibold text-xs cursor-pointer shrink-0"
                        >
                          적용
                        </button>
                      </div>
                      {pasteHint && (
                        <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">{pasteHint}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {sbUrl.trim() && sbKey.trim() && !editConnInfo ? (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-[#f9f9fb] dark:bg-[#242426]">
                  <span className="text-[11px] font-medium text-[#248a3d] dark:text-[#57c283] flex items-center gap-1.5 min-w-0 truncate">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      DB 연결 정보 입력됨 ({sbUrl.replace(/^https:\/\//, '')})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditConnInfo(true)}
                    className="text-[11px] font-medium text-[#007aff] dark:text-[#409cff] cursor-pointer shrink-0"
                  >
                    수정
                  </button>
                </div>
              ) : (
                <>
                  <label className="px-4 py-3 flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                      Project URL
                    </span>
                    <input
                      type="url"
                      value={sbUrl}
                      onChange={(e) => setSbUrl(e.target.value)}
                      placeholder="https://xxxxxxxx.supabase.co"
                      className="w-full rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
                    />
                  </label>

                  <div className="px-4 py-3 flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                      Anon / Publishable Key (service_role 절대 입력 금지)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type={showSbKey ? 'text' : 'password'}
                        value={sbKey}
                        onChange={(e) => setSbKey(e.target.value)}
                        placeholder="sb_publishable_... 또는 eyJ..."
                        className="flex-1 min-w-0 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
                      />
                      <button
                        type="button"
                        aria-label={showSbKey ? '키 숨기기' : '키 보기'}
                        onClick={() => setShowSbKey((v) => !v)}
                        className="p-2 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d] cursor-pointer shrink-0"
                      >
                        {showSbKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <label className="px-4 py-3 flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                  로그인 이메일 (상민 / 은지 Google 이메일)
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  value={sbEmail}
                  onChange={(e) => setSbEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      passwordInputRef.current?.focus();
                    }
                  }}
                  placeholder="user@gmail.com"
                  className="w-full rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
                />
              </label>

              <div className="px-4 py-3 flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                  비밀번호 (Supabase Authentication 등록값)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={passwordInputRef}
                    type={showSbPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={sbPassword}
                    onChange={(e) => setSbPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !e.nativeEvent.isComposing &&
                        !sbConnecting &&
                        sbUrl.trim() &&
                        sbKey.trim() &&
                        sbEmail.trim() &&
                        sbPassword
                      ) {
                        e.preventDefault();
                        void handleSupabaseSubmit();
                      }
                    }}
                    placeholder="비밀번호 입력 (Enter로 바로 로그인)"
                    className="flex-1 min-w-0 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showSbPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                    onClick={() => setShowSbPassword((v) => !v)}
                    className="p-2 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d] cursor-pointer shrink-0"
                  >
                    {showSbPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="px-4 py-3 flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                  회사·공용 PC 모드 (브라우저 닫으면 자동 로그아웃)
                </span>
                <input
                  type="checkbox"
                  checked={sbSessionOnly}
                  onChange={(e) => setSbSessionOnly(e.target.checked)}
                  className="w-4 h-4 accent-[#007aff]"
                />
              </label>

              <div className="p-3 space-y-2">
                <button
                  type="button"
                  disabled={
                    sbConnecting ||
                    !sbUrl.trim() ||
                    !sbKey.trim() ||
                    !sbEmail.trim() ||
                    !sbPassword
                  }
                  onClick={() => void handleSupabaseSubmit()}
                  className="w-full py-2.5 rounded-xl bg-[#34c759] dark:bg-[#30d158] text-white font-semibold text-xs cursor-pointer disabled:opacity-40"
                >
                  {sbConnecting ? '로그인 및 DB 연결 중...' : 'Supabase DB 로그인 연결'}
                </button>
                <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] leading-relaxed">
                  비밀번호는 저장되지 않으며, 연결 키는 이 기기 브라우저에만 보관됩니다.
                </p>
              </div>
            </>
          ) : (
            <div className="p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={syncing || demoPreviewMode}
                  onClick={() => void onSyncSupabase()}
                  className="py-2.5 rounded-xl bg-[#007aff] dark:bg-[#0a84ff] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? '새로고침 중...' : 'DB 새로고침'}</span>
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void onDisconnectSupabase()}
                  className="py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#ff3b30] dark:text-[#ff453a] font-semibold text-xs cursor-pointer"
                >
                  로그아웃 (해제)
                </button>
              </div>
              <button
                type="button"
                onClick={() => void onCopySupabaseShareLink()}
                className="w-full py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#007aff] dark:text-[#409cff] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>배우자(와이프)용 Supabase 링크 복사</span>
              </button>
              {onCopyPcBookmarkLink && (
                <button
                  type="button"
                  onClick={() => void onCopyPcBookmarkLink()}
                  className="hidden md:flex w-full py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#37352f] dark:text-[#e6e6e4] font-semibold text-xs items-center justify-center gap-1.5 cursor-pointer hover:bg-[#e8e8e4] dark:hover:bg-[#38383a]"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>PC 즐겨찾기용 빠른 로그인 링크 복사 (이메일 포함)</span>
                </button>
              )}
              <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] leading-relaxed space-y-0.5">
                <p>※ 공유·즐겨찾기 링크에는 비밀번호가 절대 포함되지 않습니다.</p>
                <p>• PC 웹 즐겨찾기: 위 링크를 주소창에 붙여넣어 북마크해 두면 다음부터 비밀번호만 입력해 바로 로그인</p>
                <p>• 처음 설치(아이폰): 카톡 링크를 사파리로 연 뒤 바로 [공유 → 홈 화면에 추가] → 홈 화면 앱 열어서 로그인</p>
                <p>• 이미 앱이 있다면: 카톡 링크 복사 → 홈 화면 앱 [설정] → [복사한 링크 자동 붙여넣기]</p>
                <p>
                  {supabaseConfig.sessionOnly
                    ? '• 현재 회사·공용 PC 모드(창 닫으면 자동 로그아웃)가 켜져 있습니다.'
                    : '• 현재 개인 기기 모드로 자동 로그인 유지 중입니다.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 모바일 전용 기준정보 조회 (읽기 전용 팝업) */}
      <section className="md:hidden space-y-1.5">
        <div className="px-1 flex items-center justify-between font-semibold text-[#636366] dark:text-[#98989d]">
          <span>기준정보</span>
          <span className="inline-flex items-center gap-1 text-[#8e8e93] dark:text-[#98989d] font-normal">
            <Lock className="w-3 h-3" />
            읽기 전용
          </span>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => setMasterViewOpen(true)}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Database className="w-4 h-4 text-[#007aff] dark:text-[#409cff]" />
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  기준정보 조회
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  통장 {codeMaster.length}개 · 기초잔액 {openingBalances.length}건 · 월정산·고정지출 확인
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
          </button>
        </div>
      </section>

      {/* 앱 수동 새로고침 */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">앱 새로고침</div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs">
          <button
            type="button"
            disabled={refreshPhase !== 'idle'}
            onClick={() => {
              if (refreshPhase !== 'idle') return;
              void (async () => {
                setRefreshPhase('running');
                try {
                  if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  }
                  if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map((r) => r.unregister()));
                  }
                } catch {
                  // 캐시 정리 실패 시에도 강제 새로고침 진행
                }
                setRefreshPhase('done');
                await new Promise((r) => window.setTimeout(r, 350));
                const nextUrl = new URL(window.location.href);
                nextUrl.searchParams.set('_r', String(Date.now()));
                window.location.replace(nextUrl.toString());
              })();
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer disabled:cursor-default"
          >
            <div className="flex items-center gap-3">
              {refreshPhase === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-[#34c759]" />
              ) : (
                <RefreshCw
                  className={`w-4 h-4 text-[#007aff] dark:text-[#409cff] ${
                    refreshPhase === 'running' ? 'animate-spin' : ''
                  }`}
                />
              )}
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {refreshPhase === 'done'
                    ? '새로고침 완료!'
                    : refreshPhase === 'running'
                      ? '최신 화면 불러오는 중...'
                      : '수동 새로고침'}
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  {refreshPhase === 'done'
                    ? '잠시 후 최신 버전으로 전환됩니다'
                    : refreshPhase === 'running'
                      ? '캐시 정리 및 최신 버전 확인 중'
                      : '최신 앱 화면과 데이터를 다시 불러옵니다'}
                </div>
              </div>
            </div>
            {refreshPhase === 'idle' ? (
              <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
            ) : (
              <span className="text-xs font-semibold text-[#007aff] dark:text-[#409cff]">
                {refreshPhase === 'done' ? '완료' : '진행 중'}
              </span>
            )}
          </button>
        </div>
      </section>

      {/* JSON 전체 백업 / 복원 */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
          전체 데이터 백업 및 복원 (JSON)
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => void onExportJson()}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Download className="w-4 h-4 text-[#007aff] dark:text-[#409cff]" />
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  전체 백업 내려받기
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  모든 기록을 파일 1개로 안전하게 저장
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Upload className="w-4 h-4 text-[#007aff] dark:text-[#409cff]" />
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  백업 파일에서 복원하기
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  저장해 둔 JSON 백업 파일 불러오기
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportJson(file);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      {/* 엑셀(CSV) 내보내기 / 불러오기 */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
          엑셀(CSV) 내보내기 · 불러오기
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={onExportCsv}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Download className="w-4 h-4 text-[#34c759]" />
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {year}년 사용일지 엑셀(CSV) 내보내기
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  엑셀에서 한글 깨짐 없이 바로 열림 (UTF-8)
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
          </button>

          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e] cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Upload className="w-4 h-4 text-[#34c759]" />
              <div>
                <div className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  CSV 파일 불러오기
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  6컬럼·9컬럼 사용일지 CSV 파일 일괄 등록
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
          </button>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportCsv(file);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      {/* 테스트용 더미 데이터 초기화 (더미 모드일 때만 표시) */}
      {isDummyActive && (
        <section className="space-y-1.5">
          <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
            테스트 도구 (더미 모드 전용)
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full px-4 py-3.5 flex items-center justify-center gap-2 text-sm font-semibold text-[#ff3b30] dark:text-[#ff453a] hover:bg-[#fff5f5] dark:hover:bg-[#ff453a]/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                가짜 테스트 데이터 초기화
              </button>
            ) : (
              <div className="p-3.5 flex items-center justify-between gap-2 bg-[#fff5f5] dark:bg-[#ff453a]/15">
                <span className="text-xs font-medium text-[#ff3b30] dark:text-[#ff6961]">
                  입력한 테스트 거래가 처음 샘플로 초기화됩니다. (실제 DB 영향 없음)
                </span>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#2c2c2e] border border-[#e5e5ea] dark:border-[#38383a] text-xs font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      void onResetToSeed();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#ff3b30] text-white text-xs font-semibold cursor-pointer"
                  >
                    초기화 확인
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* PC 전용 수정설계서 작성기 바로가기 */}
      <section className="hidden md:block space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
          설계 도구 (PC 전용)
        </div>
        <div className="rounded-lg bg-white dark:bg-[#202020] border border-[#e8e8e5] dark:border-[#2f2f2f] p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#37352f] dark:text-[#e6e6e4]">
              수정설계서 작성기 (차수 관리)
            </div>
            <p className="text-[11px] text-[#787774] dark:text-[#9b9a97] mt-0.5 leading-relaxed">
              PC·모바일 표준 구역별로 수정사항을 차수(제1차, 제2차…)로 정리하고, 토큰을 아끼는 압축 설계서를 한 번에 복사할 수 있습니다.
            </p>
          </div>
          <a
            href="./spec-studio.html"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 px-3.5 py-2 rounded-lg bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition"
          >
            <span>수정설계서 작성기 열기</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      <footer className="pt-2 pb-4 text-center text-[11px] text-[#8e8e93] dark:text-[#636366] tabular-nums">
        부부가계부 · v{APP_VERSION}
      </footer>

      <MobileMasterViewModal
        open={masterViewOpen}
        onClose={() => setMasterViewOpen(false)}
        repository={demoPreviewMode ? null : supabaseRepository}
        codeMaster={codeMaster}
        openingBalances={openingBalances}
      />
    </div>
  );
}
