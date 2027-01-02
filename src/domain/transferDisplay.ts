import type { JournalEntry } from '../types/ledger';

/**
 * 전체 통장 보기 시 동일 이체(transferGroupId) 2줄(출금·입금)을 1줄로 합쳐 중복 표시를 방지한다.
 * - 출금 행(withdraw > 0)을 우선 대표 행으로 선택해 `보내는 통장 → 받는 통장` 흐름이 자연스럽게 보이게 한다.
 * - 특정 통장 필터가 적용된 경우에는 해당 통장의 실제 입/출금 행을 그대로 표시한다.
 */
export function dedupeTransferDisplayEntries(
  dayEntries: readonly JournalEntry[],
  collapseTransfers: boolean,
): JournalEntry[] {
  if (!collapseTransfers) return [...dayEntries];

  const preferredByGroup = new Map<string, JournalEntry>();
  for (const entry of dayEntries) {
    if (!entry.transferGroupId) continue;
    const existing = preferredByGroup.get(entry.transferGroupId);
    if (!existing || (existing.withdraw <= 0 && entry.withdraw > 0)) {
      preferredByGroup.set(entry.transferGroupId, entry);
    }
  }

  const emittedGroups = new Set<string>();
  const result: JournalEntry[] = [];
  for (const entry of dayEntries) {
    if (!entry.transferGroupId) {
      result.push(entry);
      continue;
    }
    if (emittedGroups.has(entry.transferGroupId)) continue;
    emittedGroups.add(entry.transferGroupId);
    result.push(preferredByGroup.get(entry.transferGroupId) ?? entry);
  }
  return result;
}
