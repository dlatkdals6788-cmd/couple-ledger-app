import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
} from 'lucide-react';
import type { CodeMasterItem } from '../types/ledger';
import type { SavedSheetsConnection, SheetSyncMode } from '../utils/sheetsConfig';
import type { ThemeMode } from '../utils/theme';

interface SettingsPageProps {
  year: number;
  entryCount: number;
  yearsSummary: string;
  theme: ThemeMode;
  sheetsConfig: SavedSheetsConnection;
  syncing: boolean;
  pendingCount: number;
  codeMaster: readonly CodeMasterItem[];
  onChangeTheme: (next: ThemeMode) => void;
  onChangeSyncMode: (next: SheetSyncMode) => void;
  onFlushPending: () => Promise<void>;
  onConnectSheets: (webAppUrl: string, pin: string) => Promise<void>;
  onSyncSheets: () => Promise<void>;
  onDisconnectSheets: () => Promise<void>;
  onCopyShareLink: () => Promise<void>;
  onExportJson: () => Promise<void>;
  onImportJson: (file: File) => Promise<void>;
  onExportCsv: () => void;
  onImportCsv: (file: File) => Promise<void>;
  onResetToSeed: () => Promise<void>;
}

/**
 * ④ 설정: 화면 테마 · Google 시트 연동 · 코드마스터(읽기 전용) · JSON/CSV 백업 · 더미 초기화
 */
