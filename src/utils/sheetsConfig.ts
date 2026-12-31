export type StorageMode = 'local' | 'sheets';

export interface SavedSheetsConnection {
  mode: StorageMode;
  webAppUrl: string;
  pin: string;
  lastSyncedAt: string;
}

const SHEETS_CONFIG_KEY = 'couple_ledger_sheets_config_v1';

const DEFAULT_CONFIG: SavedSheetsConnection = {
  mode: 'local',
  webAppUrl: '',
  pin: '',
  lastSyncedAt: '',
};

let memoryConfig: SavedSheetsConnection = { ...DEFAULT_CONFIG };

/**
 * 사용자의 브라우저 저장소에만 사본 시트 연결 정보(URL/PIN)를 보관합니다.
 * (소스 코드에는 절대 URL이나 비밀번호를 하드코딩하지 않습니다.)
 */
export function loadSheetsConnection(): SavedSheetsConnection {
  try {
    const raw = window.localStorage.getItem(SHEETS_CONFIG_KEY);
    if (!raw) return { ...memoryConfig };
    const parsed = JSON.parse(raw) as Partial<SavedSheetsConnection>;
    memoryConfig = {
      mode: parsed.mode === 'sheets' && parsed.webAppUrl ? 'sheets' : 'local',
      webAppUrl: typeof parsed.webAppUrl === 'string' ? parsed.webAppUrl : '',
      pin: typeof parsed.pin === 'string' ? parsed.pin : '',
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
    };
    return { ...memoryConfig };
  } catch {
    return { ...memoryConfig };
  }
}

export function saveSheetsConnection(config: SavedSheetsConnection): void {
  memoryConfig = { ...config };
  try {
    window.localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify(memoryConfig));
  } catch {
    // 샌드박스 환경에서는 메모리 설정으로 유지
  }
}
