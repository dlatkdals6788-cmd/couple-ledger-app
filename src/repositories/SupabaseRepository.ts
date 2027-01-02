import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createTransferPair } from '../domain/calculations';
import { resolveOwnerFromAuthRow, type PlanOwner } from '../domain/ownerOrder';
import { generateSortKey } from '../domain/sortKey';
import type {
  AccountGroup,
  CodeMasterItem,
  EntryDraft,
  JournalEntry,
  LedgerBackupPayload,
  OpeningBalanceItem,
  PcMonthlyPlanItem,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import type {
  CodeDetailItem,
  CodeGroupItem,
  FixedExpenseItem,
  PlanCalcDetail,
  PlanItemMaster,
} from '../types/master';
import type { LedgerRepository } from './LedgerRepository';

export interface SupabaseRepoConfig {
  projectUrl: string;
  anonKey: string;
  /** true: 브라우저 창을 닫으면 인증 세션도 함께 삭제 (회사/공용 PC용) */
  sessionOnly?: boolean;
}

export interface TbAcctMstRow {
  acct_cd: string;
  acct_nm: string;
  acct_grp_cd?: string;
  acct_grp_nm: string;
  memo_txt: string;
  use_yn: 'Y' | 'N' | string;
  sort_no: number;
}

export interface TbAcctOpenInfoRow {
  acct_cd: string;
  base_yr: number;
  base_mm: number;
  open_amt: number | string;
  note_txt?: string;
}

export interface TbJrnlInfoRow {
  jrnl_id: string;
  jrnl_yr: number;
  jrnl_mm: number;
  jrnl_dd: number;
  acct_cd: string;
  dep_amt: number | string;
  wdr_amt: number | string;
  desc_txt: string;
  memo_txt: string;
  tr_grp_id: string;
  sort_key: string;
  reg_user?: string;
  del_yn: 'Y' | 'N' | string;
}

export interface TbPlanMonInfoRow {
  plan_yr: number;
  plan_mm: number;
  owner_nm: '상민' | '은지';
  item_nm: string;
  sign_cd: 'IN' | 'OUT';
  plan_amt: number | string;
  sort_no: number;
  item_cd?: string | null;
}

export interface VwMobPlanInfoRow {
  plan_yr: number;
  plan_mm: number;
  owner_nm: '상민' | '은지';
  item_cd?: string | null;
  item_nm: string;
  sign_cd: 'IN' | 'OUT';
  plan_amt: number | string;
  mob_grp_cd?: string | null;
  mob_grp_nm?: string | null;
  mob_grp_sort_no?: number | string | null;
  mob_disp_yn?: string | null;
  calc_type_cd?: string | null;
  item_sort_no?: number | string | null;
}

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function translateSupabaseError(err: unknown): Error {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message)
        : String(err);

  const lower = raw.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return new Error('이메일 또는 비밀번호가 올바르지 않습니다.');
  }
  if (lower.includes('email not confirmed')) {
    return new Error('이메일 인증이 완료되지 않았습니다. Supabase Users에서 Auto Confirm 상태를 확인해 주세요.');
  }
  if (
    lower.includes('could not find the table') ||
    (lower.includes('relation') && lower.includes('does not exist'))
  ) {
    return new Error(
      '표준 테이블(_MST/_DTL/_INFO)이 아직 적용되지 않았습니다. Supabase SQL Editor에서 [20270101_테이블명_표준화] 쿼리를 실행해 주세요.',
    );
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return new Error(
      'DB 접근 권한이 없습니다. Supabase의 TB_USER_AUTH_INFO 테이블에 본인 이메일이 등록되었는지 확인해 주세요.',
    );
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return new Error('Supabase 서버에 연결할 수 없습니다. Project URL과 인터넷 연결을 확인해 주세요.');
  }
  return new Error(raw || 'Supabase 요청 중 오류가 발생했습니다.');
}

function mapAcctMstRow(row: TbAcctMstRow): CodeMasterItem {
  const group: AccountGroup = (row.acct_grp_nm ?? '').trim() || '기타';
  return {
    code: row.acct_cd,
    name: row.acct_nm,
    group,
    memo: row.memo_txt ?? '',
    active: String(row.use_yn).toUpperCase() !== 'N',
    sortOrder: Number(row.sort_no) || 1,
  };
}

function mapOpenInfoRow(row: TbAcctOpenInfoRow): OpeningBalanceItem {
  return {
    year: Number(row.base_yr),
    month: Number(row.base_mm),
    code: row.acct_cd,
    amount: Number(row.open_amt) || 0,
  };
}

function mapJrnlRow(row: TbJrnlInfoRow): JournalEntry {
  return {
    id: row.jrnl_id,
    year: Number(row.jrnl_yr),
    month: Number(row.jrnl_mm),
    day: Number(row.jrnl_dd),
    code: row.acct_cd,
    deposit: Number(row.dep_amt) || 0,
    withdraw: Number(row.wdr_amt) || 0,
    desc: row.desc_txt ?? '',
    memo: row.memo_txt ?? '',
    sortKey: row.sort_key || generateSortKey(Number(row.jrnl_mm), Number(row.jrnl_dd), row.acct_cd),
    transferGroupId: row.tr_grp_id ?? '',
  };
}

