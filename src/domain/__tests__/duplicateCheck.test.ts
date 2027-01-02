import { describe, expect, it } from 'vitest';
import { createSeedEntries } from '../../data/seed';
import type { EntryDraft, JournalEntry } from '../../types/ledger';
import { findDuplicateEntries } from '../duplicateCheck';

describe('동일 내역 중복 검사 (duplicateCheck)', () => {
  const entries = createSeedEntries();

  const makeDraft = (overrides: Partial<EntryDraft>): EntryDraft => ({
    mode: 'withdraw',
    year: 2027,
    month: 1,
    day: 5,
    code: 'C',
    fromCode: 'A',
    toCode: 'B',
    amount: 35000,
    desc: '장보기',
    memo: '',
    ...overrides,
  });

  it('입금: 같은 일자·통장·금액이면 중복으로 감지한다', () => {
    const matches = findDuplicateEntries(
      entries,
      makeDraft({ mode: 'deposit', year: 2027, month: 1, day: 5, code: 'A', amount: 2500000 }),
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].entry.code).toBe('A');
    expect(matches[0].entry.deposit).toBe(2500000);
  });

  it('출금: 같은 일자·통장·금액이면 중복으로 감지한다', () => {
    const matches = findDuplicateEntries(
      entries,
      makeDraft({ mode: 'withdraw', year: 2027, month: 1, day: 5, code: 'C', amount: 35000 }),
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].entry.withdraw).toBe(35000);
  });

  it('이체: 정방향과 역방향 모두 중복으로 감지한다', () => {
    // 시드 2027-01-06: A -> B 200,000원 이체
    const forward = findDuplicateEntries(
      entries,
      makeDraft({
        mode: 'transfer',
        year: 2027,
        month: 1,
        day: 6,
        fromCode: 'A',
        toCode: 'B',
        amount: 200000,
      }),
    );
    expect(forward).toHaveLength(1);
    expect(forward[0].isReverseTransfer).toBe(false);

    const reverse = findDuplicateEntries(
      entries,
      makeDraft({
        mode: 'transfer',
        year: 2027,
        month: 1,
        day: 6,
        fromCode: 'B',
        toCode: 'A',
        amount: 200000,
      }),
    );
    expect(reverse).toHaveLength(1);
    expect(reverse[0].isReverseTransfer).toBe(true);
  });

  it('금액·일자·통장이 하나라도 다르면 중복이 아니다', () => {
    expect(
      findDuplicateEntries(entries, makeDraft({ day: 7, code: 'C', amount: 35000 })),
    ).toHaveLength(0);
    expect(
      findDuplicateEntries(entries, makeDraft({ day: 5, code: 'C', amount: 36000 })),
    ).toHaveLength(0);
    expect(
      findDuplicateEntries(entries, makeDraft({ day: 5, code: 'A', amount: 35000 })),
    ).toHaveLength(0);
    expect(
      findDuplicateEntries(
        entries,
        makeDraft({
          mode: 'transfer',
          day: 6,
          fromCode: 'A',
          toCode: 'C',
          amount: 200000,
        }),
      ),
    ).toHaveLength(0);
  });

  it('수정 모드에서는 자기 자신(이체 시 2줄 모두)을 중복에서 제외한다', () => {
    const targetWithdraw = entries.find(
      (e) => e.year === 2027 && e.month === 1 && e.day === 5 && e.withdraw === 35000,
    ) as JournalEntry;
    expect(
      findDuplicateEntries(
        entries,
        makeDraft({ mode: 'withdraw', day: 5, code: 'C', amount: 35000 }),
        targetWithdraw,
      ),
    ).toHaveLength(0);

    const targetTransfer = entries.find(
      (e) => e.year === 2027 && e.month === 1 && e.day === 6 && e.transferGroupId && e.code === 'A',
    ) as JournalEntry;
    expect(
      findDuplicateEntries(
        entries,
        makeDraft({
          mode: 'transfer',
          day: 6,
          fromCode: 'A',
          toCode: 'B',
          amount: 200000,
        }),
        targetTransfer,
      ),
    ).toHaveLength(0);
  });
});
