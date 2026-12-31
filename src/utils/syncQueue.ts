import { createTransferPair } from '../domain/calculations';
import { generateSortKey } from '../domain/sortKey';
import type { EntryDraft, JournalEntry, OpeningBalanceItem } from '../types/ledger';

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export type PendingSyncOp =
  | {
      opId: string;
      type: 'addEntries';
      entries: JournalEntry[];
      createdAt: number;
    }
  | {
      opId: string;
      type: 'updateByGroupOrId';
      entryId?: string;
      transferGroupId?: string;
      matchEntries?: JournalEntry[];
      entries: JournalEntry[];
      createdAt: number;
    }
  | {
      opId: string;
      type: 'deleteByGroupOrId';
      entryId?: string;
      transferGroupId?: string;
      matchEntries?: JournalEntry[];
      createdAt: number;
    };

const OUTBOX_STORAGE_KEY = 'couple_ledger_sheets_outbox_v1';
const CACHE_STORAGE_KEY = 'couple_ledger_sheets_cache_v1';
const OPENING_CACHE_KEY = 'couple_ledger_sheets_openings_v1';

let memoryOutbox: PendingSyncOp[] = [];
let memoryCache: JournalEntry[] | null = null;
let memoryOpenings: OpeningBalanceItem[] = [];

export function loadOutbox(): PendingSyncOp[] {
  try {
    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [...memoryOutbox];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    memoryOutbox = parsed as PendingSyncOp[];
    return [...memoryOutbox];
  } catch {
    return [...memoryOutbox];
  }
}

export function saveOutbox(ops: readonly PendingSyncOp[]): void {
  memoryOutbox = [...ops];
  try {
    window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(memoryOutbox));
  } catch {
    // 샌드박스 환경에서는 메모리 유지
  }
}

export function loadCachedSheetsEntries(): JournalEntry[] | null {
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return memoryCache ? [...memoryCache] : null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    memoryCache = parsed as JournalEntry[];
    return [...memoryCache];
  } catch {
    return memoryCache ? [...memoryCache] : null;
  }
}

export function saveCachedSheetsEntries(entries: readonly JournalEntry[]): void {
  memoryCache = [...entries];
  try {
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(memoryCache));
  } catch {
    // 무시
  }
}

export function loadCachedOpeningBalances(): OpeningBalanceItem[] {
  try {
    const raw = window.localStorage.getItem(OPENING_CACHE_KEY);
    if (!raw) return [...memoryOpenings];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    memoryOpenings = parsed as OpeningBalanceItem[];
    return [...memoryOpenings];
  } catch {
    return [...memoryOpenings];
  }
}

export function saveCachedOpeningBalances(openings: readonly OpeningBalanceItem[]): void {
  memoryOpenings = [...openings];
  try {
    window.localStorage.setItem(OPENING_CACHE_KEY, JSON.stringify(memoryOpenings));
  } catch {
    // 무시
  }
}

export function clearSheetsSyncCache(): void {
  memoryOutbox = [];
  memoryCache = null;
  memoryOpenings = [];
  try {
    window.localStorage.removeItem(OUTBOX_STORAGE_KEY);
    window.localStorage.removeItem(CACHE_STORAGE_KEY);
    window.localStorage.removeItem(OPENING_CACHE_KEY);
  } catch {
    // 무시
  }
}

function isContentSame(a: JournalEntry, b: JournalEntry): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.code === b.code &&
    (Number(a.deposit) || 0) === (Number(b.deposit) || 0) &&
    (Number(a.withdraw) || 0) === (Number(b.withdraw) || 0) &&
    a.desc.trim() === b.desc.trim() &&
    a.memo.trim() === b.memo.trim()
  );
}

function removeMatchedTargets(
  entries: readonly JournalEntry[],
  entryId?: string,
  transferGroupId?: string,
  matchEntries?: readonly JournalEntry[],
): JournalEntry[] {
  const remainingTargets = matchEntries ? [...matchEntries] : [];
  let matchedByIdOrGroup = false;

  const afterIdFilter = entries.filter((item) => {
    const matchGroup = Boolean(transferGroupId && item.transferGroupId === transferGroupId);
    const matchId = Boolean(entryId && item.id === entryId);
    if (matchGroup || matchId) {
      matchedByIdOrGroup = true;
      return false;
    }
    return true;
  });

  if (matchedByIdOrGroup || remainingTargets.length === 0) {
    return afterIdFilter;
  }

  return afterIdFilter.filter((item) => {
    const idx = remainingTargets.findIndex((target) => isContentSame(item, target));
    if (idx >= 0) {
      remainingTargets.splice(idx, 1);
      return false;
    }
    return true;
  });
}

