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
      window.localStorage.removeItem(SUPABASE_CONFIG_KEY);
    } else {
      window.localStorage.setItem(SUPABASE_CONFIG_KEY, serialized);
      window.sessionStorage.removeItem(SUPABASE_CONFIG_KEY);
    }
  } catch {
    // 샌드박스 환경에서는 메모리 설정으로 유지
  }
}

export function clearSupabaseConnection(): void {
  memoryConfig = { ...DEFAULT_CONFIG };
  try {
    window.localStorage.removeItem(SUPABASE_CONFIG_KEY);
    window.sessionStorage.removeItem(SUPABASE_CONFIG_KEY);
  } catch {
    // 무시
  }
}

/**
 * 배우자 공유 링크(?sbUrl=...&sbKey=...)에서 공개 연결 정보만 추출합니다.
 * (보안을 위해 이메일·비밀번호는 절대 링크에 포함하지 않습니다.)
 */
export function consumeSharedSupabaseFromQuery(): { projectUrl: string; anonKey: string } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const sbUrl = params.get('sbUrl')?.trim() ?? '';
    const sbKey = params.get('sbKey')?.trim() ?? '';
    if (!sbUrl || !sbKey) return null;

    params.delete('sbUrl');
    params.delete('sbKey');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
    return { projectUrl: sbUrl, anonKey: sbKey };
  } catch {
    return null;
  }
}

export function buildSupabaseShareLink(projectUrl: string, anonKey: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams({
    sbUrl: projectUrl.trim(),
    sbKey: anonKey.trim(),
  });
  return `${base}?${params.toString()}`;
}
