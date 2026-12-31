import {
  CODE_MASTER_SEED,
  createSeedEntries,
  createSeedPcMonthlyPlans,
} from '../data/seed';
import { createTransferPair } from '../domain/calculations';
import { generateSortKey } from '../domain/sortKey';
import type {
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  LedgerBackupPayload,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import type { LedgerRepository } from './LedgerRepository';

const STORAGE_KEYS = {
  entries: 'couple_ledger_entries_v1',
  pcPlans: 'couple_ledger_pc_plans_v1',
} as const;

const memoryFallback = new Map<string, string>();

function readStorage<T>(key: string, fallback: () => T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const initial = fallback();
      writeStorage(key, initial);
      return initial;
    }
    return JSON.parse(raw) as T;
  } catch {
    const memRaw = memoryFallback.get(key);
    if (memRaw) {
      return JSON.parse(memRaw) as T;
    }
    const initial = fallback();
    memoryFallback.set(key, JSON.stringify(initial));
    return initial;
  }
}

function writeStorage<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value);
  memoryFallback.set(key, serialized);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // 샌드박스 미리보기 등 localStorage 제한 환경에서는 메모리 저장소로 안전하게 대체
  }
}

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 1단계 구현체: 브라우저 LocalStorage 기반 저장소 + 읽기 전용 코드마스터 시드
 */
export class LocalStorageRepository implements LedgerRepository {
  async getCodeMaster(): Promise<readonly CodeMasterItem[]> {
    return CODE_MASTER_SEED;
  }

  async getEntries(): Promise<JournalEntry[]> {
    return readStorage<JournalEntry[]>(STORAGE_KEYS.entries, createSeedEntries);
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

    const entries = await this.getEntries();
    const created: JournalEntry = {
      id: makeUniqueId('entry'),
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

    const next = [...entries, created];
    writeStorage(STORAGE_KEYS.entries, next);
    return created;
  }

  async addTransferPair(draft: EntryDraft): Promise<[JournalEntry, JournalEntry]> {
    const entries = await this.getEntries();
    const idBase = makeUniqueId('tr');
    const groupId = makeUniqueId('grp');
    const pair = createTransferPair(draft, idBase, groupId);
    const next = [...entries, ...pair];
    writeStorage(STORAGE_KEYS.entries, next);
    return pair;
  }

  async updateEntry(entryId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    const entries = await this.getEntries();
    const target = entries.find((e) => e.id === entryId);
    if (!target) {
      throw new Error('수정할 내역을 찾을 수 없습니다.');
    }

    // 기존 단일 거래를 이체로 변경하거나, 반대로 변경하는 경우도 안전하게 처리
    const filtered = target.transferGroupId
      ? entries.filter((e) => e.transferGroupId !== target.transferGroupId)
      : entries.filter((e) => e.id !== entryId);

    if (draft.mode === 'transfer') {
      const pair = createTransferPair(
        draft,
        makeUniqueId('tr'),
        target.transferGroupId || makeUniqueId('grp'),
      );
      const next = [...filtered, ...pair];
      writeStorage(STORAGE_KEYS.entries, next);
      return next;
    }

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
    const next = [...filtered, updated];
    writeStorage(STORAGE_KEYS.entries, next);
    return next;
  }

  async updateTransferPair(transferGroupId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    const entries = await this.getEntries();
    const filtered = entries.filter((e) => e.transferGroupId !== transferGroupId);

    if (draft.mode !== 'transfer') {
      const single: JournalEntry = {
        id: makeUniqueId('entry'),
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
      const next = [...filtered, single];
      writeStorage(STORAGE_KEYS.entries, next);
      return next;
    }

    const pair = createTransferPair(draft, makeUniqueId('tr'), transferGroupId);
    const next = [...filtered, ...pair];
    writeStorage(STORAGE_KEYS.entries, next);
    return next;
  }

  async deleteEntry(entryId: string): Promise<JournalEntry[]> {
    const entries = await this.getEntries();
    const target = entries.find((e) => e.id === entryId);
    if (!target) return entries;

    const next = target.transferGroupId
      ? entries.filter((e) => e.transferGroupId !== target.transferGroupId)
      : entries.filter((e) => e.id !== entryId);
    writeStorage(STORAGE_KEYS.entries, next);
    return next;
  }

  async getPcMonthlyPlans(): Promise<PcMonthlySettlementPlan[]> {
    return readStorage<PcMonthlySettlementPlan[]>(
      STORAGE_KEYS.pcPlans,
      createSeedPcMonthlyPlans,
    );
  }

  async exportBackup(): Promise<LedgerBackupPayload> {
    const [entries, pcMonthlyPlans] = await Promise.all([
      this.getEntries(),
      this.getPcMonthlyPlans(),
    ]);
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries,
      pcMonthlyPlans,
    };
  }

  async importBackup(payload: LedgerBackupPayload): Promise<void> {
    if (payload.schemaVersion !== 1 || !Array.isArray(payload.entries)) {
      throw new Error('올바른 백업 파일 형식이 아닙니다.');
    }
    writeStorage(STORAGE_KEYS.entries, payload.entries);
    if (Array.isArray(payload.pcMonthlyPlans)) {
      writeStorage(STORAGE_KEYS.pcPlans, payload.pcMonthlyPlans);
    }
  }

  async appendImportedEntries(imported: JournalEntry[]): Promise<JournalEntry[]> {
    const entries = await this.getEntries();
    const next = [...entries, ...imported];
    writeStorage(STORAGE_KEYS.entries, next);
    return next;
  }

  async resetToSeed(): Promise<void> {
    writeStorage(STORAGE_KEYS.entries, createSeedEntries());
    writeStorage(STORAGE_KEYS.pcPlans, createSeedPcMonthlyPlans());
  }
}
