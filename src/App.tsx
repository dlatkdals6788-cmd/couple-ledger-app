import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calculator,
  CalendarDays,
  Database,
  Plus,
  RefreshCw,
  Settings,
  Tags,
  Wallet,
} from 'lucide-react';
import { DayDetailSheet } from './components/DayDetailSheet';
import { EntryModal } from './components/EntryModal';
import { parseAndValidateBackupJson } from './domain/backup';
import { exportEntriesToCsv, importEntriesFromCsv } from './domain/csv';
import { useIsDesktop } from './hooks/useIsDesktop';
import { AssetsPage } from './pages/AssetsPage';
import { CodeManagePage } from './pages/CodeManagePage';
import { LedgerCalendarPage } from './pages/LedgerCalendarPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { MonthlyPlanPage } from './pages/MonthlyPlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { GoogleSheetsRepository } from './repositories/GoogleSheetsRepository';
import type { LedgerRepository } from './repositories/LedgerRepository';
import { LocalStorageRepository } from './repositories/LocalStorageRepository';
import { SupabaseRepository } from './repositories/SupabaseRepository';
import type {
  AccountCode,
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  OpeningBalanceItem,
  PcMonthlySettlementPlan,
} from './types/ledger';
import { pad2 } from './utils/format';
import {
  buildSpouseShareLink,
  consumeSharedSheetUrlFromQuery,
  loadSheetsConnection,
  saveSheetsConnection,
  type SavedSheetsConnection,
  type SheetSyncMode,
} from './utils/sheetsConfig';
import {
  buildSupabaseShareLink,
  consumeSharedSupabaseFromQuery,
  loadSupabaseConnection,
  parseSupabaseShareLink,
  saveSupabaseConnection,
  type SavedSupabaseConnection,
} from './utils/supabaseConfig';
import {
  applyOpsToEntries,
  applyOpToEntries,
  buildDeleteSyncOp,
  buildSyncOpFromDraft,
  clearSheetsSyncCache,
  loadCachedOpeningBalances,
  loadCachedSheetsEntries,
  loadOutbox,
  saveCachedOpeningBalances,
  saveCachedSheetsEntries,
  saveOutbox,
  type PendingSyncOp,
} from './utils/syncQueue';
import {
  applyThemeToDocument,
  getSavedTheme,
  saveTheme,
  type ThemeMode,
} from './utils/theme';

type AppTab = 'ledger' | 'assets' | 'stats' | 'plan' | 'settings' | 'master' | 'codes';

const localRepository = new LocalStorageRepository();

const NAV_ITEMS: readonly { key: 'ledger' | 'assets' | 'stats' | 'settings'; label: string; icon: typeof CalendarDays }[] = [
  { key: 'ledger', label: '가계부', icon: CalendarDays },
  { key: 'assets', label: '자산', icon: Wallet },
  { key: 'stats', label: '통계', icon: BarChart3 },
  { key: 'settings', label: '설정', icon: Settings },
];

const PC_ADMIN_ITEMS: readonly { key: 'master' | 'codes'; label: string; icon: typeof Database }[] = [
  { key: 'master', label: '기준정보 관리', icon: Database },
  { key: 'codes', label: '공통코드 관리', icon: Tags },
];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatNowTime(): string {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
}

/**
 * 부부 공동 가계부 웹앱 메인 컨테이너
 * - 기본: LocalStorageRepository (로컬 더미 모드)
 * - 설정에서 사본 시트 URL 연결 시: GoogleSheetsRepository로 즉시 전환
 */
