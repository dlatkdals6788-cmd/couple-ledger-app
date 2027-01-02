export { APP_VERSION } from './appVersion';

export interface SavedSupabaseConnection {
  enabled: boolean;
  projectUrl: string;
  anonKey: string;
  userEmail: string;
  /** true: 회사·공용 PC용 (브라우저 창을 닫으면 연결 정보와 세션을 자동 삭제) */
  sessionOnly: boolean;
  lastSyncedAt: string;
}

const SUPABASE_CONFIG_KEY = 'couple_ledger_supabase_config_v1';
export const PC_SESSION_UNLOCKED_KEY = 'bubu_pc_session_unlocked_v1';
const LEGACY_LOCAL_AUTH_KEY = 'couple-ledger-sb-auth-local';

const DEFAULT_CONFIG: SavedSupabaseConnection = {
  enabled: false,
  projectUrl: '',
  anonKey: '',
  userEmail: '',
  sessionOnly: false,
  lastSyncedAt: '',
};

let memoryConfig: SavedSupabaseConnection = { ...DEFAULT_CONFIG };

/**
 * 현재 실행 환경이 홈 화면에 설치된 standalone PWA인지 확인 (Node/Vitest 안전)
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof window.navigator !== 'undefined' &&
    Boolean((window.navigator as { standalone?: boolean }).standalone);
  return Boolean(matchStandalone || iosStandalone);
}

/**
 * 현재 브라우저가 iOS(iPhone/iPad/iPod)인지 확인 (Node/Vitest 안전)
 */
export function isIosBrowser(): boolean {
  if (typeof window === 'undefined' || typeof window.navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/i.test(window.navigator.userAgent);
}

/**
 * PC 웹 브라우저 환경 여부 (768px 이상 && standalone PWA 아님)
 * - PC 웹에서는 컴퓨터·브라우저 재시작 후 비밀번호를 다시 입력하도록 강제
 */
export function isPcWebEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth >= 768 && !isStandalonePwa();
}

