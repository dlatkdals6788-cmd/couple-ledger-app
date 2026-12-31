import type {
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  LedgerBackupPayload,
  PcMonthlySettlementPlan,
} from '../types/ledger';

/**
 * 데이터 창구(Repository) 인터페이스
 * - 1~3단계: LocalStorageRepository
 * - 4단계: GoogleSheetsRepository (사본 시트 연동 시 화면 코드 수정 없이 교체 가능)
 */
export interface LedgerRepository {
  /** [코드마스터] 탭 조회 (모바일에서는 읽기 전용) */
  getCodeMaster(): Promise<readonly CodeMasterItem[]>;

  /** 전체 사용일지 원장 조회 */
  getEntries(): Promise<JournalEntry[]>;

  /** 단일 입금/출금 신규 저장 */
  addEntry(draft: EntryDraft): Promise<JournalEntry>;

  /** 내부 이체 2줄(출금+입금) 동시 저장 */
  addTransferPair(draft: EntryDraft): Promise<[JournalEntry, JournalEntry]>;

  /** 기존 단일 거래 수정 */
  updateEntry(entryId: string, draft: EntryDraft): Promise<JournalEntry[]>;

  /** 기존 이체 쌍(2줄) 동시 수정 */
  updateTransferPair(transferGroupId: string, draft: EntryDraft): Promise<JournalEntry[]>;

  /** 거래 삭제 (이체 쌍일 경우 연결된 2줄 함께 삭제) */
  deleteEntry(entryId: string): Promise<JournalEntry[]>;

  /** PC 시트 B3~N16 월 정산 계획 조회 (읽기 전용) */
  getPcMonthlyPlans(): Promise<PcMonthlySettlementPlan[]>;

  /** JSON 전체 백업 내보내기 */
  exportBackup(): Promise<LedgerBackupPayload>;

  /** JSON 전체 백업 복원 */
  importBackup(payload: LedgerBackupPayload): Promise<void>;

  /** CSV 가져오기 결과 반영 */
  appendImportedEntries(entries: JournalEntry[]): Promise<JournalEntry[]>;

  /** 1~3단계 테스트용 더미 데이터 초기화 */
  resetToSeed(): Promise<void>;
}