export default function App() {
  const isDesktop = useIsDesktop();
  const [activeTab, setActiveTab] = useState<AppTab>('ledger');
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [supabaseConfig, setSupabaseConfig] = useState<SavedSupabaseConnection>(() =>
    loadSupabaseConnection(),
  );
  const [sheetsConfig, setSheetsConfig] = useState<SavedSheetsConnection>(() =>
    loadSheetsConnection(),
  );
  const [syncing, setSyncing] = useState(false);

  const initialRemoteMode = supabaseConfig.enabled || sheetsConfig.mode === 'sheets';
  const [year, setYear] = useState(() => (initialRemoteMode ? new Date().getFullYear() : 2027));
  const [month, setMonth] = useState(() => (initialRemoteMode ? new Date().getMonth() + 1 : 1));
  const [selectedDay, setSelectedDay] = useState(() => (initialRemoteMode ? new Date().getDate() : 5));
  const [daySheetOpen, setDaySheetOpen] = useState(false);

  const [selectedAssetCode, setSelectedAssetCode] = useState<AccountCode | null>(null);

  const [codeMaster, setCodeMaster] = useState<readonly CodeMasterItem[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceItem[]>(() =>
    !supabaseConfig.enabled && sheetsConfig.mode === 'sheets' ? loadCachedOpeningBalances() : [],
  );
  const [pcPlans, setPcPlans] = useState<PcMonthlySettlementPlan[]>([]);
  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>(() => loadOutbox());

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);

  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);
  const [iosShareLinkHint, setIosShareLinkHint] = useState(false);

  const pendingOpsRef = useRef<PendingSyncOp[]>(pendingOps);
  const isFlushingRef = useRef(false);
  const flushAgainRef = useRef(false);

  const updatePendingOps = useCallback(
    (updater: (prev: PendingSyncOp[]) => PendingSyncOp[]) => {
      const next = updater(pendingOpsRef.current);
      pendingOpsRef.current = next;
      saveOutbox(next);
      setPendingOps(next);
      return next;
    },
    [],
  );

  const activeRepository: LedgerRepository = useMemo(() => {
    if (supabaseConfig.enabled && supabaseConfig.projectUrl && supabaseConfig.anonKey) {
      return new SupabaseRepository({
        projectUrl: supabaseConfig.projectUrl,
        anonKey: supabaseConfig.anonKey,
        sessionOnly: supabaseConfig.sessionOnly,
      });
    }
    if (sheetsConfig.mode === 'sheets' && sheetsConfig.webAppUrl) {
      return new GoogleSheetsRepository({
        webAppUrl: sheetsConfig.webAppUrl,
        pin: sheetsConfig.pin,
      });
    }
    return localRepository;
  }, [
    supabaseConfig.enabled,
    supabaseConfig.projectUrl,
    supabaseConfig.anonKey,
    supabaseConfig.sessionOnly,
    sheetsConfig.mode,
    sheetsConfig.webAppUrl,
    sheetsConfig.pin,
  ]);

  useEffect(() => {
    applyThemeToDocument(theme);
    saveTheme(theme);
  }, [theme]);

  const mainScrollRef = useRef<HTMLElement>(null);

  const scrollToTop = useCallback(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }, []);

  const navigateTab = useCallback(
    (nextTab: AppTab, nextAssetCode: AccountCode | null = null, pushHistory = true) => {
      setActiveTab(nextTab);
      setDaySheetOpen(false);
      setSelectedAssetCode(nextTab === 'assets' ? nextAssetCode : null);
      scrollToTop();
      if (pushHistory && typeof window !== 'undefined' && window.history?.pushState) {
        const curState = window.history.state as {
          __bubuNav?: boolean;
          tab?: AppTab;
          assetCode?: AccountCode | null;
        } | null;
        const targetAsset = nextTab === 'assets' ? nextAssetCode : null;
        if (curState?.__bubuNav && curState.tab === nextTab && (curState.assetCode ?? null) === targetAsset) {
          return;
        }
        window.history.pushState(
          { __bubuNav: true, tab: nextTab, assetCode: targetAsset },
          '',
          window.location.href,
        );
      }
    },
    [scrollToTop],
  );

  // 브라우저 뒤로가기 시 빈 화면으로 이탈하지 않고 직전 앱 화면으로 이동
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const initState = window.history.state as { __bubuNav?: boolean } | null;
    if (!initState?.__bubuNav) {
      const baseState = { __bubuNav: true, tab: 'ledger' as AppTab, assetCode: null };
      window.history.replaceState(baseState, '', window.location.href);
      window.history.pushState(baseState, '', window.location.href);
    }

    const handlePopState = (event: PopStateEvent) => {
      const st = event.state as {
        __bubuNav?: boolean;
        tab?: AppTab;
        assetCode?: AccountCode | null;
      } | null;
      if (st?.__bubuNav && st.tab) {
        setModalOpen(false);
        setDaySheetOpen(false);
        setActiveTab(st.tab);
        setSelectedAssetCode(st.tab === 'assets' ? st.assetCode ?? null : null);
        scrollToTop();
      } else {
        // 앱 최초 히스토리 바깥으로 나가려는 경우 빈 페이지 이탈 방지
        window.history.pushState(
          { __bubuNav: true, tab: 'ledger' as AppTab, assetCode: null },
          '',
          window.location.href,
        );
        setModalOpen(false);
        setDaySheetOpen(false);
        setActiveTab('ledger');
        setSelectedAssetCode(null);
        scrollToTop();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [scrollToTop]);

  useEffect(() => {
    scrollToTop();
  }, [activeTab, selectedAssetCode, scrollToTop]);

  const showToast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const flushOutbox = useCallback(
    async (options?: { showSuccessToast?: boolean; showSilentToast?: boolean }) => {
      if (sheetsConfig.mode !== 'sheets' || !(activeRepository instanceof GoogleSheetsRepository)) {
        return;
      }
      if (isFlushingRef.current) {
        flushAgainRef.current = true;
        return;
      }
      const batch = [...pendingOpsRef.current];
      if (batch.length === 0) return;

      isFlushingRef.current = true;
      setSyncing(true);
      try {
        const serverEntries = await activeRepository.flushBatch(batch);
        const flushedIds = new Set(batch.map((op) => op.opId));
        const remaining = updatePendingOps((prev) => prev.filter((op) => !flushedIds.has(op.opId)));
        saveCachedSheetsEntries(serverEntries);
        setEntries(applyOpsToEntries(serverEntries, remaining));
        setSheetsConfig((prev) => {
          const updated: SavedSheetsConnection = {
            ...prev,
            lastSyncedAt: formatNowTime(),
          };
          saveSheetsConnection(updated);
          return updated;
        });
        const deferred = activeRepository.lastSortDeferredYears;
        if (deferred.length > 0) {
          showToast(
            `시트 저장 완료 (${deferred.join(', ')}년 시트에 PC 입력 중인 미완성 줄이 있어 정렬은 보류됨)`,
          );
        } else if (options?.showSuccessToast) {
          showToast(`Google 시트에 ${batch.length}건 동기화 완료!`);
        } else if (options?.showSilentToast) {
          showToast('시트 반영 완료');
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? `시트 전송 대기 (${pendingOpsRef.current.length}건): ${err.message}`
            : `시트 전송 대기 중 (${pendingOpsRef.current.length}건)`,
          'err',
        );
      } finally {
        isFlushingRef.current = false;
        setSyncing(false);
        if (flushAgainRef.current && pendingOpsRef.current.length > 0) {
          flushAgainRef.current = false;
          void flushOutbox(options);
        }
      }
    },
    [sheetsConfig.mode, activeRepository, updatePendingOps, showToast],
  );

  const loadFromRepository = useCallback(
    async (repo: LedgerRepository, isSheets: boolean, options?: { silent?: boolean }): Promise<boolean> => {
      const isSupabase = repo instanceof SupabaseRepository;
      if (isSheets && !isSupabase && !options?.silent) {
        const cached = loadCachedSheetsEntries();
        if (cached) {
          setEntries(applyOpsToEntries(cached, pendingOpsRef.current));
        }
        const cachedOpenings = loadCachedOpeningBalances();
        if (cachedOpenings.length > 0) {
          setOpeningBalances(cachedOpenings);
        }
      }
      if (!options?.silent) setSyncing(true);
      try {
        if (isSupabase) {
          const email = await repo.getSessionUserEmail();
          if (!email) {
            throw new Error('로그인 세션이 만료되었습니다. 설정에서 다시 로그인해 주세요.');
          }
          const snapshot = await repo.loadAllSnapshot();
          setCodeMaster(snapshot.codeMaster);
          setOpeningBalances(snapshot.openingBalances);
          setEntries(snapshot.entries);
          setPcPlans(snapshot.pcMonthlyPlans);
          setSupabaseConfig((prev) => {
            const updated: SavedSupabaseConnection = {
              ...prev,
              userEmail: email,
              lastSyncedAt: formatNowTime(),
            };
            saveSupabaseConnection(updated);
            return updated;
          });
        } else if (isSheets && repo instanceof GoogleSheetsRepository) {
          if (pendingOpsRef.current.length > 0) {
            const batch = [...pendingOpsRef.current];
            const flushedEntries = await repo.flushBatch(batch);
            const flushedIds = new Set(batch.map((op) => op.opId));
            updatePendingOps((prev) => prev.filter((op) => !flushedIds.has(op.opId)));
            saveCachedSheetsEntries(flushedEntries);
          }
          const snapshot = await repo.loadAllSnapshot();
          setCodeMaster(snapshot.codeMaster);
          saveCachedSheetsEntries(snapshot.entries);
          saveCachedOpeningBalances(snapshot.openingBalances);
          setOpeningBalances(snapshot.openingBalances);
          setEntries(applyOpsToEntries(snapshot.entries, pendingOpsRef.current));
          setPcPlans(snapshot.pcMonthlyPlans);
          setSheetsConfig((prev) => {
            const updated: SavedSheetsConnection = {
              ...prev,
              lastSyncedAt: formatNowTime(),
            };
            saveSheetsConnection(updated);
            return updated;
          });
        } else {
          const [codes, rows, plans] = await Promise.all([
            repo.getCodeMaster(),
            repo.getEntries(),
            repo.getPcMonthlyPlans(),
          ]);
          setCodeMaster(codes);
          setEntries(rows);
          setOpeningBalances([]);
          setPcPlans(plans);
        }
        return true;
      } catch (err) {
        if (!options?.silent) {
          showToast(
            err instanceof Error
              ? `데이터 불러오기 실패: ${err.message}`
              : '데이터를 불러오지 못했습니다.',
            'err',
          );
        }
        return false;
      } finally {
        if (!options?.silent) setSyncing(false);
      }
    },
    [showToast, updatePendingOps],
  );

  useEffect(() => {
    void loadFromRepository(
      activeRepository,
      !supabaseConfig.enabled && sheetsConfig.mode === 'sheets',
    );
  }, [activeRepository, supabaseConfig.enabled, sheetsConfig.mode, loadFromRepository]);

  // 1분 주기 자동 수신(PC 입력 내용 반영) + 앱 복귀 시 자동 수신 + 1분 배치 전송
  const lastSilentPullRef = useRef(0);
  useEffect(() => {
    if (supabaseConfig.enabled && activeRepository instanceof SupabaseRepository) {
      const handleSbVisibility = () => {
        if (
          document.visibilityState === 'visible' &&
          !modalOpen &&
          Date.now() - lastSilentPullRef.current > 10_000
        ) {
          lastSilentPullRef.current = Date.now();
          void loadFromRepository(activeRepository, false, { silent: true });
        }
      };
      document.addEventListener('visibilitychange', handleSbVisibility);
      return () => document.removeEventListener('visibilitychange', handleSbVisibility);
    }

    if (sheetsConfig.mode !== 'sheets' || !(activeRepository instanceof GoogleSheetsRepository)) {
      return;
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && pendingOpsRef.current.length > 0) {
        void flushOutbox();
        return;
      }
      if (
        document.visibilityState === 'visible' &&
        pendingOpsRef.current.length === 0 &&
        !isFlushingRef.current &&
        Date.now() - lastSilentPullRef.current > 15_000
      ) {
        lastSilentPullRef.current = Date.now();
        void loadFromRepository(activeRepository, true, { silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalId = window.setInterval(() => {
      if (sheetsConfig.syncMode === 'batch_1m' && pendingOpsRef.current.length > 0) {
        void flushOutbox({ showSuccessToast: true });
        return;
      }
      if (
        document.visibilityState === 'visible' &&
        !modalOpen &&
        pendingOpsRef.current.length === 0 &&
        !isFlushingRef.current
      ) {
        lastSilentPullRef.current = Date.now();
        void loadFromRepository(activeRepository, true, { silent: true });
      }
    }, 60_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [
    supabaseConfig.enabled,
    sheetsConfig.mode,
    sheetsConfig.syncMode,
    activeRepository,
    modalOpen,
    flushOutbox,
    loadFromRepository,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('_r')) {
      params.delete('_r');
      const cleanQuery = params.toString();
      const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
      showToast('새로고침 완료! 최신 버전이 적용되었습니다.');
      return;
    }

    const sharedSupabase = consumeSharedSupabaseFromQuery();
    if (sharedSupabase) {
      setSupabaseConfig((prev) => {
        const updated: SavedSupabaseConnection = {
          ...prev,
          enabled: false,
          projectUrl: sharedSupabase.projectUrl,
          anonKey: sharedSupabase.anonKey,
          userEmail: sharedSupabase.userEmail ?? prev.userEmail,
        };
        saveSupabaseConnection(updated);
        return updated;
      });
      navigateTab('settings');
      if (sharedSupabase.preservedForIosHomeScreen) {
        setIosShareLinkHint(true);
        showToast('아이폰 앱으로 쓰시려면 먼저 [공유 → 홈 화면에 추가] 후 홈 화면 앱에서 로그인해 주세요!');
      } else if (sharedSupabase.userEmail) {
        setIosShareLinkHint(false);
        showToast('PC 즐겨찾기 연결 정보가 입력되었습니다. 비밀번호만 입력해 로그인하세요!');
      } else {
        setIosShareLinkHint(false);
        showToast('공유된 Supabase 연결 정보가 입력되었습니다. 이메일과 비밀번호로 로그인하세요!');
      }
      return;
    }

    const sharedUrl = consumeSharedSheetUrlFromQuery();
    if (!sharedUrl) return;
    setSheetsConfig((prev) => {
      if (prev.mode === 'sheets' && prev.webAppUrl === sharedUrl) return prev;
      const updated: SavedSheetsConnection = {
        ...prev,
        mode: 'local',
        webAppUrl: sharedUrl,
      };
      saveSheetsConnection(updated);
      return updated;
    });
    navigateTab('settings');
    showToast('공유된 시트 URL이 입력되었습니다. 접속 암호(PIN)를 넣고 연결하세요!');
  }, [showToast, navigateTab]);

  const handleApplyPastedSupabaseLink = useCallback(
    (raw: string): boolean => {
      const parsed = parseSupabaseShareLink(raw);
      if (!parsed) {
        showToast('유효한 공유 링크가 아닙니다. 카톡에서 받은 링크 전체를 붙여넣어 주세요.', 'err');
        return false;
      }
      setSupabaseConfig((prev) => {
        const updated: SavedSupabaseConnection = {
          ...prev,
          enabled: false,
          projectUrl: parsed.projectUrl,
          anonKey: parsed.anonKey,
          userEmail: parsed.userEmail ?? prev.userEmail,
        };
        saveSupabaseConnection(updated);
        return updated;
      });
      setIosShareLinkHint(false);
      showToast('공유 링크에서 DB 주소와 키를 자동 입력했습니다! 이메일과 비밀번호로 로그인하세요.');
      return true;
    },
    [showToast],
  );

  const handleCopySupabaseShareLink = async () => {
    if (!supabaseConfig.projectUrl || !supabaseConfig.anonKey) return;
    const shareUrl = buildSupabaseShareLink(supabaseConfig.projectUrl, supabaseConfig.anonKey);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('배우자용 Supabase 연결 링크를 복사했습니다! (비밀번호 미포함)');
    } catch {
      showToast('링크 복사에 실패했습니다. URL과 키를 직접 복사해 주세요.', 'err');
    }
  };

  const handleCopyPcBookmarkLink = async () => {
    if (!supabaseConfig.projectUrl || !supabaseConfig.anonKey) return;
    const bookmarkUrl = buildSupabaseShareLink(
      supabaseConfig.projectUrl,
      supabaseConfig.anonKey,
      supabaseConfig.userEmail,
    );
    try {
      await navigator.clipboard.writeText(bookmarkUrl);
      showToast(
        'PC 즐겨찾기용 빠른 로그인 링크를 복사했습니다! (비밀번호 미포함 · 주소창에 붙여넣어 즐겨찾기 하세요)',
      );
    } catch {
      showToast('링크 복사에 실패했습니다.', 'err');
    }
  };

  const handleConnectSupabase = async (params: {
    projectUrl: string;
    anonKey: string;
    email: string;
    password: string;
    sessionOnly: boolean;
  }) => {
    if (!params.projectUrl.startsWith('https://')) {
      showToast('https:// 로 시작하는 Supabase Project URL을 입력해 주세요.', 'err');
      return;
    }
    setSyncing(true);
    try {
      const candidate = new SupabaseRepository({
        projectUrl: params.projectUrl,
        anonKey: params.anonKey,
        sessionOnly: params.sessionOnly,
      });
      const loggedInEmail = await candidate.signInWithPassword(params.email, params.password);
      const snapshot = await candidate.loadAllSnapshot();
      const nextSbConfig: SavedSupabaseConnection = {
        enabled: true,
        projectUrl: params.projectUrl,
        anonKey: params.anonKey,
        userEmail: loggedInEmail,
        sessionOnly: params.sessionOnly,
        lastSyncedAt: formatNowTime(),
      };
      saveSupabaseConnection(nextSbConfig);
      setSupabaseConfig(nextSbConfig);
      setCodeMaster(snapshot.codeMaster);
      setOpeningBalances(snapshot.openingBalances);
      setEntries(snapshot.entries);
      setPcPlans(snapshot.pcMonthlyPlans);
      const now = new Date();
      setYear(now.getFullYear());
      setMonth(now.getMonth() + 1);
      setSelectedDay(now.getDate());
      showToast(`Supabase DB 연결 성공! (${snapshot.entries.length}건 조회됨)`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `DB 로그인 실패: ${err.message}`
          : 'Supabase DB 로그인에 실패했습니다.',
        'err',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncSupabase = async () => {
    if (!supabaseConfig.enabled) return;
    const ok = await loadFromRepository(activeRepository, false);
    if (ok) {
      showToast('Supabase DB에서 최신 내역을 불러왔습니다.');
    }
  };

  const handleDisconnectSupabase = async () => {
    setSyncing(true);
    try {
      if (activeRepository instanceof SupabaseRepository) {
        await activeRepository.signOut().catch(() => {});
      }
      const nextSbConfig: SavedSupabaseConnection = supabaseConfig.sessionOnly
        ? {
            enabled: false,
            projectUrl: '',
            anonKey: '',
            userEmail: '',
            sessionOnly: false,
            lastSyncedAt: '',
          }
        : {
            ...supabaseConfig,
            enabled: false,
            lastSyncedAt: '',
          };
      saveSupabaseConnection(nextSbConfig);
      setSupabaseConfig(nextSbConfig);
      setOpeningBalances([]);
      const fallbackSheets = sheetsConfig.mode === 'sheets';
      if (!fallbackSheets) {
        setYear(2027);
        setMonth(1);
        setSelectedDay(5);
      }
      const nextRepo =
        fallbackSheets && sheetsConfig.webAppUrl
          ? new GoogleSheetsRepository({ webAppUrl: sheetsConfig.webAppUrl, pin: sheetsConfig.pin })
          : localRepository;
      await loadFromRepository(nextRepo, fallbackSheets);
      showToast(
        fallbackSheets
          ? 'Supabase 로그아웃 완료. Google 시트 모드로 전환했습니다.'
          : 'Supabase 로그아웃 완료. 로컬 더미 모드로 돌아왔습니다.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleMigrateSheetsToSupabase = async () => {
    if (!supabaseConfig.enabled || !(activeRepository instanceof SupabaseRepository)) {
      showToast('먼저 Supabase DB에 로그인해 주세요.', 'err');
      return;
    }
    if (!sheetsConfig.webAppUrl) {
      showToast('아래 Google 시트 연동 칸에 웹앱 URL과 암호를 먼저 입력해 주세요.', 'err');
      return;
    }
    setSyncing(true);
    try {
      const sheetsRepo = new GoogleSheetsRepository({
        webAppUrl: sheetsConfig.webAppUrl,
        pin: sheetsConfig.pin,
      });
      const snapshot = await sheetsRepo.loadAllSnapshot();
      const result = await activeRepository.importFromSnapshot(snapshot);
      await loadFromRepository(activeRepository, false);
      const skipNote = result.skippedCount > 0 ? ` (미완성 ${result.skippedCount}건 제외)` : '';
      showToast(
        `이관 완료! 원장 ${result.entriesCount}건 · 기초잔액 ${result.openingCount}건 · 월정산 ${result.planCount}건${skipNote}`,
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? `데이터 이관 실패: ${err.message}`
          : 'Google 시트 → Supabase 이관 중 오류가 발생했습니다.',
        'err',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!sheetsConfig.webAppUrl) return;
    const shareUrl = buildSpouseShareLink(sheetsConfig.webAppUrl);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('배우자용 연결 링크를 복사했습니다! 카톡으로 보내주세요.');
    } catch {
      showToast('링크 복사에 실패했습니다. 설정의 URL을 직접 복사해 주세요.', 'err');
    }
  };

  const handleConnectSheets = async (webAppUrl: string, pin: string) => {
    if (!webAppUrl.startsWith('https://')) {
      showToast('https:// 로 시작하는 Apps Script 웹앱 URL을 입력해 주세요.', 'err');
      return;
    }
    if (!webAppUrl.includes('script.google.com/macros/s/')) {
      showToast(
        '로그인 주소가 아닌 script.google.com/macros/s/.../exec 웹앱 주소를 입력해 주세요.',
        'err',
      );
      return;
    }
    setSyncing(true);
    try {
      if (sheetsConfig.webAppUrl !== webAppUrl) {
        updatePendingOps(() => []);
        clearSheetsSyncCache();
      }
      const candidate = new GoogleSheetsRepository({ webAppUrl, pin });
      const snapshot = await candidate.loadAllSnapshot();
      const nextConfig: SavedSheetsConnection = {
        ...sheetsConfig,
        mode: 'sheets',
        webAppUrl,
        pin,
        lastSyncedAt: formatNowTime(),
      };
      saveSheetsConnection(nextConfig);
      if (supabaseConfig.enabled) {
        const disabledSb: SavedSupabaseConnection = { ...supabaseConfig, enabled: false };
        saveSupabaseConnection(disabledSb);
        setSupabaseConfig(disabledSb);
      }
      saveCachedSheetsEntries(snapshot.entries);
      saveCachedOpeningBalances(snapshot.openingBalances);
      setSheetsConfig(nextConfig);
      setCodeMaster(snapshot.codeMaster);
      setOpeningBalances(snapshot.openingBalances);
      setEntries(applyOpsToEntries(snapshot.entries, pendingOpsRef.current));
      setPcPlans(snapshot.pcMonthlyPlans);
      const now = new Date();
      setYear(now.getFullYear());
      setMonth(now.getMonth() + 1);
      setSelectedDay(now.getDate());
      showToast(`Google 시트 사본 연결 성공! (${snapshot.entries.length}건 동기화)`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `연결 실패: ${err.message}`
          : 'Google 시트 연결에 실패했습니다. URL과 암호를 확인해 주세요.',
        'err',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleChangeSyncMode = (nextMode: SheetSyncMode) => {
    const updated: SavedSheetsConnection = {
      ...sheetsConfig,
      syncMode: nextMode,
    };
    saveSheetsConnection(updated);
    setSheetsConfig(updated);
    if (nextMode === 'instant_bg' && pendingOpsRef.current.length > 0) {
      void flushOutbox({ showSuccessToast: true });
    }
    showToast(
      nextMode === 'batch_1m'
        ? '1분 배치 전송 모드로 변경했습니다. 모아서 한 번에 전송합니다.'
        : '즉시 백그라운드 전송 모드로 변경했습니다.',
    );
  };

  const handleSyncSheets = async () => {
    if (sheetsConfig.mode !== 'sheets') return;
    const ok = await loadFromRepository(activeRepository, true);
    if (ok) {
      showToast('Google 시트에서 최신 내역을 불러왔습니다.');
    }
  };

  const handleDisconnectSheets = async () => {
    updatePendingOps(() => []);
    clearSheetsSyncCache();
    setOpeningBalances([]);
    setYear(2027);
    setMonth(1);
    setSelectedDay(5);
    const nextConfig: SavedSheetsConnection = {
      ...sheetsConfig,
      mode: 'local',
      lastSyncedAt: '',
    };
    saveSheetsConnection(nextConfig);
    setSheetsConfig(nextConfig);
    await loadFromRepository(localRepository, false);
    showToast('연결을 해제하고 로컬 더미 모드로 돌아왔습니다.');
  };

  const handlePrevMonth = () => {
    setDaySheetOpen(false);
    setSelectedDay(1);
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setDaySheetOpen(false);
    setSelectedDay(1);
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const handleOpenNewModal = () => {
    setEditingEntry(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (entry: JournalEntry) => {
    setDaySheetOpen(false);
    setEditingEntry(entry);
    setModalOpen(true);
  };

  const handleSaveEntry = async (draft: EntryDraft, target: JournalEntry | null) => {
    if (!supabaseConfig.enabled && sheetsConfig.mode === 'sheets') {
      const targetCounterpart =
        target?.transferGroupId
          ? entries.find(
              (e) => e.transferGroupId === target.transferGroupId && e.id !== target.id,
            ) ?? null
          : null;
      const op = buildSyncOpFromDraft(draft, target, targetCounterpart);
      setEntries((prev) => applyOpToEntries(prev, op));
      const nextQueue = updatePendingOps((prev) => [...prev, op]);
      setYear(draft.year);
      setMonth(draft.month);
      setSelectedDay(draft.day);

      if (sheetsConfig.syncMode === 'batch_1m') {
        showToast(`저장 완료! (1분 배치 대기 ${nextQueue.length}건)`);
      } else {
        showToast('즉시 저장되었습니다. (시트 자동 반영 중)');
        void flushOutbox();
      }
      return;
    }

    if (target) {
      const updated = target.transferGroupId
        ? await activeRepository.updateTransferPair(target.transferGroupId, draft)
        : await activeRepository.updateEntry(target.id, draft);
      setEntries(updated);
      showToast(
        draft.mode === 'transfer'
          ? '이체 내역(2줄)을 수정했습니다.'
          : '가계부 내역을 수정했습니다.',
      );
    } else if (draft.mode === 'transfer') {
      await activeRepository.addTransferPair(draft);
      setEntries(await activeRepository.getEntries());
      showToast('이체 내역 2줄이 저장되었습니다.');
    } else {
      await activeRepository.addEntry(draft);
      setEntries(await activeRepository.getEntries());
      showToast('새 내역이 저장되었습니다.');
    }
    setYear(draft.year);
    setMonth(draft.month);
    setSelectedDay(draft.day);
  };

  const handleDeleteEntry = async (target: JournalEntry) => {
    if (sheetsConfig.mode === 'sheets') {
      const targetCounterpart =
        target.transferGroupId
          ? entries.find(
              (e) => e.transferGroupId === target.transferGroupId && e.id !== target.id,
            ) ?? null
          : null;
      const op = buildDeleteSyncOp(target, targetCounterpart);
      setEntries((prev) => applyOpToEntries(prev, op));
      const nextQueue = updatePendingOps((prev) => [...prev, op]);

      if (sheetsConfig.syncMode === 'batch_1m') {
        showToast(
          target.transferGroupId
            ? `이체 2줄 삭제 완료 (배치 대기 ${nextQueue.length}건)`
            : `삭제 완료 (배치 대기 ${nextQueue.length}건)`,
        );
      } else {
        showToast(
          target.transferGroupId
            ? '이체 2줄이 삭제되었습니다. (시트 자동 반영 중)'
            : '내역이 삭제되었습니다. (시트 자동 반영 중)',
        );
        void flushOutbox();
      }
      return;
    }

    const next = await activeRepository.deleteEntry(target.id);
    setEntries(next);
    showToast(
      target.transferGroupId
        ? '이체 쌍 전표 2줄을 함께 삭제했습니다.'
        : '내역을 삭제했습니다.',
    );
  };

  const handleExportJson = async () => {
    const payload = await activeRepository.exportBackup();
    const filename = `ledger_backup_${year}${pad2(month)}.json`;
    triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json');
    showToast('전체 백업 JSON 파일을 내려받았습니다.');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      await activeRepository.importBackup(parsed);
      await loadFromRepository(
        activeRepository,
        !supabaseConfig.enabled && sheetsConfig.mode === 'sheets',
      );
      showToast(`백업에서 ${parsed.entries.length}건의 기록을 복원했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '올바른 JSON 백업 파일이 아닙니다.', 'err');
    }
  };

  const handleExportCsv = () => {
    const csvBody = exportEntriesToCsv(entries, codeMaster, year);
    const bom = '\uFEFF';
    triggerDownload(`ledger_${year}.csv`, bom + csvBody, 'text/csv;charset=utf-8;');
    showToast(`${year}년 사용일지 CSV 파일을 내려받았습니다.`);
  };

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = importEntriesFromCsv(text, codeMaster, year);
      if (parsed.length === 0) {
        showToast('불러올 거래 행이 없습니다.', 'err');
        return;
      }
      if (!supabaseConfig.enabled && sheetsConfig.mode === 'sheets') {
        const op: PendingSyncOp = {
          opId: `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'addEntries',
          entries: parsed,
          createdAt: Date.now(),
        };
        setEntries((prev) => applyOpToEntries(prev, op));
        updatePendingOps((prev) => [...prev, op]);
        showToast(`CSV ${parsed.length}건 반영 완료! (시트 전송 중)`);
        void flushOutbox({ showSuccessToast: true });
        return;
      }
      const next = await activeRepository.appendImportedEntries(parsed);
      setEntries(next);
      showToast(`CSV에서 ${parsed.length}건의 내역을 불러왔습니다.`);
    } catch {
      showToast('CSV 파일을 읽는 중 오류가 발생했습니다.', 'err');
    }
  };

  const handleResetToSeed = async () => {
    await localRepository.resetToSeed();
    await loadFromRepository(localRepository, false);
    setSelectedAssetCode(null);
    setDaySheetOpen(false);
    setYear(2027);
    setMonth(1);
    setSelectedDay(5);
    showToast('가짜 테스트 데이터를 초기 상태로 되돌렸습니다.');
  };

  const counterpartEntry = editingEntry?.transferGroupId
    ? entries.find(
        (e) => e.transferGroupId === editingEntry.transferGroupId && e.id !== editingEntry.id,
      ) ?? null
    : null;

  const daysInMonth = new Date(year, month, 0).getDate();
  const yearsSummary = Array.from(new Set(entries.map((e) => e.year)))
    .sort((a, b) => a - b)
    .map((y) => `${y}년`)
    .join(', ');

  const isSupabaseConnected = supabaseConfig.enabled;
  const isSheetsConnected = !isSupabaseConnected && sheetsConfig.mode === 'sheets';
  const isRemoteConnected = isSupabaseConnected || isSheetsConnected;

  const headerTitle =
    activeTab === 'ledger'
      ? '가계부'
      : activeTab === 'assets'
        ? '자산'
        : activeTab === 'stats'
          ? '통계'
          : activeTab === 'plan'
            ? '월정산'
            : activeTab === 'master'
              ? '기준정보'
              : activeTab === 'codes'
                ? '코드관리'
                : '설정';

  return (
    <div className="min-h-[100dvh] pt-[var(--ios-top-edge,0px)] md:pt-0 md:h-[100dvh] md:overflow-hidden bg-[#f2f2f7] dark:bg-black md:bg-white md:dark:bg-[#191919] text-[#1c1c1e] dark:text-[#f2f2f7] flex flex-col md:flex-row">
      {/* iOS 홈화면 PWA 상단 블러 방지용 불투명 고정 바 */}
      <div className="ios-edge-bar bg-white dark:bg-[#1c1c1e]" aria-hidden="true" />

      {/* 데스크톱 좌측 사이드바 (심플 노션 스타일 · 설정 하단 고정) */}
      <aside className="hidden md:flex md:h-full md:w-56 md:flex-col md:shrink-0 bg-[#f7f7f5] dark:bg-[#202020] border-r border-[#e8e8e5] dark:border-[#2f2f2f] p-3 justify-between text-[#37352f] dark:text-[#e6e6e4]">
        <div className="space-y-4">
          <div className="px-2 py-1">
            <div className="text-[15px] font-semibold tracking-tight">부부가계부</div>
            <div
              className={`text-[11px] mt-0.5 flex items-center gap-1.5 ${
                isRemoteConnected
                  ? 'text-[#2b6f47] dark:text-[#57c283]'
                  : 'text-[#787774] dark:text-[#9b9a97]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isRemoteConnected ? 'bg-[#34a853]' : 'bg-[#b4b4b0]'
                }`}
              />
              {isSupabaseConnected
                ? 'Supabase DB'
                : isSheetsConnected
                  ? 'Google 시트'
                  : '더미 데이터'}
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenNewModal}
            className="w-full py-2 px-2.5 rounded-md bg-white dark:bg-[#2b2b2b] border border-[#e3e3e0] dark:border-[#383838] text-[#37352f] dark:text-[#e6e6e4] font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#efefec] dark:hover:bg-[#333333] transition"
          >
            <Plus className="w-3.5 h-3.5" />
            새 거래 입력
          </button>

          <nav className="space-y-0.5" aria-label="데스크톱 메뉴">
            <div className="px-2 pb-1 text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]">
              워크스페이스
            </div>
            {NAV_ITEMS.filter((item) => item.key !== 'settings').map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateTab(key, null)}
                  className={`w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-[13px] cursor-pointer transition ${
                    active
                      ? 'bg-[#e8e8e4] dark:bg-[#2f2f2f] text-[#37352f] dark:text-white font-semibold'
                      : 'text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2a2a2a] font-medium'
                  }`}
                >
                  <Icon className="w-4 h-4 opacity-75" strokeWidth={1.75} />
                  <span>{label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => navigateTab('plan')}
              className={`w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-[13px] cursor-pointer transition ${
                activeTab === 'plan'
                  ? 'bg-[#e8e8e4] dark:bg-[#2f2f2f] text-[#37352f] dark:text-white font-semibold'
                  : 'text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2a2a2a] font-medium'
              }`}
            >
              <Calculator className="w-4 h-4 opacity-75" strokeWidth={1.75} />
              <span>월정산</span>
            </button>

            <div className="pt-4 pb-1 px-2 text-[11px] font-medium text-[#787774] dark:text-[#9b9a97]">
              관리 (PC 전용)
            </div>
            {PC_ADMIN_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateTab(key)}
                  className={`w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-[13px] cursor-pointer transition ${
                    active
                      ? 'bg-[#e8e8e4] dark:bg-[#2f2f2f] text-[#37352f] dark:text-white font-semibold'
                      : 'text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2a2a2a] font-medium'
                  }`}
                >
                  <Icon className="w-4 h-4 opacity-75" strokeWidth={1.75} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1.5 pt-3 border-t border-[#e8e8e5] dark:border-[#2f2f2f]">
          {isSheetsConnected && pendingOps.length > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void flushOutbox({ showSuccessToast: true })}
              className="w-full py-1.5 px-2.5 rounded-md bg-[#ff9500]/15 text-[#c93400] dark:text-[#ff9f0a] font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span>대기 {pendingOps.length}건 전송</span>
            </button>
          )}

          {isRemoteConnected && (
            <button
              type="button"
              disabled={syncing}
              onClick={() =>
                void (isSupabaseConnected ? handleSyncSupabase() : handleSyncSheets())
              }
              className="w-full px-2.5 py-1.5 rounded-md text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2a2a2a] font-medium text-xs flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 opacity-75 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '동기화 중...' : '데이터 새로고침'}
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateTab('settings')}
            className={`w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-[13px] cursor-pointer transition ${
              activeTab === 'settings'
                ? 'bg-[#e8e8e4] dark:bg-[#2f2f2f] text-[#37352f] dark:text-white font-semibold'
                : 'text-[#5a5854] dark:text-[#b8b8b5] hover:bg-[#efefec] dark:hover:bg-[#2a2a2a] font-medium'
            }`}
          >
            <Settings className="w-4 h-4 opacity-75" strokeWidth={1.75} />
            <span>설정</span>
          </button>
        </div>
      </aside>

      {/* 메인 콘텐츠 컬럼 */}
      <div className="flex-1 flex flex-col min-w-0 md:min-h-0">
        {/* 모바일 상단 헤더 (문서 스크롤 + 불투명 sticky로 iOS 26 상단 블러 방지) */}
        <header className="md:hidden sticky top-[var(--ios-top-edge,0px)] bg-white dark:bg-[#1c1c1e] border-b border-[#e5e5ea] dark:border-[#2c2c2e] px-4 py-2.5 flex items-center justify-between shrink-0 z-20">
          <h1 className="text-lg font-bold tracking-tight">{headerTitle}</h1>
          <div className="flex items-center gap-2">
            {isSheetsConnected && pendingOps.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void flushOutbox({ showSuccessToast: true })}
                className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-[#ff9500]/15 text-[#c93400] dark:text-[#ff9f0a] cursor-pointer disabled:opacity-50"
              >
                {syncing ? '전송 중' : `대기 ${pendingOps.length}건`}
              </button>
            )}
            {isRemoteConnected && (
              <button
                type="button"
                aria-label={isSupabaseConnected ? 'DB 새로고침' : '시트 새로고침'}
                disabled={syncing}
                onClick={() =>
                  void (isSupabaseConnected ? handleSyncSupabase() : handleSyncSheets())
                }
                className="p-1.5 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#007aff] dark:text-[#409cff] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                isRemoteConnected
                  ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#30d158]'
                  : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d]'
              }`}
            >
              {isSupabaseConnected ? 'DB 연결' : isSheetsConnected ? '시트 연결' : '더미 모드'}
            </span>
          </div>
        </header>

        {/* 토스트 알림 */}
        {toast && (
          <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 right-20 md:right-auto md:bottom-auto md:top-4 md:left-1/2 md:-translate-x-1/2 z-50 md:w-full md:max-w-md pointer-events-none">
            <div
              className={`rounded-2xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg text-center ${
                toast.kind === 'err'
                  ? 'bg-[#ff3b30]'
                  : 'bg-[#1c1c1e] dark:bg-[#2c2c2e] dark:border dark:border-[#38383a]'
              }`}
            >
              {toast.msg}
            </div>
          </div>
        )}

        <main
          ref={mainScrollRef}
          className={`flex-1 flex flex-col md:block md:min-h-0 w-full mx-auto bg-[#f2f2f7] dark:bg-black md:max-w-none md:bg-white md:dark:bg-[#191919] ${
            activeTab === 'ledger' || activeTab === 'assets'
              ? 'max-w-2xl md:h-full md:overflow-hidden md:pb-0'
              : activeTab === 'plan' || activeTab === 'master' || activeTab === 'codes'
                ? 'max-w-6xl md:overflow-y-auto md:pb-8'
                : 'max-w-2xl md:overflow-y-auto md:pb-8'
          }`}
        >
          {activeTab === 'ledger' && (
            <LedgerCalendarPage
              year={year}
              month={month}
              selectedDay={selectedDay}
              daySheetOpen={daySheetOpen}
              entries={entries}
              codeMaster={codeMaster}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onSelectDay={(d) => {
                setSelectedDay(d);
                if (!isDesktop) {
                  setDaySheetOpen(true);
                }
              }}
              onChangeDay={(d) => setSelectedDay(d)}
              onAddNew={handleOpenNewModal}
              onEditEntry={handleOpenEditModal}
            />
          )}

          {activeTab === 'assets' && (
            <AssetsPage
              currentYear={isRemoteConnected ? new Date().getFullYear() : 2027}
              currentMonth={isRemoteConnected ? new Date().getMonth() + 1 : 1}
              selectedCode={selectedAssetCode}
              codeMaster={codeMaster}
              entries={entries}
              openingBalances={openingBalances}
              onSelectAccount={(nextCode) => {
                setSelectedAssetCode(nextCode);
                scrollToTop();
              }}
              onEditEntry={handleOpenEditModal}
              onAddNew={(accountCode) => {
                setSelectedAssetCode(accountCode);
                handleOpenNewModal();
              }}
              onScrollReset={scrollToTop}
            />
          )}

          {activeTab === 'stats' && (
            <StatsPage
              year={year}
              month={month}
              codeMaster={codeMaster}
              entries={entries}
              openingBalances={openingBalances}
              pcPlans={pcPlans}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
            />
          )}

          {activeTab === 'plan' && (
            <div className="md:max-w-6xl md:mx-auto">
              <MonthlyPlanPage
                repository={
                  isSupabaseConnected && activeRepository instanceof SupabaseRepository
                    ? activeRepository
                    : null
                }
                year={year}
                month={month}
                onPrevMonth={handlePrevMonth}
                onNextMonth={handleNextMonth}
                onRefreshLedger={async () => {
                  await loadFromRepository(activeRepository, false, { silent: true });
                }}
                onNotify={showToast}
              />
            </div>
          )}

          {activeTab === 'master' && (
            <div className="md:max-w-6xl md:mx-auto">
              <MasterDataPage
                repository={
                  isSupabaseConnected && activeRepository instanceof SupabaseRepository
                    ? activeRepository
                    : null
                }
                codeMaster={codeMaster}
                openingBalances={openingBalances}
                onRefreshLedger={async () => {
                  await loadFromRepository(activeRepository, false, { silent: true });
                }}
                onNotify={showToast}
              />
            </div>
          )}

          {activeTab === 'codes' && (
            <div className="md:max-w-6xl md:mx-auto">
              <CodeManagePage
                repository={
                  isSupabaseConnected && activeRepository instanceof SupabaseRepository
                    ? activeRepository
                    : null
                }
                onNotify={showToast}
              />
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              year={year}
              entryCount={entries.length}
              yearsSummary={yearsSummary}
              theme={theme}
              supabaseConfig={supabaseConfig}
              sheetsConfig={sheetsConfig}
              syncing={syncing}
              pendingCount={pendingOps.length}
              codeMaster={codeMaster}
              iosShareLinkHint={iosShareLinkHint}
              onApplySupabaseShareLink={handleApplyPastedSupabaseLink}
              onChangeTheme={(next) => {
                setTheme(next);
                showToast(
                  next === 'dark' ? '다크 모드로 전환했습니다.' : '일반 모드로 전환했습니다.',
                );
              }}
              onConnectSupabase={handleConnectSupabase}
              onSyncSupabase={handleSyncSupabase}
              onDisconnectSupabase={handleDisconnectSupabase}
              onCopySupabaseShareLink={handleCopySupabaseShareLink}
              onCopyPcBookmarkLink={handleCopyPcBookmarkLink}
              onMigrateFromSheets={handleMigrateSheetsToSupabase}
              onChangeSyncMode={handleChangeSyncMode}
              onFlushPending={() => flushOutbox({ showSuccessToast: true })}
              onConnectSheets={handleConnectSheets}
              onSyncSheets={handleSyncSheets}
              onDisconnectSheets={handleDisconnectSheets}
              onCopyShareLink={handleCopyShareLink}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onExportCsv={handleExportCsv}
              onImportCsv={handleImportCsv}
              onResetToSeed={handleResetToSeed}
            />
          )}
        </main>

        {/* 모바일 하단 4탭바 (불투명 sticky + 아이폰 홈 인디케이터 위로 여백 확보) */}
        <nav
          className="md:hidden sticky bottom-0 shrink-0 z-30 bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#2c2c2e] grid grid-cols-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))]"
          aria-label="모바일 하단 메뉴"
        >
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => navigateTab(key, null)}
                className={`flex flex-col items-center gap-0.5 py-0.5 cursor-pointer ${
                  active
                    ? 'text-[#007aff] dark:text-[#0a84ff] font-semibold'
                    : 'text-[#8e8e93] dark:text-[#98989d]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.8} />
                <span className="text-[11px] leading-tight">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 모바일 우하단 플로팅 + 버튼 */}
      {(activeTab === 'ledger' || activeTab === 'assets') && (
        <button
          type="button"
          aria-label="가계부 입력"
          onClick={handleOpenNewModal}
          className="md:hidden fixed right-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 w-13 h-13 rounded-full bg-[#007aff] dark:bg-[#0a84ff] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* ① 가계부 하단 일자 상세 패널 (모바일 전용 · PC는 우측 고정 패널 사용) */}
      <DayDetailSheet
        open={!isDesktop && activeTab === 'ledger' && daySheetOpen}
        year={year}
        month={month}
        day={selectedDay}
        daysInMonth={daysInMonth}
        entries={entries}
        codeMaster={codeMaster}
        onClose={() => setDaySheetOpen(false)}
        onChangeDay={(nextDay) => setSelectedDay(nextDay)}
        onAddNew={() => {
          setDaySheetOpen(false);
          handleOpenNewModal();
        }}
        onEditEntry={handleOpenEditModal}
      />

      {/* ⑤ 가계부 입력 모달 */}
      <EntryModal
        open={modalOpen}
        codeMaster={codeMaster}
        editingEntry={editingEntry}
        counterpartEntry={counterpartEntry}
        defaultYear={year}
        defaultMonth={month}
        defaultDay={selectedDay}
        defaultAccountCode={selectedAssetCode ?? 'C'}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEntry}
        onDelete={handleDeleteEntry}
      />
    </div>
  );
}