export function isPcSessionUnlocked(): boolean {
  if (!isPcWebEnvironment()) return true;
  try {
    return window.sessionStorage.getItem(PC_SESSION_UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPcSessionUnlocked(): void {
  try {
    window.sessionStorage.setItem(PC_SESSION_UNLOCKED_KEY, '1');
  } catch {
    // 무시
  }
}

export function clearPcSessionUnlocked(): void {
  try {
    window.sessionStorage.removeItem(PC_SESSION_UNLOCKED_KEY);
  } catch {
    // 무시
  }
}

/**
 * 사용자의 브라우저 저장소에만 Supabase 연결 정보(Project URL / Anon Key)를 보관합니다.
 * - 비밀번호와 service_role 키는 절대 저장하지 않으며, 소스 코드에도 하드코딩하지 않습니다.
 */
export function loadSupabaseConnection(): SavedSupabaseConnection {
  try {
    const rawSession = window.sessionStorage.getItem(SUPABASE_CONFIG_KEY);
    const rawLocal = window.localStorage.getItem(SUPABASE_CONFIG_KEY);
    const raw = rawSession ?? rawLocal;
    if (!raw) return { ...memoryConfig };

    const parsed = JSON.parse(raw) as Partial<SavedSupabaseConnection>;
    memoryConfig = {
      enabled: Boolean(parsed.enabled && parsed.projectUrl && parsed.anonKey),
      projectUrl: typeof parsed.projectUrl === 'string' ? parsed.projectUrl.trim() : '',
      anonKey: typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '',
      userEmail: typeof parsed.userEmail === 'string' ? parsed.userEmail.trim() : '',
      sessionOnly: Boolean(parsed.sessionOnly),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
    };
    return { ...memoryConfig };
  } catch {
    return { ...memoryConfig };
  }
}

export function saveSupabaseConnection(config: SavedSupabaseConnection): void {
  memoryConfig = { ...config };
  try {
    const serialized = JSON.stringify(memoryConfig);
    if (config.sessionOnly) {
      window.sessionStorage.setItem(SUPABASE_CONFIG_KEY, serialized);
      if (config.projectUrl.trim() && config.anonKey.trim()) {
        // PC 재시작 후에도 URL/Key/Email은 기억하되 enabled=false로 저장해 비밀번호 재입력을 유도
        const remembered: SavedSupabaseConnection = {
          ...config,
          enabled: false,
          lastSyncedAt: '',
        };
        window.localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(remembered));
      } else {
        window.localStorage.removeItem(SUPABASE_CONFIG_KEY);
      }
    } else {
      window.localStorage.setItem(SUPABASE_CONFIG_KEY, serialized);
      window.sessionStorage.removeItem(SUPABASE_CONFIG_KEY);
    }
  } catch {
    // 샌드박스 환경에서는 메모리 설정으로 유지
  }
}

export function clearLegacyLocalSupabaseAuth(): void {
  try {
    window.localStorage.removeItem(LEGACY_LOCAL_AUTH_KEY);
  } catch {
    // 무시
  }
}

/**
 * 앱 최초 부팅 시 실행 환경에 맞게 연결 상태를 불러온다.
 * - PC 웹에서 브라우저/컴퓨터 재시작 후 첫 접속이면 비밀번호를 다시 입력하도록 잠금 처리
 * - 모바일 / iOS 홈 화면 앱에서는 기존 로그인 유지를 그대로 존중
 */
export function loadInitialSupabaseConnectionForEnv(): {
  config: SavedSupabaseConnection;
  needsPcPasswordUnlock: boolean;
} {
  const loaded = loadSupabaseConnection();
  if (isPcWebEnvironment() && !isPcSessionUnlocked()) {
    clearLegacyLocalSupabaseAuth();
    const lockedConfig: SavedSupabaseConnection = {
      ...loaded,
      enabled: false,
      sessionOnly: true,
      lastSyncedAt: '',
    };
    memoryConfig = { ...lockedConfig };
    const hasRememberedProfile = Boolean(
      loaded.projectUrl && loaded.anonKey && loaded.userEmail,
    );
    return {
      config: lockedConfig,
      needsPcPasswordUnlock: hasRememberedProfile,
    };
  }
  return {
    config: loaded,
    needsPcPasswordUnlock: false,
  };
}

export function clearSupabaseConnection(): void {
  memoryConfig = { ...DEFAULT_CONFIG };
  try {
    window.localStorage.removeItem(SUPABASE_CONFIG_KEY);
    window.sessionStorage.removeItem(SUPABASE_CONFIG_KEY);
    window.sessionStorage.removeItem(PC_SESSION_UNLOCKED_KEY);
  } catch {
    // 무시
  }
}

/**
 * 카톡 공유 메시지나 PC 즐겨찾기 URL에서 Supabase 연결 정보(sbUrl, sbKey, 선택 sbEmail) 추출
 */
export function parseSupabaseShareLink(
  raw: string,
): { projectUrl: string; anonKey: string; userEmail?: string } | null {
  const input = String(raw || '').trim();
  if (!input) return null;

  let queryString = '';

  const urlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    try {
      const parsed = new URL(urlMatch[0]);
      queryString =
        parsed.search || (parsed.hash.includes('sbUrl=') ? parsed.hash.replace(/^#/, '?') : '');
    } catch {
      return null;
    }
  } else if (input.includes('sbUrl=') && input.includes('sbKey=')) {
    queryString = input.replace(/^[?#]/, '');
  } else {
    return null;
  }

  if (!queryString) return null;
  const params = new URLSearchParams(
    queryString.startsWith('?') ? queryString.slice(1) : queryString,
  );
  const sbUrl = params.get('sbUrl')?.trim() ?? '';
  const sbKey = params.get('sbKey')?.trim() ?? '';
  const sbEmail = params.get('sbEmail')?.trim() ?? '';

  if (!sbUrl.startsWith('https://') || sbKey.length < 10) return null;
  return sbEmail
    ? { projectUrl: sbUrl, anonKey: sbKey, userEmail: sbEmail }
    : { projectUrl: sbUrl, anonKey: sbKey };
}

/**
 * 배우자 공유 링크 / PC 즐겨찾기 링크(?sbUrl=...&sbKey=...&sbEmail=...)에서 연결 정보 추출
 * - iOS 사파리(홈 화면 추가 전)에서는 홈 화면에 추가할 때 URL이 유지되도록 쿼리를 지우지 않습니다.
 * - 보안을 위해 비밀번호는 절대 링크에 포함하지 않습니다.
 */
export function consumeSharedSupabaseFromQuery(): {
  projectUrl: string;
  anonKey: string;
  userEmail?: string;
  preservedForIosHomeScreen: boolean;
} | null {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    let sbUrl = searchParams.get('sbUrl')?.trim() ?? '';
    let sbKey = searchParams.get('sbKey')?.trim() ?? '';
    let sbEmail = searchParams.get('sbEmail')?.trim() ?? '';
    let source: 'search' | 'hash' = 'search';

    if ((!sbUrl || !sbKey) && window.location.hash.includes('sbUrl=')) {
      const hashRaw = window.location.hash.replace(/^#\/?/, '');
      const hashQuery = hashRaw.includes('?') ? hashRaw.slice(hashRaw.indexOf('?') + 1) : hashRaw;
      const hashParams = new URLSearchParams(hashQuery);
      sbUrl = hashParams.get('sbUrl')?.trim() ?? '';
      sbKey = hashParams.get('sbKey')?.trim() ?? '';
      sbEmail = hashParams.get('sbEmail')?.trim() ?? '';
      source = 'hash';
    }

    if (!sbUrl || !sbKey) return null;

    const keepInUrl = isIosBrowser() && !isStandalonePwa();

    if (!keepInUrl) {
      if (source === 'search') {
        searchParams.delete('sbUrl');
        searchParams.delete('sbKey');
        searchParams.delete('sbEmail');
        const cleanQuery = searchParams.toString();
        const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
      } else {
        const nextUrl = `${window.location.pathname}${window.location.search}`;
        window.history.replaceState(null, '', nextUrl);
      }
    }

    return {
      projectUrl: sbUrl,
      anonKey: sbKey,
      userEmail: sbEmail || undefined,
      preservedForIosHomeScreen: keepInUrl,
    };
  } catch {
    return null;
  }
}

export function buildSupabaseShareLink(
  projectUrl: string,
  anonKey: string,
  email?: string,
): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams({
    sbUrl: projectUrl.trim(),
    sbKey: anonKey.trim(),
  });
  if (email && email.trim()) {
    params.set('sbEmail', email.trim());
  }
  return `${base}?${params.toString()}`;
}
