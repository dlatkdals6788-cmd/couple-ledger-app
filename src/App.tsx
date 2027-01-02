import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calculator,
  CalendarDays,
  Database,
  Plus,
  RefreshCw,
  Settings,
  Table2,
  Tags,
  Wallet,
} from 'lucide-react';
import { DayDetailSheet } from './components/DayDetailSheet';
import { EntryModal } from './components/EntryModal';
import { QuickLoginModal } from './components/QuickLoginModal';
import { parseAndValidateBackupJson } from './domain/backup';
import { exportEntriesToCsv, importEntriesFromCsv } from './domain/csv';
import type { PlanOwner } from './domain/ownerOrder';
import { useIsDesktop } from './hooks/useIsDesktop';
import { AssetsPage } from './pages/AssetsPage';
import { CodeManagePage } from './pages/CodeManagePage';
import { JournalLedgerPage } from './pages/JournalLedgerPage';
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
import type { CodeDetailItem, PlanItemMaster } from './types/master';
import { checkAndApplyAppUpdate, consumeJustUpdatedNotice } from './utils/autoUpdate';
import { stepCalendarDate } from './utils/dateInput';
import { pad2 } from './utils/format';
import {
  buildNavHistoryState,
  resolveMobilePopAction,
  type AppTab,
  type BubuNavHistoryState,
} from './utils/mobileHistory';
import {
  consumeSharedSheetUrlFromQuery,
  loadSheetsConnection,
  saveSheetsConnection,
  type SavedSheetsConnection,
} from './utils/sheetsConfig';
import {
  APP_VERSION,
  buildSupabaseShareLink,
  clearLegacyLocalSupabaseAuth,
  clearPcSessionUnlocked,
  consumeSharedSupabaseFromQuery,
  isPcSessionUnlocked,
  isPcWebEnvironment,
  loadInitialSupabaseConnectionForEnv,
  loadSupabaseConnection,
  markPcSessionUnlocked,
  parseSupabaseShareLink,
  saveSupabaseConnection,
  type SavedSupabaseConnection,
} from './utils/supabaseConfig';
import {
  applyOpsToEntries,
  applyOpToEntries,
  buildDeleteSyncOp,
  buildSyncOpFromDraft,
  loadCachedOpeningBalances,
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


const localRepository = new LocalStorageRepository();

const NAV_ITEMS: readonly { key: 'ledger' | 'assets' | 'journal' | 'plan' | 'stats' | 'settings'; label: string; icon: typeof CalendarDays }[] = [
  { key: 'ledger', label: '가계부', icon: CalendarDays },
  { key: 'assets', label: '자산', icon: Wallet },
  { key: 'journal', label: '사용일지', icon: Table2 },
  { key: 'plan', label: '월정산', icon: Calculator },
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
  const initialBootRef = useRef<ReturnType<typeof loadInitialSupabaseConnectionForEnv> | null>(null);
  if (!initialBootRef.current) {
    initialBootRef.current = loadInitialSupabaseConnectionForEnv();
  }
  const initialBoot = initialBootRef.current;

  const [activeTab, setActiveTab] = useState<AppTab>('ledger');
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [supabaseConfig, setSupabaseConfig] = useState<SavedSupabaseConnection>(
    () => initialBoot.config,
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
  const [calendarAccountFilter, setCalendarAccountFilter] = useState<AccountCode | 'ALL'>('ALL');
  const [demoPreviewMode, setDemoPreviewMode] = useState(false);

  const [codeMaster, setCodeMaster] = useState<readonly CodeMasterItem[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceItem[]>(() =>
    !supabaseConfig.enabled && sheetsConfig.mode === 'sheets' ? loadCachedOpeningBalances() : [],
  );
  const [pcPlans, setPcPlans] = useState<PcMonthlySettlementPlan[]>([]);
  const [planItemMasters, setPlanItemMasters] = useState<PlanItemMaster[]>([]);
  const [codeDetails, setCodeDetails] = useState<CodeDetailItem[]>([]);
  const [currentUserOwner, setCurrentUserOwner] = useState<PlanOwner>('상민');
  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>(() => loadOutbox());

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [quickLoginOpen, setQuickLoginOpen] = useState(() => initialBoot.needsPcPasswordUnlock);
  const [quickLoginError, setQuickLoginError] = useState('');

  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);
  const [iosShareLinkHint, setIosShareLinkHint] = useState(false);

  const pendingOpsRef = useRef<PendingSyncOp[]>(pendingOps);
  const isFlushingRef = useRef(false);
  const flushAgainRef = useRef(false);
  const lastUpdateCheckRef = useRef(0);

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

  const supabaseRepository: SupabaseRepository | null = useMemo(() => {
    if (supabaseConfig.enabled && supabaseConfig.projectUrl && supabaseConfig.anonKey) {
      return new SupabaseRepository({
        projectUrl: supabaseConfig.projectUrl,
        anonKey: supabaseConfig.anonKey,
        sessionOnly: supabaseConfig.sessionOnly,
      });
    }
    return null;
  }, [
    supabaseConfig.enabled,
    supabaseConfig.projectUrl,
    supabaseConfig.anonKey,
    supabaseConfig.sessionOnly,
  ]);

  const activeRepository: LedgerRepository = useMemo(() => {
    if (demoPreviewMode) {
      return localRepository;
    }
    if (supabaseRepository) {
      return supabaseRepository;
    }
    if (sheetsConfig.mode === 'sheets' && sheetsConfig.webAppUrl) {
      return new GoogleSheetsRepository({
        webAppUrl: sheetsConfig.webAppUrl,
        pin: sheetsConfig.pin,
      });
    }
    return localRepository;
  }, [
    demoPreviewMode,
    supabaseRepository,
    sheetsConfig.mode,
    sheetsConfig.webAppUrl,
    sheetsConfig.pin,
  ]);

  useEffect(() => {
    applyThemeToDocument(theme);
    saveTheme(theme);
  }, [theme]);

  const mainScrollRef = useRef<HTMLElement>(null);
  const isDesktopRef = useRef(isDesktop);
  const activeTabRef = useRef<AppTab>(activeTab);
  const selectedAssetCodeRef = useRef<AccountCode | null>(selectedAssetCode);
  const modalOpenRef = useRef(modalOpen);
  const mobileOverlayBackRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    isDesktopRef.current = isDesktop;
  }, [isDesktop]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    selectedAssetCodeRef.current = selectedAssetCode;
  }, [selectedAssetCode]);

  useEffect(() => {
    modalOpenRef.current = modalOpen;
  }, [modalOpen]);

  const scrollToTop = useCallback(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }, []);

  const handleMobileOverlayChange = useCallback((closeFn: (() => void) | null) => {
    mobileOverlayBackRef.current = closeFn;
  }, []);

  const handleSelectAssetAccount = useCallback(
    (nextCode: AccountCode | null) => {
      selectedAssetCodeRef.current = nextCode;
      setSelectedAssetCode(nextCode);
      scrollToTop();
    },
    [scrollToTop],
  );

  const [navResetToken, setNavResetToken] = useState(0);
  const isRemoteMode = !demoPreviewMode && (supabaseConfig.enabled || sheetsConfig.mode === 'sheets');

  const getHomeDate = useCallback(() => {
    if (isRemoteMode) {
      const now = new Date();
      return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    }
    return { year: 2027, month: 1, day: 5 };
  }, [isRemoteMode]);

  const handleGoToday = useCallback(() => {
    const home = getHomeDate();
    setYear(home.year);
    setMonth(home.month);
    setSelectedDay(home.day);
    setNavResetToken((t) => t + 1);
  }, [getHomeDate]);

  const handleOpenPlanMonth = useCallback(
    (targetMonth: number) => {
      activeTabRef.current = 'plan';
      selectedAssetCodeRef.current = null;
      mobileOverlayBackRef.current = null;

      setActiveTab('plan');
      setMonth(targetMonth);
      setDaySheetOpen(false);
      setSelectedAssetCode(null);
      scrollToTop();

      if (!isDesktopRef.current || typeof window === 'undefined' || !window.history?.pushState) {
        return;
      }
      const nextState = buildNavHistoryState('plan', null, null);
      const curState = window.history.state as Partial<BubuNavHistoryState> | null;
      if (curState?.__bubuNav && curState.tab === 'plan') {
        return;
      }
      window.history.pushState(nextState, '', window.location.href);
    },
    [scrollToTop],
  );

  const navigateTab = useCallback(
    (nextTab: AppTab, nextAssetCode: AccountCode | null = null, pushHistory = true) => {
      const targetAsset = nextTab === 'assets' ? nextAssetCode : null;
      const home = getHomeDate();
      activeTabRef.current = nextTab;
      selectedAssetCodeRef.current = targetAsset;
      mobileOverlayBackRef.current = null;

      setActiveTab(nextTab);
      setYear(home.year);
      setMonth(home.month);
      setSelectedDay(home.day);
      setNavResetToken((t) => t + 1);
      setDaySheetOpen(false);
      setSelectedAssetCode(targetAsset);
      scrollToTop();

      // 모바일에서는 브라우저 히스토리에 탭/하위 화면을 쌓지 않음 (iOS 흰 화면 먹통 및 탭 간 뒤로/앞으로가기 방지)
      if (!isDesktopRef.current || typeof window === 'undefined' || !window.history?.pushState) {
        return;
      }

      if (pushHistory) {
        const nextState = buildNavHistoryState(nextTab, targetAsset, null);
        const curState = window.history.state as Partial<BubuNavHistoryState> | null;
        if (
          curState?.__bubuNav &&
          curState.tab === nextTab &&
          (curState.assetCode ?? null) === targetAsset
        ) {
          return;
        }
        window.history.pushState(nextState, '', window.location.href);
      }
    },
    [scrollToTop, getHomeDate],
  );

  // PC 전용 브라우저 뒤로가기 제어 (빈 화면 이탈 방지 + 이전 작업 탭 복귀)
  // 모바일(iOS Safari/PWA)에서는 popstate 중 pushState 호출이 흰 화면 먹통을 유발하므로 건드리지 않음
  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined' || !window.history?.replaceState) return;
    const initState = window.history.state as Partial<BubuNavHistoryState> | null;
    if (!initState?.__bubuNav) {
      const baseState = buildNavHistoryState('ledger', null, null);
      window.history.replaceState(baseState, '', window.location.href);
      window.history.pushState(baseState, '', window.location.href);
    }

    const handlePopState = (event: PopStateEvent) => {
      if (!isDesktopRef.current) return;
      const st = event.state as Partial<BubuNavHistoryState> | null;
      if (st?.__bubuNav && st.tab) {
        setModalOpen(false);
        setDaySheetOpen(false);
        setActiveTab(st.tab);
        setSelectedAssetCode(st.tab === 'assets' ? st.assetCode ?? null : null);
        scrollToTop();
      } else {
        // 앱 최초 히스토리 바깥으로 나가려는 경우 빈 페이지 이탈 방지
        window.history.pushState(
          buildNavHistoryState('ledger', null, null),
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
  }, [isDesktop, scrollToTop]);

  // 모바일 전용 안전 스와이프 뒤로가기 (브라우저 히스토리 미사용)
  // - 왼쪽 가장자리에서 오른쪽으로 쓸 때 상위→하위 진입 화면(자산→통장 상세, 설정→기준정보 조회)만 상위로 복귀
  // - 최상위 탭 이동/앞으로가기/입력 모달 닫기는 수행하지 않음
  useEffect(() => {
    if (isDesktop || typeof window === 'undefined') return;
    let startX: number | null = null;
    let startY: number | null = null;

    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch || touch.clientX > 36) {
        startX = null;
        startY = null;
        return;
      }
      startX = touch.clientX;
      startY = touch.clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (startX === null || startY === null) return;
      const touch = e.changedTouches[0];
      const dx = touch ? touch.clientX - startX : 0;
      const dy = touch ? touch.clientY - startY : 0;
      startX = null;
      startY = null;

      if (dx < 60 || dx <= Math.abs(dy) * 1.4) return;

      const action = resolveMobilePopAction({
        activeTab: activeTabRef.current,
        selectedAssetCode: selectedAssetCodeRef.current,
        modalOpen: modalOpenRef.current,
        hasOverlayBack: mobileOverlayBackRef.current !== null,
      });

      if (action === 'closeOverlay') {
        const closeOverlay = mobileOverlayBackRef.current;
        mobileOverlayBackRef.current = null;
        closeOverlay?.();
      } else if (action === 'closeAssetDetail') {
        selectedAssetCodeRef.current = null;
        setSelectedAssetCode(null);
        setDaySheetOpen(false);
        scrollToTop();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isDesktop, scrollToTop]);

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
          setPlanItemMasters(snapshot.planItemMasters);
          setCodeDetails(snapshot.codeDetails);
          setCurrentUserOwner(snapshot.currentUserOwner ?? '상민');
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
          setPlanItemMasters([]);
          setCodeDetails([]);
          setCurrentUserOwner('상민');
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
          setPlanItemMasters([]);
          setCodeDetails([]);
          setCurrentUserOwner('상민');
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
      !demoPreviewMode && !supabaseConfig.enabled && sheetsConfig.mode === 'sheets',
    );
  }, [activeRepository, demoPreviewMode, supabaseConfig.enabled, sheetsConfig.mode, loadFromRepository]);

  // 1분 주기 자동 수신(PC 입력 내용 반영) + 앱 복귀 시 자동 수신 + 1분 배치 전송
  const lastSilentPullRef = useRef(0);
  useEffect(() => {
    if (demoPreviewMode) return;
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

  // 신규 버전 업데이트 완료 안내 토스트 (1회)
  useEffect(() => {
    const updatedVersion = consumeJustUpdatedNotice(APP_VERSION);
    if (updatedVersion) {
      showToast(`신규버전으로 업데이트 완료됐습니다! (v${updatedVersion})`);
    }
  }, [showToast]);

  // 앱 실행·복귀 시 version.json을 비교해 자동 업데이트
  useEffect(() => {
    const runCheck = (force = false) => {
      if (modalOpen || quickLoginOpen) return;
      const now = Date.now();
      if (!force && now - lastUpdateCheckRef.current < 15_000) return;
      lastUpdateCheckRef.current = now;
      void checkAndApplyAppUpdate(APP_VERSION);
    };

    runCheck(true);

    const handleVis = () => {
      if (document.visibilityState === 'visible') {
        runCheck(false);
      }
    };
    const handlePageShow = () => {
      runCheck(false);
    };

    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [modalOpen, quickLoginOpen]);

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
      const currentSb = loadSupabaseConnection();
      const sameProject =
        currentSb.enabled &&
        isPcSessionUnlocked() &&
        currentSb.projectUrl.replace(/\/+$/, '') === sharedSupabase.projectUrl.replace(/\/+$/, '') &&
        (!sharedSupabase.userEmail || currentSb.userEmail === sharedSupabase.userEmail);

      if (sameProject) {
        navigateTab('ledger', null);
        return;
      }

      setSupabaseConfig((prev) => {
        const updated: SavedSupabaseConnection = {
          ...prev,
          enabled: false,
          projectUrl: sharedSupabase.projectUrl,
          anonKey: sharedSupabase.anonKey,
          userEmail: sharedSupabase.userEmail ?? prev.userEmail,
          sessionOnly: isPcWebEnvironment() ? true : prev.sessionOnly,
        };
        saveSupabaseConnection(updated);
        return updated;
      });

      if (sharedSupabase.userEmail && !sharedSupabase.preservedForIosHomeScreen) {
        // PC 즐겨찾기 빠른 로그인: 홈 화면 위에 비밀번호 전용 팝업 띄우기
        setIosShareLinkHint(false);
        setQuickLoginError('');
        navigateTab('ledger', null);
        setQuickLoginOpen(true);
      } else if (sharedSupabase.preservedForIosHomeScreen) {
        navigateTab('settings');
        setIosShareLinkHint(true);
        showToast('아이폰 앱으로 쓰시려면 먼저 [공유 → 홈 화면에 추가] 후 홈 화면 앱에서 로그인해 주세요!');
      } else {
        navigateTab('settings');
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
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!params.projectUrl.startsWith('https://')) {
      const msg = 'https:// 로 시작하는 Supabase Project URL을 입력해 주세요.';
      showToast(msg, 'err');
      return { ok: false, error: msg };
    }
    setSyncing(true);
    try {
      const effectiveSessionOnly = isPcWebEnvironment() ? true : params.sessionOnly;
      const candidate = new SupabaseRepository({
        projectUrl: params.projectUrl,
        anonKey: params.anonKey,
        sessionOnly: effectiveSessionOnly,
      });
      const loggedInEmail = await candidate.signInWithPassword(params.email, params.password);
      if (effectiveSessionOnly) {
        clearLegacyLocalSupabaseAuth();
        markPcSessionUnlocked();
      }
      const snapshot = await candidate.loadAllSnapshot();
      const nextSbConfig: SavedSupabaseConnection = {
        enabled: true,
        projectUrl: params.projectUrl,
        anonKey: params.anonKey,
        userEmail: loggedInEmail,
        sessionOnly: effectiveSessionOnly,
        lastSyncedAt: formatNowTime(),
      };
      saveSupabaseConnection(nextSbConfig);
      setSupabaseConfig(nextSbConfig);
      setCodeMaster(snapshot.codeMaster);
      setOpeningBalances(snapshot.openingBalances);
      setEntries(snapshot.entries);
      setPcPlans(snapshot.pcMonthlyPlans);
      setPlanItemMasters(snapshot.planItemMasters);
      setCodeDetails(snapshot.codeDetails);
      setCurrentUserOwner(snapshot.currentUserOwner ?? '상민');
      const now = new Date();
      setYear(now.getFullYear());
      setMonth(now.getMonth() + 1);
      setSelectedDay(now.getDate());
      showToast(`Supabase DB 연결 성공! (${snapshot.entries.length}건 조회됨)`);
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Supabase DB 로그인에 실패했습니다.';
      showToast(`DB 로그인 실패: ${msg}`, 'err');
      return { ok: false, error: msg };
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
      clearPcSessionUnlocked();
      clearLegacyLocalSupabaseAuth();
      const nextSbConfig: SavedSupabaseConnection = {
        ...supabaseConfig,
        enabled: false,
        sessionOnly: isPcWebEnvironment() ? true : supabaseConfig.sessionOnly,
        lastSyncedAt: '',
      };
      saveSupabaseConnection(nextSbConfig);
      setSupabaseConfig(nextSbConfig);
      setDemoPreviewMode(false);
      setOpeningBalances([]);
      setPlanItemMasters([]);
      setCodeDetails([]);
      setCurrentUserOwner('상민');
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
          ? 'Supabase 로그아웃 완료. 기존 시트 모드로 전환했습니다.'
          : 'Supabase 로그아웃 완료. 로컬 더미 모드로 돌아왔습니다.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleDemoMode = (nextDemo: boolean) => {
    setDaySheetOpen(false);
    setSelectedAssetCode(null);
    setCalendarAccountFilter('ALL');
    setDemoPreviewMode(nextDemo);
    if (nextDemo) {
      setYear(2027);
      setMonth(1);
      setSelectedDay(5);
      showToast('테스트용 더미 모드로 전환했습니다. (실제 DB는 안전하게 유지됩니다)');
    } else {
      const now = new Date();
      setYear(now.getFullYear());
      setMonth(now.getMonth() + 1);
      setSelectedDay(now.getDate());
      showToast('실제 Supabase DB 모드로 복귀했습니다.');
    }
  };

  const handleSyncSheets = async () => {
    if (sheetsConfig.mode !== 'sheets') return;
    const ok = await loadFromRepository(activeRepository, true);
    if (ok) {
      showToast('최신 내역을 불러왔습니다.');
    }
  };

  const handlePrevYear = () => {
    setDaySheetOpen(false);
    setYear((y) => y - 1);
  };

  const handleNextYear = () => {
    setDaySheetOpen(false);
    setYear((y) => y + 1);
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

  const handleStepDay = (delta: -1 | 1) => {
    const next = stepCalendarDate(year, month, selectedDay, delta);
    setYear(next.year);
    setMonth(next.month);
    setSelectedDay(next.day);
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
    if (!demoPreviewMode && !supabaseConfig.enabled && sheetsConfig.mode === 'sheets') {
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
    const deletedAmt = target.deposit > 0 ? target.deposit : target.withdraw;
    const deletedSummary = `${target.year}.${pad2(target.month)}.${pad2(target.day)} ${target.desc} (${deletedAmt.toLocaleString('ko-KR')}원)`;

    if (!demoPreviewMode && !supabaseConfig.enabled && sheetsConfig.mode === 'sheets') {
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
            ? `삭제됨 (이체 2건): ${deletedSummary} · 배치 대기 ${nextQueue.length}건`
            : `삭제됨: ${deletedSummary} · 배치 대기 ${nextQueue.length}건`,
        );
      } else {
        showToast(
          target.transferGroupId
            ? `삭제됨 (이체 2건): ${deletedSummary} · 시트 반영 중`
            : `삭제됨: ${deletedSummary} · 시트 반영 중`,
        );
        void flushOutbox();
      }
      return;
    }

    const next = await activeRepository.deleteEntry(target.id);
    setEntries(next);
    showToast(
      target.transferGroupId
        ? `삭제됨 (이체 2건): ${deletedSummary}`
        : `삭제됨: ${deletedSummary}`,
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
        !demoPreviewMode && !supabaseConfig.enabled && sheetsConfig.mode === 'sheets',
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
      if (!demoPreviewMode && !supabaseConfig.enabled && sheetsConfig.mode === 'sheets') {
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
  const isSupabaseConnected = supabaseConfig.enabled;
  const isSheetsConnected = !demoPreviewMode && !isSupabaseConnected && sheetsConfig.mode === 'sheets';
  const isRemoteConnected = !demoPreviewMode && (isSupabaseConnected || isSheetsConnected);
  const isDemoPreviewActive = isSupabaseConnected && demoPreviewMode;

  const headerTitle =
    activeTab === 'ledger'
      ? '가계부'
      : activeTab === 'assets'
        ? '자산'
        : activeTab === 'journal'
          ? '사용일지'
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
          <div className="px-2 py-1 space-y-1.5">
            <div>
              <div className="text-[15px] font-semibold tracking-tight">부부가계부</div>
              <div
                className={`text-[11px] mt-0.5 flex items-center gap-1.5 ${
                  isDemoPreviewActive
                    ? 'text-[#c93400] dark:text-[#ff9f0a] font-semibold'
                    : isRemoteConnected
                      ? 'text-[#2b6f47] dark:text-[#57c283]'
                      : 'text-[#787774] dark:text-[#9b9a97]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isDemoPreviewActive
                      ? 'bg-[#ff9500]'
                      : isRemoteConnected
                        ? 'bg-[#34a853]'
                        : 'bg-[#b4b4b0]'
                  }`}
                />
                {isDemoPreviewActive
                  ? '테스트 더미 모드'
                  : isSupabaseConnected
                    ? 'Supabase DB'
                    : isSheetsConnected
                      ? '기존 시트'
                      : '더미 데이터'}
              </div>
            </div>

            {isDemoPreviewActive && (
              <button
                type="button"
                onClick={() => handleToggleDemoMode(false)}
                className="w-full py-1.5 px-2 rounded-md bg-[#ff9500]/15 hover:bg-[#ff9500]/25 text-[#c93400] dark:text-[#ff9f0a] text-[11px] font-semibold cursor-pointer transition text-center"
              >
                실제 DB 복귀
              </button>
            )}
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
            {(
              [
                { key: 'ledger', label: '가계부', icon: CalendarDays },
                { key: 'assets', label: '자산', icon: Wallet },
                { key: 'journal', label: '사용일지', icon: Table2 },
                { key: 'stats', label: '통계', icon: BarChart3 },
                { key: 'plan', label: '월정산', icon: Calculator },
              ] as const
            ).map(({ key, label, icon: Icon }) => {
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
                aria-label="DB 새로고침"
                disabled={syncing}
                onClick={() =>
                  void (isSupabaseConnected ? handleSyncSupabase() : handleSyncSheets())
                }
                className="p-1.5 rounded-full bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#007aff] dark:text-[#409cff] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              </button>
            )}
            {isDemoPreviewActive ? (
              <button
                type="button"
                onClick={() => handleToggleDemoMode(false)}
                className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-[#ff9500]/15 text-[#c93400] dark:text-[#ff9f0a] cursor-pointer"
              >
                더미 테스트 · DB 복귀
              </button>
            ) : (
              <span
                className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                  isRemoteConnected
                    ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#30d158]'
                    : 'bg-[#f2f2f7] dark:bg-[#2c2c2e] text-[#636366] dark:text-[#98989d]'
                }`}
              >
                {isSupabaseConnected ? 'DB 연결' : isSheetsConnected ? '시트 연결' : '더미 모드'}
              </span>
            )}
          </div>
        </header>

        {/* 토스트 알림 */}
        {toast && (
          <div className="fixed bottom-[max(6.5rem,calc(6rem+env(safe-area-inset-bottom)))] left-4 right-20 md:right-auto md:bottom-auto md:top-4 md:left-1/2 md:-translate-x-1/2 z-50 md:w-full md:max-w-md pointer-events-none">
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
            activeTab === 'ledger' || activeTab === 'assets' || activeTab === 'journal'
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
              accountFilter={calendarAccountFilter}
              onChangeAccountFilter={setCalendarAccountFilter}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onGoToday={handleGoToday}
              onSelectDay={(d) => {
                setSelectedDay(d);
                if (!isDesktop) {
                  setDaySheetOpen(true);
                }
              }}
              onChangeDay={(d) => setSelectedDay(d)}
              onPrevDay={() => handleStepDay(-1)}
              onNextDay={() => handleStepDay(1)}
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
              resetToken={navResetToken}
              onSelectAccount={handleSelectAssetAccount}
              onEditEntry={handleOpenEditModal}
              onAddNew={(accountCode) => {
                setSelectedAssetCode(accountCode);
                handleOpenNewModal();
              }}
              onScrollReset={scrollToTop}
            />
          )}

          {activeTab === 'journal' && (
            <JournalLedgerPage
              year={year}
              entries={entries}
              codeMaster={codeMaster}
              onPrevYear={handlePrevYear}
              onNextYear={handleNextYear}
              onGoCurrentYear={handleGoToday}
              onEditEntry={handleOpenEditModal}
              onNotify={showToast}
            />
          )}

          {activeTab === 'stats' && (
            <StatsPage
              year={year}
              month={month}
              primaryOwner={demoPreviewMode ? '상민' : currentUserOwner}
              codeMaster={codeMaster}
              entries={entries}
              openingBalances={openingBalances}
              pcPlans={pcPlans}
              planItemMasters={planItemMasters}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onPrevYear={handlePrevYear}
              onNextYear={handleNextYear}
              onGoCurrentMonth={handleGoToday}
              onGoCurrentYear={handleGoToday}
              onSelectMonth={(nextMonth) => setMonth(nextMonth)}
              onOpenPlanMonth={handleOpenPlanMonth}
              onNotify={showToast}
            />
          )}

          {activeTab === 'plan' && (
            <MonthlyPlanPage
              repository={!demoPreviewMode ? supabaseRepository : null}
              year={year}
              month={month}
              primaryOwner={demoPreviewMode ? '상민' : currentUserOwner}
              pcPlans={pcPlans}
              planItemMasters={planItemMasters}
              codeDetails={codeDetails}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onPrevYear={handlePrevYear}
              onNextYear={handleNextYear}
              onGoCurrentMonth={handleGoToday}
              onGoCurrentYear={handleGoToday}
              onSelectMonth={(nextMonth) => setMonth(nextMonth)}
              onRefreshLedger={async () => {
                await loadFromRepository(activeRepository, false, { silent: true });
              }}
              onMobileOverlayChange={handleMobileOverlayChange}
              onNotify={showToast}
            />
          )}

          {activeTab === 'master' && (
            <div className="md:max-w-6xl md:mx-auto">
              <MasterDataPage
                repository={!demoPreviewMode ? supabaseRepository : null}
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
                repository={!demoPreviewMode ? supabaseRepository : null}
                onNotify={showToast}
              />
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              year={year}
              entryCount={entries.length}
              theme={theme}
              supabaseConfig={supabaseConfig}
              supabaseRepository={supabaseRepository}
              demoPreviewMode={demoPreviewMode}
              onToggleDemoMode={handleToggleDemoMode}
              syncing={syncing}
              codeMaster={codeMaster}
              openingBalances={openingBalances}
              iosShareLinkHint={iosShareLinkHint}
              onApplySupabaseShareLink={handleApplyPastedSupabaseLink}
              onMobileOverlayChange={handleMobileOverlayChange}
              onChangeTheme={(next) => {
                setTheme(next);
                showToast(
                  next === 'dark' ? '다크 모드로 전환했습니다.' : '일반 모드로 전환했습니다.',
                );
              }}
              onConnectSupabase={async (params) => {
                await handleConnectSupabase(params);
              }}
              onSyncSupabase={handleSyncSupabase}
              onDisconnectSupabase={handleDisconnectSupabase}
              onCopySupabaseShareLink={handleCopySupabaseShareLink}
              onCopyPcBookmarkLink={handleCopyPcBookmarkLink}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onExportCsv={handleExportCsv}
              onImportCsv={handleImportCsv}
              onResetToSeed={handleResetToSeed}
            />
          )}
        </main>

        {/* 모바일 하단 6탭바 (불투명 sticky + 아이폰 홈 인디케이터 위로 여백 확보) */}
        <nav
          className="md:hidden sticky bottom-0 shrink-0 z-30 bg-white dark:bg-[#1c1c1e] border-t border-[#d1d1d6] dark:border-[#2c2c2e] grid grid-cols-6 pt-2 pb-[max(30px,calc(18px+env(safe-area-inset-bottom)))]"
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
                <span className="text-[10px] leading-tight whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 모바일 우하단 플로팅 + 버튼 */}
      {(activeTab === 'ledger' || activeTab === 'assets' || activeTab === 'journal') && (
        <button
          type="button"
          aria-label="가계부 입력"
          onClick={handleOpenNewModal}
          className="md:hidden fixed right-4 bottom-[max(6.5rem,calc(6rem+env(safe-area-inset-bottom)))] z-30 w-13 h-13 rounded-full bg-[#007aff] dark:bg-[#0a84ff] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition"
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
        accountFilter={calendarAccountFilter}
        onClose={() => setDaySheetOpen(false)}
        onChangeDay={(nextDay) => setSelectedDay(nextDay)}
        onPrevDay={() => handleStepDay(-1)}
        onNextDay={() => handleStepDay(1)}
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
        existingEntries={entries}
        editingEntry={editingEntry}
        counterpartEntry={counterpartEntry}
        defaultYear={year}
        defaultMonth={month}
        defaultDay={selectedDay}
        defaultAccountCode={
          activeTab === 'ledger' && calendarAccountFilter !== 'ALL'
            ? calendarAccountFilter
            : (selectedAssetCode ?? undefined)
        }
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEntry}
        onDelete={handleDeleteEntry}
      />

      {/* PC 즐겨찾기 빠른 로그인 팝업 */}
      <QuickLoginModal
        open={quickLoginOpen}
        projectUrl={supabaseConfig.projectUrl}
        email={supabaseConfig.userEmail}
        initialSessionOnly={supabaseConfig.sessionOnly}
        submitting={syncing}
        errorMsg={quickLoginError}
        onSubmit={async (password, sessionOnly) => {
          setQuickLoginError('');
          const res = await handleConnectSupabase({
            projectUrl: supabaseConfig.projectUrl,
            anonKey: supabaseConfig.anonKey,
            email: supabaseConfig.userEmail,
            password,
            sessionOnly,
          });
          if (res.ok) {
            setQuickLoginOpen(false);
            setQuickLoginError('');
            navigateTab('ledger', null);
            showToast('로그인 완료! 최신 가계부를 불러왔습니다.');
          } else {
            setQuickLoginError(res.error ?? '비밀번호를 확인해 주세요.');
          }
        }}
        onClose={() => {
          setQuickLoginOpen(false);
          setQuickLoginError('');
        }}
        onGoToSettings={() => {
          setQuickLoginOpen(false);
          setQuickLoginError('');
          navigateTab('settings');
        }}
      />
    </div>
  );
}