function toJrnlRow(entry: JournalEntry, regUser = ''): TbJrnlInfoRow {
  return {
    jrnl_id: entry.id,
    jrnl_yr: entry.year,
    jrnl_mm: entry.month,
    jrnl_dd: entry.day,
    acct_cd: entry.code,
    dep_amt: Number(entry.deposit) || 0,
    wdr_amt: Number(entry.withdraw) || 0,
    desc_txt: entry.desc.trim(),
    memo_txt: entry.memo.trim(),
    tr_grp_id: entry.transferGroupId || '',
    sort_key: entry.sortKey || generateSortKey(entry.month, entry.day, entry.code),
    reg_user: regUser,
    del_yn: 'N',
  };
}

function mapPlanMonRows(rows: readonly TbPlanMonInfoRow[]): PcMonthlySettlementPlan[] {
  const bucket = new Map<
    string,
    { year: number; month: number; sangmin: PcMonthlyPlanItem[]; eunji: PcMonthlyPlanItem[] }
  >();
  const sorted = [...rows].sort(
    (a, b) => a.plan_yr - b.plan_yr || a.plan_mm - b.plan_mm || a.sort_no - b.sort_no,
  );

  for (const r of sorted) {
    const key = `${r.plan_yr}-${r.plan_mm}`;
    let target = bucket.get(key);
    if (!target) {
      target = { year: r.plan_yr, month: r.plan_mm, sangmin: [], eunji: [] };
      bucket.set(key, target);
    }
    const raw = Math.abs(Number(r.plan_amt) || 0);
    const signed = r.sign_cd === 'IN' ? raw : -raw;
    const item: PcMonthlyPlanItem = { label: r.item_nm, amount: signed };
    if (r.owner_nm === '상민') {
      target.sangmin.push(item);
    } else {
      target.eunji.push(item);
    }
  }

  return Array.from(bucket.values());
}

function mapVwMobPlanRows(rows: readonly VwMobPlanInfoRow[]): PcMonthlySettlementPlan[] {
  const bucket = new Map<
    string,
    { year: number; month: number; sangmin: PcMonthlyPlanItem[]; eunji: PcMonthlyPlanItem[] }
  >();
  const sorted = [...rows].sort(
    (a, b) =>
      Number(a.plan_yr) - Number(b.plan_yr) ||
      Number(a.plan_mm) - Number(b.plan_mm) ||
      (Number(a.mob_grp_sort_no) || 999) - (Number(b.mob_grp_sort_no) || 999) ||
      (Number(a.item_sort_no) || 999) - (Number(b.item_sort_no) || 999),
  );

  for (const r of sorted) {
    const key = `${r.plan_yr}-${r.plan_mm}`;
    let target = bucket.get(key);
    if (!target) {
      target = { year: Number(r.plan_yr), month: Number(r.plan_mm), sangmin: [], eunji: [] };
      bucket.set(key, target);
    }
    const raw = Math.abs(Number(r.plan_amt) || 0);
    const signed = r.sign_cd === 'IN' ? raw : -raw;
    const item: PcMonthlyPlanItem = {
      label: r.item_nm,
      amount: signed,
      itemCode: r.item_cd ?? undefined,
      mobileGroupCode: r.mob_grp_cd ?? undefined,
      mobileGroupName: r.mob_grp_nm ?? undefined,
      mobileGroupSortOrder:
        r.mob_grp_sort_no !== null && r.mob_grp_sort_no !== undefined
          ? Number(r.mob_grp_sort_no)
          : undefined,
      calcTypeCode: r.calc_type_cd ?? undefined,
    };
    if (r.owner_nm === '상민') {
      target.sangmin.push(item);
    } else {
      target.eunji.push(item);
    }
  }

  return Array.from(bucket.values());
}

const clientCache = new Map<string, SupabaseClient>();

function getOrCreateClient(config: SupabaseRepoConfig): SupabaseClient {
  const modeKey = config.sessionOnly ? 'session' : 'local';
  const cacheKey = `${config.projectUrl}::${config.anonKey}::${modeKey}`;
  const cached = clientCache.get(cacheKey);
  if (cached) return cached;

  const storage =
    typeof window !== 'undefined'
      ? config.sessionOnly
        ? window.sessionStorage
        : window.localStorage
      : undefined;

  const client = createClient(config.projectUrl, config.anonKey, {
    auth: {
      persistSession: Boolean(storage),
      autoRefreshToken: true,
      storage,
      storageKey: `couple-ledger-sb-auth-${modeKey}`,
    },
  });
  clientCache.set(cacheKey, client);
  return client;
}

/**
 * Supabase (PostgreSQL) 정식 DB 구현체 — ERP 표준 명명(_MST / _DTL / _INFO)
 * - TB_COMM_CODE_MST / TB_COMM_CODE_DTL (공통코드)
 * - TB_ACCT_MST / TB_ACCT_OPEN_INFO / TB_PLAN_ITEM_MST / TB_FIXED_EXP_MST (기준정보)
 * - TB_JRNL_INFO / TB_PLAN_MON_INFO / TB_PLAN_CALC_DTL (원장/월정산)
 */
