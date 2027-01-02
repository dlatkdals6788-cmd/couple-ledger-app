import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseRepository } from '../../repositories/SupabaseRepository';

function createMockClient() {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    tb_acct_mst: [
      { acct_cd: 'A', acct_nm: '저금통장', acct_grp_cd: 'SHARED', acct_grp_nm: '공동 통장', memo_txt: '토스', use_yn: 'Y', sort_no: 1 },
      { acct_cd: 'B', acct_nm: '여행통장', acct_grp_cd: 'SHARED', acct_grp_nm: '공동 통장', memo_txt: '토스', use_yn: 'Y', sort_no: 2 },
    ],
    tb_acct_open_info: [
      { acct_cd: 'A', base_yr: 2025, base_mm: 10, open_amt: 100000 },
    ],
    tb_jrnl_info: [
      {
        jrnl_id: 'sb-1',
        jrnl_yr: 2027,
        jrnl_mm: 1,
        jrnl_dd: 5,
        acct_cd: 'A',
        dep_amt: 500000,
        wdr_amt: 0,
        desc_txt: '월급 샘플',
        memo_txt: '',
        tr_grp_id: '',
        sort_key: '0105A',
        del_yn: 'N',
      },
      {
        jrnl_id: 'sb-del',
        jrnl_yr: 2027,
        jrnl_mm: 1,
        jrnl_dd: 6,
        acct_cd: 'A',
        dep_amt: 0,
        wdr_amt: 10000,
        desc_txt: '삭제된 행',
        memo_txt: '',
        tr_grp_id: '',
        sort_key: '0106A',
        del_yn: 'Y',
      },
    ],
    tb_plan_mon_info: [
      { plan_yr: 2027, plan_mm: 1, owner_nm: '상민', item_nm: '월급', sign_cd: 'IN', plan_amt: 3000000, sort_no: 1, item_cd: 'SM_SAL' },
      { plan_yr: 2027, plan_mm: 1, owner_nm: '상민', item_nm: '대출', sign_cd: 'OUT', plan_amt: 500000, sort_no: 2, item_cd: 'SM_LOAN' },
      { plan_yr: 2027, plan_mm: 1, owner_nm: '은지', item_nm: '월급', sign_cd: 'IN', plan_amt: 2500000, sort_no: 1, item_cd: 'EJ_SAL' },
    ],
    vw_mob_plan_info: [
      {
        plan_yr: 2027,
        plan_mm: 1,
        owner_nm: '상민',
        item_cd: 'SM_LOAN',
        item_nm: '대출',
        sign_cd: 'OUT',
        plan_amt: 500000,
        mob_grp_cd: 'FIXED',
        mob_grp_nm: '고정지출',
        mob_grp_sort_no: 2,
        mob_disp_yn: 'Y',
        calc_type_cd: 'FIXED_POPUP',
        item_sort_no: 2,
      },
      {
        plan_yr: 2027,
        plan_mm: 1,
        owner_nm: '상민',
        item_cd: 'SM_SAL',
        item_nm: '월급',
        sign_cd: 'IN',
        plan_amt: 3000000,
        mob_grp_cd: 'INCOME',
        mob_grp_nm: '수입',
        mob_grp_sort_no: 1,
        mob_disp_yn: 'Y',
        calc_type_cd: 'NONE',
        item_sort_no: 1,
      },
      {
        plan_yr: 2027,
        plan_mm: 1,
        owner_nm: '은지',
        item_cd: 'EJ_SAL',
        item_nm: '월급',
        sign_cd: 'IN',
        plan_amt: 2500000,
        mob_grp_cd: 'INCOME',
        mob_grp_nm: '수입',
        mob_grp_sort_no: 1,
        mob_disp_yn: 'Y',
        calc_type_cd: 'NONE',
        item_sort_no: 1,
      },
    ],
    tb_plan_calc_dtl: [],
  };

  function makeQuery(tableName: string) {
    let rows = [...(tables[tableName] ?? [])];
    const filters: Array<[string, unknown]> = [];
    let pendingUpdate: Record<string, unknown> | null = null;
    let pendingDelete = false;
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
      delete: () => {
        pendingDelete = true;
        return builder;
      },
      then: (resolve: (val: unknown) => void) => {
        if (pendingDelete) {
          tables[tableName] = (tables[tableName] ?? []).filter(
            (row) => !filters.every(([k, v]) => row[k] === v),
          );
          resolve({ error: null });
          return;
        }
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

describe('SupabaseRepository 표준 테이블(_MST/_DTL/_INFO) 매핑 및 CRUD 검증', () => {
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
      {
        label: '월급',
        amount: 3000000,
        itemCode: 'SM_SAL',
        mobileGroupCode: 'INCOME',
        mobileGroupName: '수입',
        mobileGroupSortOrder: 1,
        calcTypeCode: 'NONE',
      },
      {
        label: '대출',
        amount: -500000,
        itemCode: 'SM_LOAN',
        mobileGroupCode: 'FIXED',
        mobileGroupName: '고정지출',
        mobileGroupSortOrder: 2,
        calcTypeCode: 'FIXED_POPUP',
      },
    ]);
  });

  it('이체 추가 및 삭제 시 del_yn=Y 소프트 삭제로 2줄 함께 처리한다', async () => {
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
    const softDeleted = tables.tb_jrnl_info.filter(
      (r) => r.tr_grp_id === pair[0].transferGroupId && r.del_yn === 'Y',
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
        { year: 2025, month: 10, code: 'A', amount: 150000 },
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
    expect(tables.tb_jrnl_info.some((r) => r.jrnl_id === 'imp-zero')).toBe(false);
    expect(tables.tb_jrnl_info.some((r) => r.jrnl_id === 'imp-1')).toBe(true);
  });

  it('saveMonthlyPlan: (ownerName, itemName) 중복을 제거하고 해당 연월을 교체 저장한다', async () => {
    const { client } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    await repo.saveMonthlyPlan(2027, 1, [
      { ownerName: '상민', itemName: '월급', itemCode: 'SM_SAL', signCode: 'IN', amount: 3100000, sortOrder: 1 },
      { ownerName: '상민', itemName: '월급', itemCode: 'SM_SAL', signCode: 'IN', amount: 3200000, sortOrder: 1 },
      { ownerName: '은지', itemName: '고정지출', itemCode: 'EJ_FIXED', signCode: 'OUT', amount: -100, sortOrder: 1 },
    ]);

    const rows = await repo.getMonthlyPlanRows(2027, 1);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.item_nm === '월급')?.plan_amt).toBe(3200000);
    expect(rows.find((r) => r.item_nm === '고정지출')?.plan_amt).toBe(0);
  });

  it('savePlanCalcDetails / getPlanCalcDetails: 빈 항목을 제외하고 순서를 재부여해 저장·조회한다', async () => {
    const { client } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    await repo.savePlanCalcDetails(2027, 2, 'EJ_FIXED', [
      { subItemName: '통신비', categoryCode: 'TELECOM', amount: 55000, sortOrder: 1, memo: '알뜰폰' },
      { subItemName: '   ', categoryCode: 'ETC', amount: 99999, sortOrder: 2, memo: '무시됨' },
      { subItemName: '보험료', categoryCode: 'INSURANCE', amount: 120000, sortOrder: 3, memo: '' },
    ]);

    const loaded = await repo.getPlanCalcDetails(2027, 2, 'EJ_FIXED');
    expect(loaded).toHaveLength(2);
    expect(loaded[0]).toMatchObject({
      year: 2027,
      month: 2,
      planItemCode: 'EJ_FIXED',
      subItemName: '통신비',
      categoryCode: 'TELECOM',
      amount: 55000,
      sortOrder: 1,
      memo: '알뜰폰',
    });
    expect(loaded[1]).toMatchObject({
      subItemName: '보험료',
      amount: 120000,
      sortOrder: 2,
    });
  });

  it('getCodeMaster: 사용자 정의 자산그룹명(acct_grp_nm)을 그대로 보존한다', async () => {
    const { client, tables } = createMockClient();
    tables.tb_acct_mst.push({
      acct_cd: 'G',
      acct_nm: '연금저축',
      acct_grp_cd: 'PENSION',
      acct_grp_nm: '노후 · 연금',
      memo_txt: '',
      use_yn: 'Y',
      sort_no: 3,
    });
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);
    const codes = await repo.getCodeMaster();
    expect(codes.find((c) => c.code === 'G')?.group).toBe('노후 · 연금');
  });

  it('getCurrentUserOwner: tb_user_auth_info에서 로그인 사용자 소유자(상민/은지)를 판정한다', async () => {
    const { client, tables } = createMockClient();
    const repo = new SupabaseRepository({ projectUrl: '', anonKey: '' }, client);

    tables.tb_user_auth_info = [];
    expect(await repo.getCurrentUserOwner()).toBeNull();

    tables.tb_user_auth_info = [{ disp_nm: '은지', role_cd: 'member' }];
    expect(await repo.getCurrentUserOwner()).toBe('은지');

    tables.tb_user_auth_info = [{ disp_nm: '', role_cd: 'owner' }];
    expect(await repo.getCurrentUserOwner()).toBe('상민');
  });
});
