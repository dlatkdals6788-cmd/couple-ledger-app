import { CODE_MASTER_SEED } from '../data/seed';
import { createTransferPair } from '../domain/calculations';
import { generateSortKey } from '../domain/sortKey';
import type {
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  LedgerBackupPayload,
  OpeningBalanceItem,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import type { PendingSyncOp } from '../utils/syncQueue';
import type { LedgerRepository } from './LedgerRepository';

export interface GoogleSheetsConfig {
  /** Apps Script 웹앱 배포 URL (사용자 설정에서만 주입, 코드 하드코딩 금지) */
  webAppUrl: string;
  /** Apps Script LEDGER_PIN (사용자 입력, 코드 하드코딩 금지) */
  pin?: string;
}

interface BootstrapResponse {
  ok: boolean;
  error?: string;
  codeMaster?: CodeMasterItem[];
  entries?: JournalEntry[];
  pcMonthlyPlans?: PcMonthlySettlementPlan[];
  openingBalances?: OpeningBalanceItem[];
}

interface MutateResponse {
  ok: boolean;
  error?: string;
  entries?: JournalEntry[];
  sortDeferredYears?: Array<number | string>;
}

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 4단계 구현체: Google Apps Script 웹앱을 통해 Google Sheets '사본'과 연동하는 Repository 어댑터
 * - 별도 지시 및 사본 시트 URL 설정 전까지는 실행하지 않습니다.
 */
export class GoogleSheetsRepository implements LedgerRepository {
  lastSortDeferredYears: Array<number | string> = [];
  private readonly config: GoogleSheetsConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(config: GoogleSheetsConfig, fetchImpl: typeof fetch = fetch) {
    if (!config.webAppUrl.trim()) {
      throw new Error('Google Apps Script 웹앱 URL이 설정되지 않았습니다.');
    }
    this.config = config;
    this.fetchImpl = (...args) => fetchImpl(...args);
  }

  private async fetchBootstrap(): Promise<BootstrapResponse> {
    const url = new URL(this.config.webAppUrl);
    url.searchParams.set('action', 'bootstrap');
    if (this.config.pin) {
      url.searchParams.set('pin', this.config.pin);
    }

    let res: Response;
    try {
      res = await this.fetchImpl(url.toString(), { method: 'GET' });
    } catch {
      throw new Error(
        '시트 서버에 연결할 수 없습니다. Apps Script [배포 관리]에서 액세스 권한이 "모든 사용자"인지 확인해 주세요.',
      );
    }
    if (!res.ok) {
      throw new Error(`시트 조회 실패 (HTTP ${res.status})`);
    }
    const contentType = res.headers?.get?.('content-type') ?? '';
    if (res.url?.includes('accounts.google.com') || contentType.includes('text/html')) {
      throw new Error(
        'Google 로그인 화면으로 연결되었습니다. Apps Script [배포 관리]에서 액세스 권한을 "모든 사용자"로 변경해 주세요.',
      );
    }
    const data = (await res.json()) as BootstrapResponse;
    if (!data.ok) {
      throw new Error(data.error || '시트 조회 중 오류가 발생했습니다.');
    }
    return data;
  }

  private async postMutate(body: Record<string, unknown>): Promise<JournalEntry[]> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.config.webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...body, pin: this.config.pin ?? '' }),
      });
    } catch {
      throw new Error(
        '시트 저장 요청이 차단되었습니다. Apps Script [배포 관리]에서 액세스 권한이 "모든 사용자"인지 확인해 주세요.',
      );
    }
    if (!res.ok) {
      throw new Error(`시트 저장 실패 (HTTP ${res.status})`);
    }
    const data = (await res.json()) as MutateResponse;
    if (!data.ok || !Array.isArray(data.entries)) {
      throw new Error(data.error || '시트 반영 중 오류가 발생했습니다.');
    }
    this.lastSortDeferredYears = Array.isArray(data.sortDeferredYears)
      ? data.sortDeferredYears
      : [];
    return data.entries;
  }

  /**
   * Apps Script 호출 횟수를 줄이기 위해 코드마스터·원장·PC 월정산을 1회 요청으로 동시 조회합니다.
   */
  async loadAllSnapshot(): Promise<{
    codeMaster: readonly CodeMasterItem[];
    entries: JournalEntry[];
    pcMonthlyPlans: PcMonthlySettlementPlan[];
    openingBalances: OpeningBalanceItem[];
  }> {
    const data = await this.fetchBootstrap();
    return {
      codeMaster:
        data.codeMaster && data.codeMaster.length > 0 ? data.codeMaster : CODE_MASTER_SEED,
      entries: data.entries ?? [],
      pcMonthlyPlans: data.pcMonthlyPlans ?? [],
      openingBalances: data.openingBalances ?? [],
    };
  }

  async getCodeMaster(): Promise<readonly CodeMasterItem[]> {
    const data = await this.fetchBootstrap();
    return data.codeMaster && data.codeMaster.length > 0 ? data.codeMaster : CODE_MASTER_SEED;
  }

  async getEntries(): Promise<JournalEntry[]> {
    const data = await this.fetchBootstrap();
    return data.entries ?? [];
  }

  async addEntry(draft: EntryDraft): Promise<JournalEntry> {
    if (draft.mode === 'transfer') {
      throw new Error('이체는 addTransferPair 메서드를 사용해야 합니다.');
    }
    if (draft.amount <= 0) {
      throw new Error('금액은 0원보다 커야 합니다.');
    }
    const cleanDesc = draft.desc.trim();
    if (!cleanDesc) {
      throw new Error('내용을 입력해 주세요.');
    }

    const created: JournalEntry = {
      id: makeUniqueId('gs'),
      year: draft.year,
      month: draft.month,
      day: draft.day,
      code: draft.code,
      deposit: draft.mode === 'deposit' ? draft.amount : 0,
      withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
      desc: cleanDesc,
      memo: draft.memo.trim(),
      sortKey: generateSortKey(draft.month, draft.day, draft.code),
      transferGroupId: '',
    };

    await this.postMutate({ action: 'addEntries', entries: [created] });
    return created;
  }

  async addTransferPair(draft: EntryDraft): Promise<[JournalEntry, JournalEntry]> {
    const pair = createTransferPair(draft, makeUniqueId('tr'), makeUniqueId('grp'));
    await this.postMutate({ action: 'addEntries', entries: pair });
    return pair;
  }

  async updateEntry(entryId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    const updated: JournalEntry = {
      id: entryId,
      year: draft.year,
      month: draft.month,
      day: draft.day,
      code: draft.code,
      deposit: draft.mode === 'deposit' ? draft.amount : 0,
      withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
      desc: draft.desc.trim(),
      memo: draft.memo.trim(),
      sortKey: generateSortKey(draft.month, draft.day, draft.code),
      transferGroupId: '',
    };
    return this.postMutate({
      action: 'updateByGroupOrId',
      entryId,
      entries: [updated],
    });
  }

  async updateTransferPair(transferGroupId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    if (draft.mode !== 'transfer') {
      const single: JournalEntry = {
        id: makeUniqueId('gs'),
        year: draft.year,
        month: draft.month,
        day: draft.day,
        code: draft.code,
        deposit: draft.mode === 'deposit' ? draft.amount : 0,
        withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
        desc: draft.desc.trim(),
        memo: draft.memo.trim(),
        sortKey: generateSortKey(draft.month, draft.day, draft.code),
        transferGroupId: '',
      };
      return this.postMutate({
        action: 'updateByGroupOrId',
        transferGroupId,
        entries: [single],
      });
    }

    const pair = createTransferPair(draft, makeUniqueId('tr'), transferGroupId);
    return this.postMutate({
      action: 'updateByGroupOrId',
      transferGroupId,
      entries: pair,
    });
  }

  async deleteEntry(entryId: string): Promise<JournalEntry[]> {
    const entries = await this.getEntries();
    const target = entries.find((e) => e.id === entryId);
    return this.deleteEntryWithGroup(entryId, target?.transferGroupId || '');
  }

  async deleteEntryWithGroup(entryId: string, transferGroupId = ''): Promise<JournalEntry[]> {
    return this.postMutate({
      action: 'deleteByGroupOrId',
      entryId,
      transferGroupId,
    });
  }

  /**
   * 대기열(Outbox)에 쌓인 여러 작업을 1회 요청(batchSync)으로 시트에 반영합니다.
   * 기존 버전의 Code.gs(batchSync 미지원)인 경우 자동으로 개별 요청으로 안전 폴백합니다.
   */
  async flushBatch(ops: readonly PendingSyncOp[]): Promise<JournalEntry[]> {
    if (ops.length === 0) {
      return this.getEntries();
    }

    if (ops.length === 1) {
      return this.runSingleOp(ops[0]);
    }

    try {
      return await this.postMutate({
        action: 'batchSync',
        ops: ops.map((op) => ({
          type: op.type,
          entryId: 'entryId' in op ? op.entryId ?? '' : '',
          transferGroupId: 'transferGroupId' in op ? op.transferGroupId ?? '' : '',
          matchEntries: 'matchEntries' in op ? op.matchEntries ?? [] : [],
          entries: 'entries' in op ? op.entries : [],
        })),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('지원하지 않는 POST action')) {
        let latest: JournalEntry[] = [];
        for (const op of ops) {
          latest = await this.runSingleOp(op);
        }
        return latest;
      }
      throw err;
    }
  }

  private async runSingleOp(op: PendingSyncOp): Promise<JournalEntry[]> {
    if (op.type === 'addEntries') {
      return this.postMutate({ action: 'addEntries', entries: op.entries });
    }
    if (op.type === 'updateByGroupOrId') {
      return this.postMutate({
        action: 'updateByGroupOrId',
        entryId: op.entryId ?? '',
        transferGroupId: op.transferGroupId ?? '',
        matchEntries: op.matchEntries ?? [],
        entries: op.entries,
      });
    }
    return this.postMutate({
      action: 'deleteByGroupOrId',
      entryId: op.entryId ?? '',
      transferGroupId: op.transferGroupId ?? '',
      matchEntries: op.matchEntries ?? [],
    });
  }

  async getPcMonthlyPlans(): Promise<PcMonthlySettlementPlan[]> {
    const data = await this.fetchBootstrap();
    return data.pcMonthlyPlans ?? [];
  }

  async exportBackup(): Promise<LedgerBackupPayload> {
    const data = await this.fetchBootstrap();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries: data.entries ?? [],
      pcMonthlyPlans: data.pcMonthlyPlans ?? [],
      openingBalances: data.openingBalances ?? [],
    };
  }

  async importBackup(_payload: LedgerBackupPayload): Promise<void> {
    throw new Error('Google 시트 모드에서는 안전을 위해 전체 덮어쓰기 복원을 지원하지 않습니다.');
  }

  async appendImportedEntries(entries: JournalEntry[]): Promise<JournalEntry[]> {
    return this.postMutate({ action: 'addEntries', entries });
  }

  async resetToSeed(): Promise<void> {
    throw new Error('Google 시트 모드에서는 더미 데이터 초기화를 실행할 수 없습니다.');
  }
}
