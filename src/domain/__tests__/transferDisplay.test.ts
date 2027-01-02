import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '../../types/ledger';
import { dedupeTransferDisplayEntries } from '../transferDisplay';

function makeEntry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: 'e-1',
    year: 2026,
    month: 11,
    day: 26,
    code: 'A',
    deposit: 0,
    withdraw: 0,
    desc: '항목',
    memo: '',
    transferGroupId: '',
    sortKey: '1126A',
    ...overrides,
  };
}

describe('dedupeTransferDisplayEntries 이체 중복 표시 방지', () => {
  const sample: JournalEntry[] = [
    makeEntry({ id: 't1-out', code: 'A', withdraw: 66774, desc: '생활비현금', transferGroupId: 'grp-1' }),
    makeEntry({ id: 't2-out', code: 'A', withdraw: 467900, desc: '은지 투자', transferGroupId: 'grp-2' }),
    makeEntry({ id: 'exp-1', code: 'A', withdraw: 239200, desc: '패딩' }),
    makeEntry({ id: 't1-in', code: 'D', deposit: 66774, desc: '생활비현금', transferGroupId: 'grp-1' }),
    makeEntry({ id: 't2-in', code: 'F', deposit: 467900, desc: '은지 투자', transferGroupId: 'grp-2' }),
  ];

  it('전체 보기(collapse=true)에서는 동일 이체 묶음을 1줄(출금 행 기준)로 합친다', () => {
    const result = dedupeTransferDisplayEntries(sample, true);
    expect(result.map((e) => e.id)).toEqual(['t1-out', 't2-out', 'exp-1']);
  });

  it('입금 행이 먼저 나와도 출금 행을 대표 행으로 선택한다', () => {
    const reversed: JournalEntry[] = [
      makeEntry({ id: 't1-in', code: 'D', deposit: 100000, desc: '이동', transferGroupId: 'grp-x' }),
      makeEntry({ id: 't1-out', code: 'A', withdraw: 100000, desc: '이동', transferGroupId: 'grp-x' }),
    ];
    const result = dedupeTransferDisplayEntries(reversed, true);
    expect(result.map((e) => e.id)).toEqual(['t1-out']);
  });

  it('한쪽 행만 남아 있는 고아 이체도 누락 없이 표시한다', () => {
    const orphan: JournalEntry[] = [
      makeEntry({ id: 'only-in', code: 'B', deposit: 50000, desc: '여행', transferGroupId: 'grp-orphan' }),
    ];
    const result = dedupeTransferDisplayEntries(orphan, true);
    expect(result.map((e) => e.id)).toEqual(['only-in']);
  });

  it('특정 통장 필터(collapse=false)에서는 모든 행을 그대로 유지한다', () => {
    const result = dedupeTransferDisplayEntries(sample, false);
    expect(result.map((e) => e.id)).toEqual(['t1-out', 't2-out', 'exp-1', 't1-in', 't2-in']);
  });
});
