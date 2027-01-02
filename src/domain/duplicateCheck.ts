import type { EntryDraft, JournalEntry } from '../types/ledger';

export interface DuplicateMatch {
  entry: JournalEntry;
  counterpart?: JournalEntry;
  isReverseTransfer?: boolean;
}

/**
 * 동일 내역 중복 검사 순수 함수
 * - 입금: 같은 일자 + 같은 통장 + 같은 입금 금액
 * - 출금: 같은 일자 + 같은 통장 + 같은 출금 금액
 * - 이체: 같은 일자 + 같은 금액 + (보내는/받는 통장 동일 또는 역방향)
 * - 수정 모드에서는 자기 자신(이체 시 같은 transferGroupId 2줄 모두) 제외
 */
export function findDuplicateEntries(
  entries: readonly JournalEntry[],
  draft: EntryDraft,
  editingEntry?: JournalEntry | null,
): DuplicateMatch[] {
  const excludedGroupId = editingEntry?.transferGroupId || '';
  const excludedId = editingEntry?.id || '';

  const candidates = entries.filter((e) => {
    if (excludedId && e.id === excludedId) return false;
    if (excludedGroupId && e.transferGroupId === excludedGroupId) return false;
    return e.year === draft.year && e.month === draft.month && e.day === draft.day;
  });

  if (draft.mode === 'deposit') {
    return candidates
      .filter((e) => !e.transferGroupId && e.code === draft.code && e.deposit === draft.amount)
      .map((entry) => ({ entry }));
  }

  if (draft.mode === 'withdraw') {
    return candidates
      .filter((e) => !e.transferGroupId && e.code === draft.code && e.withdraw === draft.amount)
      .map((entry) => ({ entry }));
  }

  // transfer: 같은 날 묶음 ID(transferGroupId) 기준 정방향/역방향 모두 검사
  const groups = new Map<string, JournalEntry[]>();
  for (const e of candidates) {
    if (!e.transferGroupId) continue;
    const list = groups.get(e.transferGroupId);
    if (list) {
      list.push(e);
    } else {
      groups.set(e.transferGroupId, [e]);
    }
  }

  const matches: DuplicateMatch[] = [];
  for (const groupRows of groups.values()) {
    const outRow = groupRows.find((r) => r.withdraw > 0);
    const inRow = groupRows.find((r) => r.deposit > 0);
    if (!outRow || !inRow) continue;
    if (outRow.withdraw !== draft.amount) continue;

    const isForward = outRow.code === draft.fromCode && inRow.code === draft.toCode;
    const isReverse = outRow.code === draft.toCode && inRow.code === draft.fromCode;
    if (isForward || isReverse) {
      matches.push({
        entry: outRow,
        counterpart: inRow,
        isReverseTransfer: isReverse && !isForward,
      });
    }
  }

  return matches;
}
