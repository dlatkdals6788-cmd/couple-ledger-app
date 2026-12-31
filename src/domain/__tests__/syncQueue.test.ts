import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '../../types/ledger';
import {
  applyOpsToEntries,
  buildDeleteSyncOp,
  buildSyncOpFromDraft,
} from '../../utils/syncQueue';

describe('syncQueue 낙관적 대기열(Outbox) 검증', () => {
  it('신규 추가, 수정, 삭제 작업을 메모리 원장에 즉시 반영한다', () => {
    const initial: JournalEntry[] = [];

    const addOp = buildSyncOpFromDraft(
      {
        mode: 'deposit',
        year: 2027,
        month: 2,
        day: 5,
        code: 'A',
        fromCode: 'A',
        toCode: 'B',
        amount: 500000,
        desc: '보너스',
        memo: '',
      },
      null,
    );

    const afterAdd = applyOpsToEntries(initial, [addOp]);
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0].desc).toBe('보너스');
    expect(afterAdd[0].deposit).toBe(500000);

    const updateOp = buildSyncOpFromDraft(
      {
        mode: 'deposit',
        year: 2027,
        month: 2,
        day: 5,
        code: 'A',
        fromCode: 'A',
        toCode: 'B',
        amount: 700000,
        desc: '보너스 수정',
        memo: '메모',
      },
      afterAdd[0],
    );

    const afterUpdate = applyOpsToEntries(afterAdd, [updateOp]);
    expect(afterUpdate).toHaveLength(1);
    expect(afterUpdate[0].deposit).toBe(700000);
    expect(afterUpdate[0].desc).toBe('보너스 수정');

    const deleteOp = buildDeleteSyncOp(afterUpdate[0]);
    const afterDelete = applyOpsToEntries(afterUpdate, [deleteOp]);
    expect(afterDelete).toHaveLength(0);
  });

  it('이체 추가 및 이체 쌍 삭제가 2줄 단위로 정확히 동작한다', () => {
    const transferOp = buildSyncOpFromDraft(
      {
        mode: 'transfer',
        year: 2027,
        month: 2,
        day: 10,
        code: 'A',
        fromCode: 'A',
        toCode: 'B',
        amount: 100000,
        desc: '여행비 이체',
        memo: '',
      },
      null,
    );

    const afterAdd = applyOpsToEntries([], [transferOp]);
    expect(afterAdd).toHaveLength(2);
    expect(afterAdd[0].transferGroupId).toBeTruthy();
    expect(afterAdd[0].transferGroupId).toBe(afterAdd[1].transferGroupId);

    const deleteOp = buildDeleteSyncOp(afterAdd[0]);
    const afterDelete = applyOpsToEntries(afterAdd, [deleteOp]);
    expect(afterDelete).toHaveLength(0);
  });

  it('서버 정렬 후 행 번호 기반 id가 바뀌어도 내용 일치(matchEntries)로 수정/삭제를 정확히 반영한다', () => {
    const originalFromApp: JournalEntry = {
      id: '2027-row-5',
      year: 2027,
      month: 2,
      day: 12,
      code: 'C',
      deposit: 0,
      withdraw: 15000,
      desc: '점심 식사',
      memo: '외식',
      sortKey: '0212C',
      transferGroupId: '',
    };

    const serverEntriesAfterSort: JournalEntry[] = [
      {
        ...originalFromApp,
        id: '2027-row-9', // 서버에서 정렬되어 행 번호가 5 -> 9로 이동
      },
    ];

    const updateOp = buildSyncOpFromDraft(
      {
        mode: 'withdraw',
        year: 2027,
        month: 2,
        day: 12,
        code: 'C',
        fromCode: 'C',
        toCode: 'B',
        amount: 18000,
        desc: '점심 식사',
        memo: '금액 수정',
      },
      originalFromApp,
    );

    const afterUpdate = applyOpsToEntries(serverEntriesAfterSort, [updateOp]);
    expect(afterUpdate).toHaveLength(1);
    expect(afterUpdate[0].withdraw).toBe(18000);
    expect(afterUpdate[0].memo).toBe('금액 수정');

    const deleteOp = buildDeleteSyncOp(originalFromApp);
    const afterDelete = applyOpsToEntries(serverEntriesAfterSort, [deleteOp]);
    expect(afterDelete).toHaveLength(0);
  });
});