export class SupabaseRepository implements LedgerRepository {
  private readonly client: SupabaseClient;

  constructor(config: SupabaseRepoConfig, injectedClient?: SupabaseClient) {
    if (!injectedClient && (!config.projectUrl.trim() || !config.anonKey.trim())) {
      throw new Error('Supabase Project URL과 Anon Key를 모두 입력해 주세요.');
    }
    this.client = injectedClient ?? getOrCreateClient(config);
  }

  async signInWithPassword(email: string, password: string): Promise<string> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw translateSupabaseError(error);
    return data.user?.email ?? email.trim();
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw translateSupabaseError(error);
  }

  async getSessionUserEmail(): Promise<string | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error) return null;
    return data.session?.user?.email ?? null;
  }

  async getCurrentUserOwner(): Promise<PlanOwner | null> {
    const { data, error } = await this.client
      .from('tb_user_auth_info')
      .select('disp_nm, role_cd')
      .maybeSingle();
    if (error || !data) return null;
    return resolveOwnerFromAuthRow(data as { disp_nm?: string | null; role_cd?: string | null });
  }

  async loadAllSnapshot(): Promise<{
    codeMaster: readonly CodeMasterItem[];
    entries: JournalEntry[];
    pcMonthlyPlans: PcMonthlySettlementPlan[];
    openingBalances: OpeningBalanceItem[];
    planItemMasters: PlanItemMaster[];
    codeDetails: CodeDetailItem[];
    currentUserOwner: PlanOwner | null;
  }> {
    const [
      codeMaster,
      entries,
      pcMonthlyPlans,
      openingBalances,
      planItemMasters,
      codeDetails,
      currentUserOwner,
    ] = await Promise.all([
      this.getCodeMaster(),
      this.getEntries(),
      this.getPcMonthlyPlans(),
      this.getOpeningBalances(),
      this.getPlanItemMasters().catch(() => [] as PlanItemMaster[]),
      this.getCodeDetails().catch(() => [] as CodeDetailItem[]),
      this.getCurrentUserOwner().catch(() => null),
    ]);
    return {
      codeMaster,
      entries,
      pcMonthlyPlans,
      openingBalances,
      planItemMasters,
      codeDetails,
      currentUserOwner,
    };
  }

  async getCodeMaster(): Promise<readonly CodeMasterItem[]> {
    const { data, error } = await this.client
      .from('tb_acct_mst')
      .select('acct_cd, acct_nm, acct_grp_cd, acct_grp_nm, memo_txt, use_yn, sort_no')
      .order('sort_no', { ascending: true })
      .order('acct_cd', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as TbAcctMstRow[]).map(mapAcctMstRow);
  }

  async getOpeningBalances(): Promise<OpeningBalanceItem[]> {
    const { data, error } = await this.client
      .from('tb_acct_open_info')
      .select('acct_cd, base_yr, base_mm, open_amt, note_txt')
      .order('base_yr', { ascending: true })
      .order('base_mm', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as TbAcctOpenInfoRow[]).map(mapOpenInfoRow);
  }

  async getEntries(): Promise<JournalEntry[]> {
    const { data, error } = await this.client
      .from('tb_jrnl_info')
      .select(
        'jrnl_id, jrnl_yr, jrnl_mm, jrnl_dd, acct_cd, dep_amt, wdr_amt, desc_txt, memo_txt, tr_grp_id, sort_key, del_yn',
      )
      .eq('del_yn', 'N')
      .order('jrnl_yr', { ascending: true })
      .order('jrnl_mm', { ascending: true })
      .order('jrnl_dd', { ascending: true })
      .order('sort_key', { ascending: true })
      .order('jrnl_id', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as TbJrnlInfoRow[]).map(mapJrnlRow);
  }

  async getPcMonthlyPlans(): Promise<PcMonthlySettlementPlan[]> {
    const { data, error } = await this.client
      .from('vw_mob_plan_info')
      .select(
        'plan_yr, plan_mm, owner_nm, item_cd, item_nm, sign_cd, plan_amt, mob_grp_cd, mob_grp_nm, mob_grp_sort_no, mob_disp_yn, calc_type_cd, item_sort_no',
      )
      .order('plan_yr', { ascending: true })
      .order('plan_mm', { ascending: true })
      .order('mob_grp_sort_no', { ascending: true })
      .order('item_sort_no', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return mapVwMobPlanRows((data ?? []) as VwMobPlanInfoRow[]);
  }

  /**
   * 백업 전용: 모바일 비노출(MOB_DISP_YN='N') 항목까지 포함한 월정산 원본 전체 조회
   */
  async getAllRawMonthlyPlans(): Promise<PcMonthlySettlementPlan[]> {
    const { data, error } = await this.client
      .from('tb_plan_mon_info')
      .select('plan_yr, plan_mm, owner_nm, item_nm, sign_cd, plan_amt, sort_no, item_cd')
      .order('plan_yr', { ascending: true })
      .order('plan_mm', { ascending: true })
      .order('sort_no', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return mapPlanMonRows((data ?? []) as TbPlanMonInfoRow[]);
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

    const email = (await this.getSessionUserEmail()) ?? '';
    const entry: JournalEntry = {
      id: makeUniqueId('sb'),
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

    const { error } = await this.client.from('tb_jrnl_info').insert([toJrnlRow(entry, email)]);
    if (error) throw translateSupabaseError(error);
    return entry;
  }

  async addTransferPair(draft: EntryDraft): Promise<[JournalEntry, JournalEntry]> {
    const email = (await this.getSessionUserEmail()) ?? '';
    const pair = createTransferPair(draft, makeUniqueId('tr'), makeUniqueId('grp'));
    const { error } = await this.client
      .from('tb_jrnl_info')
      .insert(pair.map((p) => toJrnlRow(p, email)));
    if (error) throw translateSupabaseError(error);
    return pair;
  }

  async updateEntry(entryId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    if (draft.mode === 'transfer') {
      const { error: delErr } = await this.client
        .from('tb_jrnl_info')
        .update({ del_yn: 'Y' })
        .eq('jrnl_id', entryId);
      if (delErr) throw translateSupabaseError(delErr);
      await this.addTransferPair(draft);
      return this.getEntries();
    }

    const email = (await this.getSessionUserEmail()) ?? '';
    const { error } = await this.client
      .from('tb_jrnl_info')
      .update({
        jrnl_yr: draft.year,
        jrnl_mm: draft.month,
        jrnl_dd: draft.day,
        acct_cd: draft.code,
        dep_amt: draft.mode === 'deposit' ? draft.amount : 0,
        wdr_amt: draft.mode === 'withdraw' ? draft.amount : 0,
        desc_txt: draft.desc.trim(),
        memo_txt: draft.memo.trim(),
        sort_key: generateSortKey(draft.month, draft.day, draft.code),
        tr_grp_id: '',
        reg_user: email,
      })
      .eq('jrnl_id', entryId);
    if (error) throw translateSupabaseError(error);
    return this.getEntries();
  }

  async updateTransferPair(transferGroupId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    const { error: delErr } = await this.client
      .from('tb_jrnl_info')
      .update({ del_yn: 'Y' })
      .eq('tr_grp_id', transferGroupId);
    if (delErr) throw translateSupabaseError(delErr);

    if (draft.mode !== 'transfer') {
      await this.addEntry(draft);
      return this.getEntries();
    }

    const email = (await this.getSessionUserEmail()) ?? '';
    const pair = createTransferPair(draft, makeUniqueId('tr'), transferGroupId);
    const { error: insErr } = await this.client
      .from('tb_jrnl_info')
      .insert(pair.map((p) => toJrnlRow(p, email)));
    if (insErr) throw translateSupabaseError(insErr);
    return this.getEntries();
  }

  async deleteEntry(entryId: string): Promise<JournalEntry[]> {
    const { data, error: fetchErr } = await this.client
      .from('tb_jrnl_info')
      .select('jrnl_id, tr_grp_id')
      .eq('jrnl_id', entryId)
      .maybeSingle();
    if (fetchErr) throw translateSupabaseError(fetchErr);

    const groupId = (data as { tr_grp_id?: string } | null)?.tr_grp_id ?? '';
    if (groupId) {
      const { error } = await this.client
        .from('tb_jrnl_info')
        .update({ del_yn: 'Y' })
        .eq('tr_grp_id', groupId);
      if (error) throw translateSupabaseError(error);
    } else {
      const { error } = await this.client
        .from('tb_jrnl_info')
        .update({ del_yn: 'Y' })
        .eq('jrnl_id', entryId);
      if (error) throw translateSupabaseError(error);
    }
    return this.getEntries();
  }

  async exportBackup(): Promise<LedgerBackupPayload> {
    const [entries, pcMonthlyPlans, openingBalances] = await Promise.all([
      this.getEntries(),
      this.getAllRawMonthlyPlans(),
      this.getOpeningBalances(),
    ]);
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries,
      pcMonthlyPlans,
      openingBalances,
    };
  }

  async importFromSnapshot(snapshot: {
    codeMaster?: readonly CodeMasterItem[];
    entries: readonly JournalEntry[];
    pcMonthlyPlans: readonly PcMonthlySettlementPlan[];
    openingBalances?: readonly OpeningBalanceItem[];
  }): Promise<{ entriesCount: number; openingCount: number; planCount: number; skippedCount: number }> {
    const email = (await this.getSessionUserEmail()) ?? '';

    if (snapshot.codeMaster && snapshot.codeMaster.length > 0) {
      const accountRows = snapshot.codeMaster.map((c) => ({
        acct_cd: c.code,
        acct_nm: c.name,
        acct_grp_cd: c.group === '저축 · 투자' ? 'SAVING' : 'SHARED',
        acct_grp_nm: c.group,
        memo_txt: c.memo ?? '',
        use_yn: c.active ? 'Y' : 'N',
        sort_no: c.sortOrder || 1,
      }));
      const { error } = await this.client
        .from('tb_acct_mst')
        .upsert(accountRows, { onConflict: 'acct_cd', ignoreDuplicates: true });
      if (error) throw translateSupabaseError(error);
    }

    const openingMap = new Map<string, TbAcctOpenInfoRow>();
    for (const o of snapshot.openingBalances ?? []) {
      const key = `${o.code}-${o.year}-${o.month}`;
      openingMap.set(key, {
        acct_cd: o.code,
        base_yr: o.year,
        base_mm: o.month,
        open_amt: Math.round(o.amount),
        note_txt: 'Google 시트 이관/복원',
      });
    }
    const openingRows = Array.from(openingMap.values());
    if (openingRows.length > 0) {
      const { error } = await this.client
        .from('tb_acct_open_info')
        .upsert(openingRows, { onConflict: 'acct_cd,base_yr,base_mm' });
      if (error) throw translateSupabaseError(error);
    }

    let skippedCount = 0;
    const validEntries: JournalEntry[] = [];
    for (const e of snapshot.entries) {
      const dep = Math.max(0, Math.round(Number(e.deposit) || 0));
      const wdr = Math.max(0, Math.round(Number(e.withdraw) || 0));
      const isOneSided = (dep > 0 && wdr === 0) || (wdr > 0 && dep === 0);
      if (!isOneSided) {
        skippedCount += 1;
        continue;
      }
      validEntries.push({ ...e, deposit: dep, withdraw: wdr });
    }

    const chunkSize = 200;
    for (let i = 0; i < validEntries.length; i += chunkSize) {
      const chunk = validEntries.slice(i, i + chunkSize).map((e) => toJrnlRow(e, email));
      const { error } = await this.client
        .from('tb_jrnl_info')
        .upsert(chunk, { onConflict: 'jrnl_id' });
      if (error) throw translateSupabaseError(error);
    }

    const planMap = new Map<string, TbPlanMonInfoRow>();
    for (const plan of snapshot.pcMonthlyPlans) {
      plan.sangmin.forEach((item, idx) => {
        if (!item.label.trim()) return;
        const row: TbPlanMonInfoRow = {
          plan_yr: plan.year,
          plan_mm: plan.month,
          owner_nm: '상민',
          item_nm: item.label.trim(),
          sign_cd: item.amount >= 0 ? 'IN' : 'OUT',
          plan_amt: Math.abs(Math.round(item.amount)),
          sort_no: idx + 1,
        };
        planMap.set(`${row.plan_yr}-${row.plan_mm}-${row.owner_nm}-${row.item_nm}`, row);
      });
      plan.eunji.forEach((item, idx) => {
        if (!item.label.trim()) return;
        const row: TbPlanMonInfoRow = {
          plan_yr: plan.year,
          plan_mm: plan.month,
          owner_nm: '은지',
          item_nm: item.label.trim(),
          sign_cd: item.amount >= 0 ? 'IN' : 'OUT',
          plan_amt: Math.abs(Math.round(item.amount)),
          sort_no: idx + 1,
        };
        planMap.set(`${row.plan_yr}-${row.plan_mm}-${row.owner_nm}-${row.item_nm}`, row);
      });
    }
    const planRows = Array.from(planMap.values());
    if (planRows.length > 0) {
      const { error } = await this.client
        .from('tb_plan_mon_info')
        .upsert(planRows, { onConflict: 'plan_yr,plan_mm,owner_nm,item_nm' });
      if (error) throw translateSupabaseError(error);
    }

    return {
      entriesCount: validEntries.length,
      openingCount: openingRows.length,
      planCount: planRows.length,
      skippedCount,
    };
  }

  async importBackup(payload: LedgerBackupPayload): Promise<void> {
    await this.importFromSnapshot(payload);
  }

  async appendImportedEntries(entries: JournalEntry[]): Promise<JournalEntry[]> {
    const email = (await this.getSessionUserEmail()) ?? '';
    if (entries.length === 0) return this.getEntries();

    const chunkSize = 200;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize).map((e) => ({
        ...toJrnlRow({ ...e, id: e.id || makeUniqueId('csv') }, email),
      }));
      const { error } = await this.client
        .from('tb_jrnl_info')
        .upsert(chunk, { onConflict: 'jrnl_id' });
      if (error) throw translateSupabaseError(error);
    }
    return this.getEntries();
  }

  async resetToSeed(): Promise<void> {
    throw new Error('실제 Supabase DB에서는 더미 데이터 초기화를 허용하지 않습니다.');
  }

  // --------------------------------------------------------------------------
  // 공통코드 관리 (TB_COMM_CODE_MST / TB_COMM_CODE_DTL)
  // --------------------------------------------------------------------------
  async getCodeGroups(): Promise<CodeGroupItem[]> {
    const { data, error } = await this.client
      .from('tb_comm_code_mst')
      .select(
        'grp_cd, grp_nm, desc_txt, attr1_lbl, attr2_lbl, attr3_lbl, attr4_lbl, ref_grp_cd, sys_yn, use_yn, sort_no',
      )
      .order('sort_no', { ascending: true })
      .order('grp_cd', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      groupCode: String(r.grp_cd ?? ''),
      groupName: String(r.grp_nm ?? ''),
      description: String(r.desc_txt ?? ''),
      attr1Label: String(r.attr1_lbl ?? ''),
      attr2Label: String(r.attr2_lbl ?? ''),
      attr3Label: String(r.attr3_lbl ?? ''),
      attr4Label: String(r.attr4_lbl ?? ''),
      refGroupCode: String(r.ref_grp_cd ?? ''),
      systemYn: String(r.sys_yn ?? 'N').toUpperCase() === 'Y',
      active: String(r.use_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_no) || 1,
    }));
  }

  async saveCodeGroup(item: CodeGroupItem): Promise<void> {
    const code = item.groupCode.trim().toUpperCase();
    if (!code || !item.groupName.trim()) {
      throw new Error('그룹 코드와 그룹명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_comm_code_mst').upsert(
      [
        {
          grp_cd: code,
          grp_nm: item.groupName.trim(),
          desc_txt: item.description.trim(),
          attr1_lbl: item.attr1Label.trim(),
          attr2_lbl: item.attr2Label.trim(),
          attr3_lbl: item.attr3Label.trim(),
          attr4_lbl: item.attr4Label.trim(),
          ref_grp_cd: item.refGroupCode.trim() || null,
          sys_yn: item.systemYn ? 'Y' : 'N',
          use_yn: item.active ? 'Y' : 'N',
          sort_no: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'grp_cd' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteCodeGroup(groupCode: string): Promise<void> {
    const { error } = await this.client
      .from('tb_comm_code_mst')
      .delete()
      .eq('grp_cd', groupCode);
    if (error) throw translateSupabaseError(error);
  }

  async getCodeDetails(groupCode?: string): Promise<CodeDetailItem[]> {
    let query = this.client
      .from('tb_comm_code_dtl')
      .select(
        'grp_cd, cd, cd_nm, attr1, attr2, attr3, attr4, ref_grp_cd, ref_cd, memo_txt, use_yn, sort_no',
      );
    if (groupCode) {
      query = query.eq('grp_cd', groupCode);
    }
    const { data, error } = await query
      .order('grp_cd', { ascending: true })
      .order('sort_no', { ascending: true })
      .order('cd', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      groupCode: String(r.grp_cd ?? ''),
      code: String(r.cd ?? ''),
      codeName: String(r.cd_nm ?? ''),
      attr1: String(r.attr1 ?? ''),
      attr2: String(r.attr2 ?? ''),
      attr3: String(r.attr3 ?? ''),
      attr4: String(r.attr4 ?? ''),
      refGroupCode: String(r.ref_grp_cd ?? ''),
      refCode: String(r.ref_cd ?? ''),
      memo: String(r.memo_txt ?? ''),
      active: String(r.use_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_no) || 1,
    }));
  }

  async saveCodeDetail(item: CodeDetailItem): Promise<void> {
    if (!item.groupCode.trim() || !item.code.trim() || !item.codeName.trim()) {
      throw new Error('그룹 코드, 상세 코드, 코드명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_comm_code_dtl').upsert(
      [
        {
          grp_cd: item.groupCode.trim(),
          cd: item.code.trim().toUpperCase(),
          cd_nm: item.codeName.trim(),
          attr1: item.attr1.trim(),
          attr2: item.attr2.trim(),
          attr3: item.attr3.trim(),
          attr4: item.attr4.trim(),
          ref_grp_cd: item.refGroupCode.trim(),
          ref_cd: item.refCode.trim(),
          memo_txt: item.memo.trim(),
          use_yn: item.active ? 'Y' : 'N',
          sort_no: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'grp_cd,cd' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteCodeDetail(groupCode: string, code: string): Promise<void> {
    const { error } = await this.client
      .from('tb_comm_code_dtl')
      .delete()
      .eq('grp_cd', groupCode)
      .eq('cd', code);
    if (error) throw translateSupabaseError(error);
  }

  // --------------------------------------------------------------------------
  // 기준정보 관리 (TB_ACCT_MST / TB_ACCT_OPEN_INFO / TB_PLAN_ITEM_MST / TB_FIXED_EXP_MST)
  // --------------------------------------------------------------------------
  async saveAccountMaster(item: CodeMasterItem): Promise<void> {
    const code = item.code.trim().toUpperCase();
    if (!code || !item.name.trim()) {
      throw new Error('통장 코드와 통장명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_acct_mst').upsert(
      [
        {
          acct_cd: code,
          acct_nm: item.name.trim(),
          acct_grp_cd: item.group === '저축 · 투자' ? 'SAVING' : 'SHARED',
          acct_grp_nm: item.group,
          memo_txt: item.memo.trim(),
          use_yn: item.active ? 'Y' : 'N',
          sort_no: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'acct_cd' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async saveOpeningBalance(item: OpeningBalanceItem & { note?: string }): Promise<void> {
    if (!item.code.trim()) {
      throw new Error('통장 코드를 선택해 주세요.');
    }
    const { error } = await this.client.from('tb_acct_open_info').upsert(
      [
        {
          acct_cd: item.code.trim(),
          base_yr: Number(item.year),
          base_mm: Number(item.month),
          open_amt: Math.round(Number(item.amount) || 0),
          note_txt: (item.note ?? '').trim(),
        },
      ],
      { onConflict: 'acct_cd,base_yr,base_mm' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteOpeningBalance(code: string, year: number, month: number): Promise<void> {
    const { error } = await this.client
      .from('tb_acct_open_info')
      .delete()
      .eq('acct_cd', code)
      .eq('base_yr', year)
      .eq('base_mm', month);
    if (error) throw translateSupabaseError(error);
  }

  async getPlanItemMasters(): Promise<PlanItemMaster[]> {
    const { data, error } = await this.client
      .from('tb_plan_item_mst')
      .select(
        'item_cd, owner_cd, owner_nm, item_nm, sign_cd, mob_grp_cd, mob_disp_yn, calc_type_cd, start_ym, end_ym, memo_txt, use_yn, sort_no',
      )
      .order('owner_nm', { ascending: true })
      .order('sort_no', { ascending: true })
      .order('item_cd', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      itemCode: String(r.item_cd ?? ''),
      ownerCode: String(r.owner_cd ?? 'SANGMIN'),
      ownerName: r.owner_nm === '은지' ? '은지' : '상민',
      itemName: String(r.item_nm ?? ''),
      signCode: r.sign_cd === 'IN' ? 'IN' : 'OUT',
      mobileGroupCode: String(r.mob_grp_cd ?? 'CARD'),
      mobileVisible: String(r.mob_disp_yn ?? 'Y').toUpperCase() !== 'N',
      calcTypeCode: String(r.calc_type_cd ?? 'NONE'),
      startYm: String(r.start_ym ?? '2025-01'),
      endYm: String(r.end_ym ?? ''),
      memo: String(r.memo_txt ?? ''),
      active: String(r.use_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_no) || 1,
    }));
  }

  async savePlanItemMaster(item: PlanItemMaster): Promise<void> {
    const itemCode = item.itemCode.trim().toUpperCase();
    if (!itemCode || !item.itemName.trim()) {
      throw new Error('항목 코드와 항목명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_plan_item_mst').upsert(
      [
        {
          item_cd: itemCode,
          owner_cd: item.ownerCode || (item.ownerName === '은지' ? 'EUNJI' : 'SANGMIN'),
          owner_nm: item.ownerName,
          item_nm: item.itemName.trim(),
          sign_cd: item.signCode,
          mob_grp_cd: item.mobileGroupCode || 'CARD',
          mob_disp_yn: item.mobileVisible ? 'Y' : 'N',
          calc_type_cd: item.calcTypeCode || 'NONE',
          start_ym: item.startYm.trim() || '2025-01',
          end_ym: item.endYm.trim(),
          memo_txt: item.memo.trim(),
          use_yn: item.active ? 'Y' : 'N',
          sort_no: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'item_cd' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deletePlanItemMaster(itemCode: string): Promise<void> {
    const { error } = await this.client
      .from('tb_plan_item_mst')
      .delete()
      .eq('item_cd', itemCode);
    if (error) throw translateSupabaseError(error);
  }

  async getFixedExpenseItems(): Promise<FixedExpenseItem[]> {
    const { data, error } = await this.client
      .from('tb_fixed_exp_mst')
      .select(
        'fixed_id, item_cd, sub_item_nm, cat_cd, def_amt, memo_txt, use_yn, sort_no',
      )
      .order('item_cd', { ascending: true })
      .order('sort_no', { ascending: true })
      .order('fixed_id', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.fixed_id),
      planItemCode: String(r.item_cd ?? ''),
      subItemName: String(r.sub_item_nm ?? ''),
      categoryCode: String(r.cat_cd ?? 'ETC'),
      defaultAmount: Number(r.def_amt) || 0,
      memo: String(r.memo_txt ?? ''),
      active: String(r.use_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_no) || 1,
    }));
  }

  async saveFixedExpenseItem(item: FixedExpenseItem): Promise<void> {
    if (!item.planItemCode.trim() || !item.subItemName.trim()) {
      throw new Error('연결 월정산 항목과 세부 항목명을 모두 입력해 주세요.');
    }
    const row = {
      item_cd: item.planItemCode.trim(),
      sub_item_nm: item.subItemName.trim(),
      cat_cd: item.categoryCode || 'ETC',
      def_amt: Math.max(0, Math.round(Number(item.defaultAmount) || 0)),
      memo_txt: item.memo.trim(),
      use_yn: item.active ? 'Y' : 'N',
      sort_no: Number(item.sortOrder) || 1,
    };
    if (item.id) {
      const { error } = await this.client
        .from('tb_fixed_exp_mst')
        .update(row)
        .eq('fixed_id', item.id);
      if (error) throw translateSupabaseError(error);
    } else {
      const { error } = await this.client.from('tb_fixed_exp_mst').insert([row]);
      if (error) throw translateSupabaseError(error);
    }
  }

  async deleteFixedExpenseItem(id: number): Promise<void> {
    const { error } = await this.client.from('tb_fixed_exp_mst').delete().eq('fixed_id', id);
    if (error) throw translateSupabaseError(error);
  }

  // --------------------------------------------------------------------------
  // PC 월정산 및 계산기 세부 내역 (TB_PLAN_MON_INFO / TB_PLAN_CALC_DTL)
  // --------------------------------------------------------------------------
  async getMonthlyPlanRows(year: number, month: number): Promise<TbPlanMonInfoRow[]> {
    const { data, error } = await this.client
      .from('tb_plan_mon_info')
      .select('plan_yr, plan_mm, owner_nm, item_nm, sign_cd, plan_amt, sort_no, item_cd')
      .eq('plan_yr', year)
      .eq('plan_mm', month)
      .order('owner_nm', { ascending: true })
      .order('sort_no', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return (data ?? []) as TbPlanMonInfoRow[];
  }

  async saveMonthlyPlan(
    year: number,
    month: number,
    rows: readonly {
      ownerName: '상민' | '은지';
      itemName: string;
      itemCode?: string | null;
      signCode: 'IN' | 'OUT';
      amount: number;
      sortOrder: number;
    }[],
  ): Promise<void> {
    // UNIQUE(plan_yr, plan_mm, owner_nm, item_nm) 제약에 맞춰 중복 제거 후 월 단위 교체
    const dedupMap = new Map<string, TbPlanMonInfoRow>();
    for (const r of rows) {
      const cleanName = r.itemName.trim();
      if (!cleanName) continue;
      const key = `${r.ownerName}::${cleanName}`;
      dedupMap.set(key, {
        plan_yr: year,
        plan_mm: month,
        owner_nm: r.ownerName,
        item_nm: cleanName,
        item_cd: r.itemCode?.trim() || null,
        sign_cd: r.signCode,
        plan_amt: Math.max(0, Math.round(Number(r.amount) || 0)),
        sort_no: Number(r.sortOrder) || 1,
      });
    }

    const { error: delErr } = await this.client
      .from('tb_plan_mon_info')
      .delete()
      .eq('plan_yr', year)
      .eq('plan_mm', month);
    if (delErr) throw translateSupabaseError(delErr);

    const payload = Array.from(dedupMap.values());
    if (payload.length > 0) {
      const { error: insErr } = await this.client.from('tb_plan_mon_info').insert(payload);
      if (insErr) throw translateSupabaseError(insErr);
    }
  }

  async getPlanCalcDetails(
    year: number,
    month: number,
    planItemCode?: string,
  ): Promise<PlanCalcDetail[]> {
    let query = this.client
      .from('tb_plan_calc_dtl')
      .select('calc_dtl_id, plan_yr, plan_mm, item_cd, sub_item_nm, cat_cd, dtl_amt, sort_no, memo_txt')
      .eq('plan_yr', year)
      .eq('plan_mm', month);
    if (planItemCode) {
      query = query.eq('item_cd', planItemCode);
    }
    const { data, error } = await query
      .order('item_cd', { ascending: true })
      .order('sort_no', { ascending: true })
      .order('calc_dtl_id', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: r.calc_dtl_id !== undefined ? Number(r.calc_dtl_id) : undefined,
      year: Number(r.plan_yr),
      month: Number(r.plan_mm),
      planItemCode: String(r.item_cd ?? ''),
      subItemName: String(r.sub_item_nm ?? ''),
      categoryCode: String(r.cat_cd ?? 'ETC'),
      amount: Number(r.dtl_amt) || 0,
      sortOrder: Number(r.sort_no) || 1,
      memo: String(r.memo_txt ?? ''),
    }));
  }

  async savePlanCalcDetails(
    year: number,
    month: number,
    planItemCode: string,
    details: readonly Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>[],
  ): Promise<void> {
    const cleanItemCode = planItemCode.trim();
    if (!cleanItemCode) {
      throw new Error('월정산 항목 코드가 필요합니다.');
    }

    const { error: delErr } = await this.client
      .from('tb_plan_calc_dtl')
      .delete()
      .eq('plan_yr', year)
      .eq('plan_mm', month)
      .eq('item_cd', cleanItemCode);
    if (delErr) throw translateSupabaseError(delErr);

    const payload = details
      .map((d) => ({
        plan_yr: year,
        plan_mm: month,
        item_cd: cleanItemCode,
        sub_item_nm: d.subItemName.trim(),
        cat_cd: d.categoryCode.trim() || 'ETC',
        dtl_amt: Math.max(0, Math.round(Number(d.amount) || 0)),
        memo_txt: (d.memo ?? '').trim(),
      }))
      .filter((d) => d.sub_item_nm.length > 0)
      .map((d, idx) => ({
        ...d,
        sort_no: idx + 1,
      }));

    if (payload.length > 0) {
      const { error: insErr } = await this.client.from('tb_plan_calc_dtl').insert(payload);
      if (insErr) throw translateSupabaseError(insErr);
    }
  }
}