export function SettingsPage({
  year,
  entryCount,
  yearsSummary,
  theme,
  sheetsConfig,
  syncing,
  pendingCount,
  codeMaster,
  onChangeTheme,
  onChangeSyncMode,
  onFlushPending,
  onConnectSheets,
  onSyncSheets,
  onDisconnectSheets,
  onCopyShareLink,
  onExportJson,
  onImportJson,
  onExportCsv,
  onImportCsv,
  onResetToSeed,
}: SettingsPageProps) {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [urlInput, setUrlInput] = useState(sheetsConfig.webAppUrl);
  const [pinInput, setPinInput] = useState(sheetsConfig.pin);
  const [showPin, setShowPin] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [refreshPhase, setRefreshPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [refreshProgress, setRefreshProgress] = useState(0);

  useEffect(() => {
    setUrlInput(sheetsConfig.webAppUrl);
    setPinInput(sheetsConfig.pin);
  }, [sheetsConfig.webAppUrl, sheetsConfig.pin]);

  const isSheetsConnected = sheetsConfig.mode === 'sheets';

  const handleConnectSubmit = async () => {
    setConnecting(true);
    try {
      await onConnectSheets(urlInput.trim(), pinInput.trim());
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="p-4 space-y-5 text-xs">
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

      {/* 4단계: Google 시트 연동 패널 */}
      <section className="space-y-1.5">
        <div className="px-1 flex items-center justify-between font-semibold text-[#636366] dark:text-[#98989d]">
          <span>Google 시트 연동</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              isSheetsConnected
                ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#30d158]'
                : 'bg-[#e5e5ea] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d]'
            }`}
          >
            {isSheetsConnected ? '시트 연결됨' : '로컬 더미 모드'}
          </span>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          {/* 상태 요약 행 */}
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {isSheetsConnected ? (
                <Cloud className="w-4 h-4 text-[#34c759] shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-[#8e8e93] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {isSheetsConnected ? 'Google 시트와 실시간 연결 중' : '브라우저 임시 저장소 사용 중'}
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate">
                  {isSheetsConnected && sheetsConfig.lastSyncedAt
                    ? `마지막 동기화: ${sheetsConfig.lastSyncedAt}`
                    : `포함 연도: ${yearsSummary || '없음'}`}
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-xs font-bold tabular-nums text-[#007aff] dark:text-[#409cff] shrink-0">
              총 {entryCount}건
            </span>
          </div>

          {/* 웹앱 URL 입력 */}
          <label className="px-4 py-3 flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
              Apps Script 웹앱 URL
            </span>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-2 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
            />
          </label>

          {/* 접속 암호 PIN 입력 */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d] shrink-0">
              접속 암호 (LEDGER_PIN)
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type={showPin ? 'text' : 'password'}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="설정 시 입력"
                className="w-36 text-right rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] px-3 py-1.5 text-[16px] md:text-xs text-[#1c1c1e] dark:text-[#f2f2f7] placeholder-[#aeaeb2] dark:placeholder-[#636366] outline-none"
              />
              <button
                type="button"
                aria-label={showPin ? '암호 숨기기' : '암호 보기'}
                onClick={() => setShowPin((v) => !v)}
                className="p-2 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d] cursor-pointer"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* 저장 전송 방식 선택 */}
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989d]">
                시트 저장 전송 방식
              </span>
              <span className="text-[11px] font-semibold text-[#007aff] dark:text-[#409cff]">
                앱 저장은 항상 0초 즉시 완료
              </span>
            </div>
            <div className="grid grid-cols-2 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl font-semibold">
              <button
                type="button"
                onClick={() => onChangeSyncMode('instant_bg')}
                className={`py-1.5 rounded-[10px] text-[11px] cursor-pointer transition ${
                  sheetsConfig.syncMode === 'instant_bg'
                    ? 'bg-white dark:bg-[#1c1c1e] text-[#1c1c1e] dark:text-[#f2f2f7] shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                즉시 백그라운드 전송
              </button>
              <button
                type="button"
                onClick={() => onChangeSyncMode('batch_1m')}
                className={`py-1.5 rounded-[10px] text-[11px] cursor-pointer transition ${
                  sheetsConfig.syncMode === 'batch_1m'
                    ? 'bg-white dark:bg-[#1c1c1e] text-[#1c1c1e] dark:text-[#f2f2f7] shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                1분 배치 모아서 전송
              </button>
            </div>
          </div>

          {/* 연결 / 동기화 / 공유 링크 / 해제 버튼 */}
          <div className="p-3 space-y-2">
            {!isSheetsConnected ? (
              <button
                type="button"
                disabled={connecting || !urlInput.trim()}
                onClick={() => void handleConnectSubmit()}
                className="w-full py-2.5 rounded-xl bg-[#007aff] dark:bg-[#0a84ff] text-white font-semibold text-xs cursor-pointer disabled:opacity-40"
              >
                {connecting ? '연결 확인 중...' : '연결 테스트 및 시트 연결'}
              </button>
            ) : (
              <>
                {pendingCount > 0 && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void onFlushPending()}
                    className="w-full py-2.5 rounded-xl bg-[#ff9500] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {syncing
                        ? '전송 중...'
                        : `대기 중인 ${pendingCount}건 지금 바로 시트에 보내기`}
                    </span>
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void onSyncSheets()}
                    className="py-2.5 rounded-xl bg-[#007aff] dark:bg-[#0a84ff] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? '동기화 중...' : '시트 새로고침'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void onDisconnectSheets()}
                    className="py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#ff3b30] dark:text-[#ff453a] font-semibold text-xs cursor-pointer"
                  >
                    연결 해제 (더미로)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void onCopyShareLink()}
                  className="w-full py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#007aff] dark:text-[#409cff] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>배우자(와이프)용 빠른 연결 링크 복사</span>
                </button>
              </>
            )}
            <p className="text-[11px] text-[#8e8e93] dark:text-[#98989d] leading-relaxed">
              ※ 처음에는 사본 시트로 먼저 테스트하신 뒤, 실사용 시트로 전환하는 것을 권장합니다.
              URL과 암호는 이 기기 브라우저에만 저장됩니다.
            </p>
          </div>
        </div>
      </section>

      {/* 코드마스터 (읽기 전용) */}
      <section className="space-y-1.5">
        <div className="px-1 flex items-center justify-between font-semibold text-[#636366] dark:text-[#98989d]">
          <span>통장 코드마스터 (A~F)</span>
          <span className="inline-flex items-center gap-1 text-[#8e8e93] dark:text-[#98989d]">
            <Lock className="w-3 h-3" />
            시트 원본 · 읽기 전용
          </span>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
          {codeMaster.map((item) => (
            <div key={item.code} className="px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-[#f2f2f7] dark:bg-[#2c2c2e] font-mono font-bold text-[#1c1c1e] dark:text-[#f2f2f7] flex items-center justify-center shrink-0">
                  {item.code}
                </span>
                <span className="text-sm font-medium text-[#1c1c1e] dark:text-[#f2f2f7]">
                  {item.name}
                </span>
              </div>
              <span className="text-[#8e8e93] dark:text-[#98989d] truncate">{item.memo}</span>
            </div>
          ))}
        </div>
        <p className="px-1 text-[11px] text-[#8e8e93] dark:text-[#98989d]">
          통장 이름과 코드 추가·수정은 Google 시트 [코드마스터] 탭 1곳에서만 관리합니다.
        </p>
      </section>

      {/* 앱 수동 새로고침 */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
          앱 새로고침
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] overflow-hidden shadow-2xs">
          <button
            type="button"
            disabled={refreshPhase !== 'idle'}
            onClick={() => {
              if (refreshPhase !== 'idle') return;
              void (async () => {
                setRefreshPhase('running');
                setRefreshProgress(20);
                try {
                  if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  }
                  setRefreshProgress(55);
                  if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map((r) => r.unregister()));
                  }
                } catch {
                  // 캐시 정리 실패 시에도 강제 새로고침 진행
                }
                setRefreshProgress(85);
                await new Promise((r) => window.setTimeout(r, 300));
                setRefreshProgress(100);
                setRefreshPhase('done');
                await new Promise((r) => window.setTimeout(r, 500));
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
                    : '최신 앱 화면과 데이터를 다시 불러옵니다'}
                </div>
              </div>
            </div>
            {refreshPhase === 'idle' ? (
              <ChevronRight className="w-4 h-4 text-[#c7c7cc] dark:text-[#636366]" />
            ) : (
              <span className="text-xs font-bold tabular-nums text-[#007aff] dark:text-[#409cff]">
                {refreshProgress}%
              </span>
            )}
          </button>
          {refreshPhase !== 'idle' && (
            <div className="px-4 pb-3">
              <div className="h-1.5 w-full rounded-full bg-[#e5e5ea] dark:bg-[#2c2c2e] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    refreshPhase === 'done'
                      ? 'bg-[#34c759]'
                      : 'bg-[#007aff] dark:bg-[#0a84ff]'
                  }`}
                  style={{ width: `${refreshProgress}%` }}
                />
              </div>
            </div>
          )}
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

          {!isSheetsConnected && (
            <>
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
            </>
          )}
        </div>
      </section>

      {/* CSV 내보내기 / 불러오기 */}
      <section className="space-y-1.5">
        <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
          엑셀 · 구글시트용 CSV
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
                  {year}년 사용일지 CSV 내보내기
                </div>
                <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                  9개 컬럼(유형~정렬기준) 시트 호환 형식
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
                  2025(6컬럼) · 2026/2027(9컬럼) 모두 호환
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

      {/* 테스트용 더미 데이터 초기화 (로컬 더미 모드에서만 표시) */}
      {!isSheetsConnected && (
        <section className="space-y-1.5">
          <div className="px-1 font-semibold text-[#636366] dark:text-[#98989d]">
            테스트 도구 (로컬 더미 모드 전용)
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
                  입력한 테스트 거래가 처음 샘플로 초기화됩니다.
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
    </div>
  );
}