/**
 * 대기열의 단일 작업을 메모리상 entries 배열에 즉시(낙관적으로) 적용합니다.
 */
export function applyOpToEntries(
  entries: readonly JournalEntry[],
  op: PendingSyncOp,
): JournalEntry[] {
  if (op.type === 'addEntries') {
    return [...entries, ...op.entries];
  }
  const filtered = removeMatchedTargets(
    entries,
    op.entryId,
    op.transferGroupId,
    op.matchEntries,
  );
  if (op.type === 'deleteByGroupOrId') {
    return filtered;
  }
  // updateByGroupOrId
  return [...filtered, ...op.entries];
}

export function applyOpsToEntries(
  baseEntries: readonly JournalEntry[],
  ops: readonly PendingSyncOp[],
): JournalEntry[] {
  return ops.reduce<JournalEntry[]>((acc, op) => applyOpToEntries(acc, op), [...baseEntries]);
}

/**
 * 입력 폼(EntryDraft) + 수정 대상 정보로부터 즉시 반영 및 배치 전송용 PendingSyncOp를 생성합니다.
 */
export function buildSyncOpFromDraft(
  draft: EntryDraft,
  target: JournalEntry | null,
  counterpartEntry: JournalEntry | null = null,
): PendingSyncOp {
  const cleanDesc = draft.desc.trim();
  const cleanMemo = draft.memo.trim();

  if (target) {
    const matchEntries = counterpartEntry ? [target, counterpartEntry] : [target];
    if (target.transferGroupId) {
      if (draft.mode !== 'transfer') {
        const single: JournalEntry = {
          id: makeUniqueId('gs'),
          year: draft.year,
          month: draft.month,
          day: draft.day,
          code: draft.code,
          deposit: draft.mode === 'deposit' ? draft.amount : 0,
          withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
          desc: cleanDesc,
          memo: cleanMemo,
          sortKey: generateSortKey(draft.month, draft.day, draft.code),
          transferGroupId: '',
        };
        return {
          opId: makeUniqueId('op'),
          type: 'updateByGroupOrId',
          transferGroupId: target.transferGroupId,
          matchEntries,
          entries: [single],
          createdAt: Date.now(),
        };
      }
      const pair = createTransferPair(draft, makeUniqueId('tr'), target.transferGroupId);
      return {
        opId: makeUniqueId('op'),
        type: 'updateByGroupOrId',
        transferGroupId: target.transferGroupId,
        matchEntries,
        entries: pair,
        createdAt: Date.now(),
      };
    }

    const updated: JournalEntry = {
      id: target.id,
      year: draft.year,
      month: draft.month,
      day: draft.day,
      code: draft.code,
      deposit: draft.mode === 'deposit' ? draft.amount : 0,
      withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
      desc: cleanDesc,
      memo: cleanMemo,
      sortKey: generateSortKey(draft.month, draft.day, draft.code),
      transferGroupId: '',
    };
    return {
      opId: makeUniqueId('op'),
      type: 'updateByGroupOrId',
      entryId: target.id,
      matchEntries,
      entries: [updated],
      createdAt: Date.now(),
    };
  }

  if (draft.mode === 'transfer') {
    const pair = createTransferPair(draft, makeUniqueId('tr'), makeUniqueId('grp'));
    return {
      opId: makeUniqueId('op'),
      type: 'addEntries',
      entries: pair,
      createdAt: Date.now(),
    };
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
    memo: cleanMemo,
    sortKey: generateSortKey(draft.month, draft.day, draft.code),
    transferGroupId: '',
  };
  return {
    opId: makeUniqueId('op'),
    type: 'addEntries',
    entries: [created],
    createdAt: Date.now(),
  };
}

export function buildDeleteSyncOp(
  target: JournalEntry,
  counterpartEntry: JournalEntry | null = null,
): PendingSyncOp {
  return {
    opId: makeUniqueId('op'),
    type: 'deleteByGroupOrId',
    entryId: target.id,
    transferGroupId: target.transferGroupId || '',
    matchEntries: counterpartEntry ? [target, counterpartEntry] : [target],
    createdAt: Date.now(),
  };
}
