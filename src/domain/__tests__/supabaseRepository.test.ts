import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseRepository } from '../../repositories/SupabaseRepository';

function createMockClient() {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    tb_account: [
      { code: 'A', name: '저금통장', group_name: '공동 통장', memo: '토스', active_yn: 'Y', sort_order: 1 },
      { code: 'B', name: '여행통장', group_name: '공동 통장', memo: '토스', active_yn: 'Y', sort_order: 2 },
    ],
    tb_opening: [
      { account_code: 'A', base_year: 2025, base_month: 10, opening_amount: 100000 },
    ],
    tb_journal: [
      {
        id: 'sb-1',
        year: 2027,
        month: 1,
        day: 5,
        account_code: 'A',
        deposit: 500000,
        withdraw: 0,
        desc_text: '월급 샘플',
        memo: '',
        transfer_group_id: '',
        sort_key: '0105A',
        deleted_yn: 'N',
      },
      {
        id: 'sb-del',
        year: 2027,
        month: 1,
        day: 6,
        account_code: 'A',
        deposit: 0,
        withdraw: 10000,
        desc_text: '삭제된 행',
        memo: '',
        transfer_group_id: '',
        sort_key: '0106A',
        deleted_yn: 'Y',
      },
    ],
    tb_monthly_plan: [
      { year: 2027, month: 1, owner: '상민', item_name: '월급', sign: 'IN', amount: 3000000, sort_order: 1 },
      { year: 2027, month: 1, owner: '상민', item_name: '대출', sign: 'OUT', amount: 500000, sort_order: 2 },
      { year: 2027, month: 1, owner: '은지', item_name: '월급', sign: 'IN', amount: 2500000, sort_order: 1 },
    ],
  };

  function makeQuery(tableName: string) {
    let rows = [...(tables[tableName] ?? [])];
    const filters: Array<[string, unknown]> = [];
    let pendingUpdate: Record<string, unknown> | null = null;
    let isSingle = false;

    const applyFilters = (list: Array<Record<string, unknown>>) =>
      list.filter((r) => filters.every(([k, v]) => r[k] === v));

    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return builder;
      },
      order: () => builder,
      maybeSingle: () => {
        isSingle = true;
        return builder;
      },
      insert: async (payload: Array<Record<string, unknown>>) => {
        tables[tableName].push(...payload.map((p) => ({ ...p })));
        return { error: null };
      },
      upsert: async (payload: Array<Record<string, unknown>>) => {
        tables[tableName].push(...payload.map((p) => ({ ...p })));
        return { error: null };
      },
      update: (patch: Record<string, unknown>) => {
        pendingUpdate = patch;
        return builder;
      },
      then: (resolve: (val: unknown) => void) => {
        if (pendingUpdate) {
          for (const row of tables[tableName]) {
            if (filters.every(([k, v]) => row[k] === v)) {
              Object.assign(row, pendingUpdate);
            }
          }
          resolve({ error: null });
          return;
        }
        rows = applyFilters(tables[tableName] ?? []);
        resolve({ data: isSingle ? rows[0] ?? null : rows, error: null });
      },
    };
    return builder;
  }

  const client = {
    auth: {
      signInWithPassword: vi.fn(async ({ email }: { email: string }) => ({
        data: { user: { email } },
        error: null,
      })),
      signOut: vi.fn(async () => ({ error: null })),
      getSession: vi.fn(async () => ({
        data: { session: { user: { email: 'user@example.com' } } },
        error: null,
      })),
    },
    from: (tableName: string) => makeQuery(tableName),
  } as unknown as SupabaseClient;

  return { client, tables };
}

describe('SupabaseRepository 매핑 및 CRUD 검증', () => {
  it('마스터·기초잔액·활성 원장·월정산을 정확히 매핑한다 (삭제된 행 제외)', async () => {
    const { client } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    const snapshot = await repo.loadAllSnapshot();
    expect(snapshot.codeMaster).toHaveLength(2);
    expect(snapshot.openingBalances[0]).toEqual({
      year: 2025,
      month: 10,
      code: 'A',
      amount: 100000,
    });
    expect(snapshot.entries).toHaveLength(1);
    expect(snapshot.entries[0].desc).toBe('월급 샘플');
    expect(snapshot.pcMonthlyPlans[0].sangmin).toEqual([
      { label: '월급', amount: 3000000 },
      { label: '대출', amount: -500000 },
    ]);
  });

  it('이체 추가 및 삭제 시 deleted_yn=Y 소프트 삭제로 2줄 함께 처리한다', async () => {
    const { client, tables } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    const pair = await repo.addTransferPair({
      mode: 'transfer',
      year: 2027,
      month: 1,
      day: 10,
      code: 'A',
      fromCode: 'A',
      toCode: 'B',
      amount: 100000,
      desc: '여행비 이체',
      memo: '',
    });
    expect(pair).toHaveLength(2);
    expect(await repo.getEntries()).toHaveLength(3);

    const afterDelete = await repo.deleteEntry(pair[0].id);
    expect(afterDelete).toHaveLength(1);
    const softDeleted = tables.tb_journal.filter(
      (r) => r.transfer_group_id === pair[0].transferGroupId && r.deleted_yn === 'Y',
    );
    expect(softDeleted).toHaveLength(2);
  });

  it('실제 Supabase DB에서 더미 초기화는 차단한다', async () => {
    const { client } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);
    await expect(repo.resetToSeed()).rejects.toThrow('허용하지 않습니다');
  });

  it('이관(importFromSnapshot) 시 미완성 0원 행은 제외하고 기초잔액·월정산·유효 원장을 중복 없이 적재한다', async () => {
    const { client, tables } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    const res = await repo.importFromSnapshot({
      openingBalances: [
        { year: 2025, month: 10, code: 'A', amount: 120000 },
        { year: 2025, month: 10, code: 'A', amount: 150000 }, // 동일 키 중복 -> 마지막 값만 1건
      ],
      entries: [
        {
          id: 'imp-1',
          year: 2027,
          month: 1,
          day: 1,
          code: 'A',
          deposit: 50000,
          withdraw: 0,
          desc: '이관 테스트 입금',
          memo: '',
          sortKey: '0101A',
          transferGroupId: '',
        },
        {
          id: 'imp-zero',
          year: 2027,
          month: 1,
          day: 1,
          code: 'B',
          deposit: 0,
          withdraw: 0,
          desc: '미완성 행',
          memo: '',
          sortKey: '0101B',
          transferGroupId: '',
        },
      ],
      pcMonthlyPlans: [
        {
          year: 2027,
          month: 2,
          sangmin: [{ label: '월급', amount: 1000000 }],
          eunji: [{ label: '카드', amount: -200000 }],
        },
      ],
    });

    expect(res).toEqual({
      entriesCount: 1,
      openingCount: 1,
      planCount: 2,
      skippedCount: 1,
    });
    expect(tables.tb_journal.some((r) => r.id === 'imp-zero')).toBe(false);
    expect(tables.tb_journal.some((r) => r.id === 'imp-1')).toBe(true);
  });
});
