import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createTransferPair } from '../domain/calculations';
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
  CodeGroupItem,
  CodeDetailItem,
  FixedExpenseItem,
  PlanItemMaster,
} from '../types/master';
import type { LedgerRepository } from './LedgerRepository';

export interface SupabaseRepoConfig {
  projectUrl: string;
  anonKey: string;
  /** true: 브라우저 창을 닫으면 인증 세션도 함께 삭제 (회사/공용 PC용) */
  sessionOnly?: boolean;
}

export interface SupabaseAccountRow {
  code: string;
  name: string;
  group_name: string;
  memo: string;
  active_yn: 'Y' | 'N' | string;
  sort_order: number;
}

export interface SupabaseOpeningRow {
  account_code: string;
  base_year: number;
  base_month: number;
  opening_amount: number | string;
  note?: string;
}

export interface SupabaseJournalRow {
  id: string;
  year: number;
  month: number;
  day: number;
  account_code: string;
  deposit: number | string;
  withdraw: number | string;
  desc_text: string;
  memo: string;
  transfer_group_id: string;
  sort_key: string;
  created_by?: string;
  deleted_yn: 'Y' | 'N' | string;
}

export interface SupabaseMonthlyPlanRow {
  year: number;
  month: number;
  owner: '상민' | '은지';
  item_name: string;
  sign: 'IN' | 'OUT';
  amount: number | string;
  sort_order: number;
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
      '확장 테이블이 아직 없습니다. Supabase SQL Editor에서 [20270101_코드_기준정보_확장] 쿼리를 먼저 실행해 주세요.',
    );
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return new Error(
      'DB 접근 권한이 없습니다. Supabase의 tb_allowed_users 테이블에 본인 이메일이 등록되었는지 확인해 주세요.',
    );
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return new Error('Supabase 서버에 연결할 수 없습니다. Project URL과 인터넷 연결을 확인해 주세요.');
  }
  return new Error(raw || 'Supabase 요청 중 오류가 발생했습니다.');
}

function mapAccountRow(row: SupabaseAccountRow): CodeMasterItem {
  const group: AccountGroup =
    row.group_name === '저축 · 투자' ? '저축 · 투자' : '공동 통장';
  return {
    code: row.code,
    name: row.name,
    group,
    memo: row.memo ?? '',
    active: String(row.active_yn).toUpperCase() !== 'N',
    sortOrder: Number(row.sort_order) || 1,
  };
}

function mapOpeningRow(row: SupabaseOpeningRow): OpeningBalanceItem {
  return {
    year: Number(row.base_year),
    month: Number(row.base_month),
    code: row.account_code,
    amount: Number(row.opening_amount) || 0,
  };
}

function mapJournalRow(row: SupabaseJournalRow): JournalEntry {
  return {
    id: row.id,
    year: Number(row.year),
    month: Number(row.month),
    day: Number(row.day),
    code: row.account_code,
    deposit: Number(row.deposit) || 0,
    withdraw: Number(row.withdraw) || 0,
    desc: row.desc_text ?? '',
    memo: row.memo ?? '',
    sortKey: row.sort_key || generateSortKey(Number(row.month), Number(row.day), row.account_code),
    transferGroupId: row.transfer_group_id ?? '',
  };
}

function toJournalRow(entry: JournalEntry, createdBy = ''): SupabaseJournalRow {
  return {
    id: entry.id,
    year: entry.year,
    month: entry.month,
    day: entry.day,
    account_code: entry.code,
    deposit: Number(entry.deposit) || 0,
    withdraw: Number(entry.withdraw) || 0,
    desc_text: entry.desc.trim(),
    memo: entry.memo.trim(),
    transfer_group_id: entry.transferGroupId || '',
    sort_key: entry.sortKey || generateSortKey(entry.month, entry.day, entry.code),
    created_by: createdBy,
    deleted_yn: 'N',
  };
}

function mapMonthlyPlanRows(rows: readonly SupabaseMonthlyPlanRow[]): PcMonthlySettlementPlan[] {
  const bucket = new Map<string, { year: number; month: number; sangmin: PcMonthlyPlanItem[]; eunji: PcMonthlyPlanItem[] }>();
  const sorted = [...rows].sort(
    (a, b) => a.year - b.year || a.month - b.month || a.sort_order - b.sort_order,
  );

  for (const r of sorted) {
    const key = `${r.year}-${r.month}`;
    let target = bucket.get(key);
    if (!target) {
      target = { year: r.year, month: r.month, sangmin: [], eunji: [] };
      bucket.set(key, target);
    }
    const raw = Math.abs(Number(r.amount) || 0);
    const signed = r.sign === 'IN' ? raw : -raw;
    const item: PcMonthlyPlanItem = { label: r.item_name, amount: signed };
    if (r.owner === '상민') {
      target.sangmin.push(item);
    } else {
      target.eunji.push(item);
    }
  }

  return Array.from(bucket.values());
}

/**
 * Supabase client 캐시 (동일 URL/키/모드에서 Auth 세션 인스턴스 중복 생성 방지)
 */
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
 * Supabase (PostgreSQL) 정식 DB 구현체
 * - tb_account / tb_opening / tb_journal / tb_monthly_plan 직접 연동
 * - 삭제는 deleted_yn='Y' 소프트 삭제로 안전 보존
 * - 모든 변경은 PK(id) / transfer_group_id 기준으로 정확하게 반영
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

  async loadAllSnapshot(): Promise<{
    codeMaster: readonly CodeMasterItem[];
    entries: JournalEntry[];
    pcMonthlyPlans: PcMonthlySettlementPlan[];
    openingBalances: OpeningBalanceItem[];
  }> {
    const [codeMaster, entries, pcMonthlyPlans, openingBalances] = await Promise.all([
      this.getCodeMaster(),
      this.getEntries(),
      this.getPcMonthlyPlans(),
      this.getOpeningBalances(),
    ]);
    return { codeMaster, entries, pcMonthlyPlans, openingBalances };
  }

  async getCodeMaster(): Promise<readonly CodeMasterItem[]> {
    const { data, error } = await this.client
      .from('tb_account')
      .select('code, name, group_name, memo, active_yn, sort_order')
      .order('sort_order', { ascending: true })
      .order('code', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as SupabaseAccountRow[]).map(mapAccountRow);
  }

  async getOpeningBalances(): Promise<OpeningBalanceItem[]> {
    const { data, error } = await this.client
      .from('tb_opening')
      .select('account_code, base_year, base_month, opening_amount, note')
      .order('base_year', { ascending: true })
      .order('base_month', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as SupabaseOpeningRow[]).map(mapOpeningRow);
  }

  async getEntries(): Promise<JournalEntry[]> {
    const { data, error } = await this.client
      .from('tb_journal')
      .select(
        'id, year, month, day, account_code, deposit, withdraw, desc_text, memo, transfer_group_id, sort_key, deleted_yn',
      )
      .eq('deleted_yn', 'N')
      .order('year', { ascending: true })
      .order('month', { ascending: true })
      .order('day', { ascending: true })
      .order('sort_key', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as SupabaseJournalRow[]).map(mapJournalRow);
  }

  async getPcMonthlyPlans(): Promise<PcMonthlySettlementPlan[]> {
    const { data, error } = await this.client
      .from('tb_monthly_plan')
      .select('year, month, owner, item_name, sign, amount, sort_order')
      .order('year', { ascending: true })
      .order('month', { ascending: true })
      .order('sort_order', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return mapMonthlyPlanRows((data ?? []) as SupabaseMonthlyPlanRow[]);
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

    const { error } = await this.client.from('tb_journal').insert([toJournalRow(entry, email)]);
    if (error) throw translateSupabaseError(error);
    return entry;
  }

  async addTransferPair(draft: EntryDraft): Promise<[JournalEntry, JournalEntry]> {
    const email = (await this.getSessionUserEmail()) ?? '';
    const pair = createTransferPair(draft, makeUniqueId('tr'), makeUniqueId('grp'));
    const { error } = await this.client
      .from('tb_journal')
      .insert(pair.map((p) => toJournalRow(p, email)));
    if (error) throw translateSupabaseError(error);
    return pair;
  }

  async updateEntry(entryId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    if (draft.mode === 'transfer') {
      // 단일 거래를 이체(2줄)로 바꿀 때: 기존 줄 소프트 삭제 후 새 2줄 추가
      const { error: delErr } = await this.client
        .from('tb_journal')
        .update({ deleted_yn: 'Y' })
        .eq('id', entryId);
      if (delErr) throw translateSupabaseError(delErr);
      await this.addTransferPair(draft);
      return this.getEntries();
    }

    const email = (await this.getSessionUserEmail()) ?? '';
    const { error } = await this.client
      .from('tb_journal')
      .update({
        year: draft.year,
        month: draft.month,
        day: draft.day,
        account_code: draft.code,
        deposit: draft.mode === 'deposit' ? draft.amount : 0,
        withdraw: draft.mode === 'withdraw' ? draft.amount : 0,
        desc_text: draft.desc.trim(),
        memo: draft.memo.trim(),
        sort_key: generateSortKey(draft.month, draft.day, draft.code),
        transfer_group_id: '',
        created_by: email,
      })
      .eq('id', entryId);
    if (error) throw translateSupabaseError(error);
    return this.getEntries();
  }

  async updateTransferPair(transferGroupId: string, draft: EntryDraft): Promise<JournalEntry[]> {
    const { error: delErr } = await this.client
      .from('tb_journal')
      .update({ deleted_yn: 'Y' })
      .eq('transfer_group_id', transferGroupId);
    if (delErr) throw translateSupabaseError(delErr);

    if (draft.mode !== 'transfer') {
      await this.addEntry(draft);
      return this.getEntries();
    }

    const email = (await this.getSessionUserEmail()) ?? '';
    const pair = createTransferPair(draft, makeUniqueId('tr'), transferGroupId);
    const { error: insErr } = await this.client
      .from('tb_journal')
      .insert(pair.map((p) => toJournalRow(p, email)));
    if (insErr) throw translateSupabaseError(insErr);
    return this.getEntries();
  }

  async deleteEntry(entryId: string): Promise<JournalEntry[]> {
    const { data, error: fetchErr } = await this.client
      .from('tb_journal')
      .select('id, transfer_group_id')
      .eq('id', entryId)
      .maybeSingle();
    if (fetchErr) throw translateSupabaseError(fetchErr);

    const groupId = (data as { transfer_group_id?: string } | null)?.transfer_group_id ?? '';
    if (groupId) {
      const { error } = await this.client
        .from('tb_journal')
        .update({ deleted_yn: 'Y' })
        .eq('transfer_group_id', groupId);
      if (error) throw translateSupabaseError(error);
    } else {
      const { error } = await this.client
        .from('tb_journal')
        .update({ deleted_yn: 'Y' })
        .eq('id', entryId);
      if (error) throw translateSupabaseError(error);
    }
    return this.getEntries();
  }

  async exportBackup(): Promise<LedgerBackupPayload> {
    const snapshot = await this.loadAllSnapshot();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries: snapshot.entries,
      pcMonthlyPlans: snapshot.pcMonthlyPlans,
      openingBalances: snapshot.openingBalances,
    };
  }

  async importFromSnapshot(snapshot: {
    codeMaster?: readonly CodeMasterItem[];
    entries: readonly JournalEntry[];
    pcMonthlyPlans: readonly PcMonthlySettlementPlan[];
    openingBalances?: readonly OpeningBalanceItem[];
  }): Promise<{ entriesCount: number; openingCount: number; planCount: number; skippedCount: number }> {
    const email = (await this.getSessionUserEmail()) ?? '';

    // 1) 혹시 시트에 추가된 신규 통장 코드가 있으면 먼저 등록 (FK 에러 방지)
    if (snapshot.codeMaster && snapshot.codeMaster.length > 0) {
      const accountRows = snapshot.codeMaster.map((c) => ({
        code: c.code,
        name: c.name,
        group_name: c.group,
        memo: c.memo ?? '',
        active_yn: c.active ? 'Y' : 'N',
        sort_order: c.sortOrder || 1,
      }));
      const { error } = await this.client
        .from('tb_account')
        .upsert(accountRows, { onConflict: 'code', ignoreDuplicates: true });
      if (error) throw translateSupabaseError(error);
    }

    // 2) 기초잔액 중복 키 제거 후 반영
    const openingMap = new Map<
      string,
      { account_code: string; base_year: number; base_month: number; opening_amount: number; note: string }
    >();
    for (const o of snapshot.openingBalances ?? []) {
      const key = `${o.code}-${o.year}-${o.month}`;
      openingMap.set(key, {
        account_code: o.code,
        base_year: o.year,
        base_month: o.month,
        opening_amount: Math.round(o.amount),
        note: 'Google 시트 이관/복원',
      });
    }
    const openingRows = Array.from(openingMap.values());
    if (openingRows.length > 0) {
      const { error } = await this.client
        .from('tb_opening')
        .upsert(openingRows, { onConflict: 'account_code,base_year,base_month' });
      if (error) throw translateSupabaseError(error);
    }

    // 3) 원장: 입/출금 한쪽이 양수인 유효한 행만 선별(미완성 테스트 행 자동 제외)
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
      const chunk = validEntries.slice(i, i + chunkSize).map((e) => toJournalRow(e, email));
      const { error } = await this.client
        .from('tb_journal')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw translateSupabaseError(error);
    }

    // 4) 월 정산 계획 중복 키 제거 후 반영
    const planMap = new Map<string, SupabaseMonthlyPlanRow>();
    for (const plan of snapshot.pcMonthlyPlans) {
      plan.sangmin.forEach((item, idx) => {
        if (!item.label.trim()) return;
        const row: SupabaseMonthlyPlanRow = {
          year: plan.year,
          month: plan.month,
          owner: '상민',
          item_name: item.label.trim(),
          sign: item.amount >= 0 ? 'IN' : 'OUT',
          amount: Math.abs(Math.round(item.amount)),
          sort_order: idx + 1,
        };
        planMap.set(`${row.year}-${row.month}-${row.owner}-${row.item_name}`, row);
      });
      plan.eunji.forEach((item, idx) => {
        if (!item.label.trim()) return;
        const row: SupabaseMonthlyPlanRow = {
          year: plan.year,
          month: plan.month,
          owner: '은지',
          item_name: item.label.trim(),
          sign: item.amount >= 0 ? 'IN' : 'OUT',
          amount: Math.abs(Math.round(item.amount)),
          sort_order: idx + 1,
        };
        planMap.set(`${row.year}-${row.month}-${row.owner}-${row.item_name}`, row);
      });
    }
    const planRows = Array.from(planMap.values());
    if (planRows.length > 0) {
      const { error } = await this.client
        .from('tb_monthly_plan')
        .upsert(planRows, { onConflict: 'year,month,owner,item_name' });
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
        ...toJournalRow({ ...e, id: e.id || makeUniqueId('csv') }, email),
      }));
      const { error } = await this.client
        .from('tb_journal')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw translateSupabaseError(error);
    }
    return this.getEntries();
  }

  async resetToSeed(): Promise<void> {
    throw new Error('실제 Supabase DB에서는 더미 데이터 초기화를 허용하지 않습니다.');
  }

  // --------------------------------------------------------------------------
  // 공통코드 관리 (tb_code_group / tb_code_detail) — PC 전용
  // --------------------------------------------------------------------------
  async getCodeGroups(): Promise<CodeGroupItem[]> {
    const { data, error } = await this.client
      .from('tb_code_group')
      .select(
        'group_code, group_name, description, attr1_label, attr2_label, attr3_label, attr4_label, ref_group_code, system_yn, active_yn, sort_order',
      )
      .order('sort_order', { ascending: true })
      .order('group_code', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      groupCode: String(r.group_code ?? ''),
      groupName: String(r.group_name ?? ''),
      description: String(r.description ?? ''),
      attr1Label: String(r.attr1_label ?? ''),
      attr2Label: String(r.attr2_label ?? ''),
      attr3Label: String(r.attr3_label ?? ''),
      attr4Label: String(r.attr4_label ?? ''),
      refGroupCode: String(r.ref_group_code ?? ''),
      systemYn: String(r.system_yn ?? 'N').toUpperCase() === 'Y',
      active: String(r.active_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_order) || 1,
    }));
  }

  async saveCodeGroup(item: CodeGroupItem): Promise<void> {
    const code = item.groupCode.trim().toUpperCase();
    if (!code || !item.groupName.trim()) {
      throw new Error('그룹 코드와 그룹명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_code_group').upsert(
      [
        {
          group_code: code,
          group_name: item.groupName.trim(),
          description: item.description.trim(),
          attr1_label: item.attr1Label.trim(),
          attr2_label: item.attr2Label.trim(),
          attr3_label: item.attr3Label.trim(),
          attr4_label: item.attr4Label.trim(),
          ref_group_code: item.refGroupCode.trim() || null,
          system_yn: item.systemYn ? 'Y' : 'N',
          active_yn: item.active ? 'Y' : 'N',
          sort_order: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'group_code' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteCodeGroup(groupCode: string): Promise<void> {
    const { error } = await this.client
      .from('tb_code_group')
      .delete()
      .eq('group_code', groupCode);
    if (error) throw translateSupabaseError(error);
  }

  async getCodeDetails(groupCode?: string): Promise<CodeDetailItem[]> {
    let query = this.client
      .from('tb_code_detail')
      .select(
        'group_code, code, code_name, attr1, attr2, attr3, attr4, ref_group_code, ref_code, memo, active_yn, sort_order',
      );
    if (groupCode) {
      query = query.eq('group_code', groupCode);
    }
    const { data, error } = await query
      .order('group_code', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('code', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      groupCode: String(r.group_code ?? ''),
      code: String(r.code ?? ''),
      codeName: String(r.code_name ?? ''),
      attr1: String(r.attr1 ?? ''),
      attr2: String(r.attr2 ?? ''),
      attr3: String(r.attr3 ?? ''),
      attr4: String(r.attr4 ?? ''),
      refGroupCode: String(r.ref_group_code ?? ''),
      refCode: String(r.ref_code ?? ''),
      memo: String(r.memo ?? ''),
      active: String(r.active_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_order) || 1,
    }));
  }

  async saveCodeDetail(item: CodeDetailItem): Promise<void> {
    if (!item.groupCode.trim() || !item.code.trim() || !item.codeName.trim()) {
      throw new Error('그룹 코드, 상세 코드, 코드명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_code_detail').upsert(
      [
        {
          group_code: item.groupCode.trim(),
          code: item.code.trim().toUpperCase(),
          code_name: item.codeName.trim(),
          attr1: item.attr1.trim(),
          attr2: item.attr2.trim(),
          attr3: item.attr3.trim(),
          attr4: item.attr4.trim(),
          ref_group_code: item.refGroupCode.trim(),
          ref_code: item.refCode.trim(),
          memo: item.memo.trim(),
          active_yn: item.active ? 'Y' : 'N',
          sort_order: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'group_code,code' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteCodeDetail(groupCode: string, code: string): Promise<void> {
    const { error } = await this.client
      .from('tb_code_detail')
      .delete()
      .eq('group_code', groupCode)
      .eq('code', code);
    if (error) throw translateSupabaseError(error);
  }

  // --------------------------------------------------------------------------
  // 기준정보 관리 (tb_account / tb_opening / tb_plan_item_master / tb_fixed_expense_item)
  // --------------------------------------------------------------------------
  async saveAccountMaster(item: CodeMasterItem): Promise<void> {
    const code = item.code.trim().toUpperCase();
    if (!code || !item.name.trim()) {
      throw new Error('통장 코드와 통장명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_account').upsert(
      [
        {
          code,
          name: item.name.trim(),
          group_name: item.group,
          memo: item.memo.trim(),
          active_yn: item.active ? 'Y' : 'N',
          sort_order: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'code' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async saveOpeningBalance(item: OpeningBalanceItem & { note?: string }): Promise<void> {
    if (!item.code.trim()) {
      throw new Error('통장 코드를 선택해 주세요.');
    }
    const { error } = await this.client.from('tb_opening').upsert(
      [
        {
          account_code: item.code.trim(),
          base_year: Number(item.year),
          base_month: Number(item.month),
          opening_amount: Math.round(Number(item.amount) || 0),
          note: (item.note ?? '').trim(),
        },
      ],
      { onConflict: 'account_code,base_year,base_month' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deleteOpeningBalance(code: string, year: number, month: number): Promise<void> {
    const { error } = await this.client
      .from('tb_opening')
      .delete()
      .eq('account_code', code)
      .eq('base_year', year)
      .eq('base_month', month);
    if (error) throw translateSupabaseError(error);
  }

  async getPlanItemMasters(): Promise<PlanItemMaster[]> {
    const { data, error } = await this.client
      .from('tb_plan_item_master')
      .select(
        'item_code, owner_code, owner_name, item_name, sign_code, mobile_group_code, mobile_visible_yn, calc_type_code, start_ym, end_ym, memo, active_yn, sort_order',
      )
      .order('owner_name', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('item_code', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      itemCode: String(r.item_code ?? ''),
      ownerCode: String(r.owner_code ?? 'SANGMIN'),
      ownerName: r.owner_name === '은지' ? '은지' : '상민',
      itemName: String(r.item_name ?? ''),
      signCode: r.sign_code === 'IN' ? 'IN' : 'OUT',
      mobileGroupCode: String(r.mobile_group_code ?? 'CARD'),
      mobileVisible: String(r.mobile_visible_yn ?? 'Y').toUpperCase() !== 'N',
      calcTypeCode: String(r.calc_type_code ?? 'NONE'),
      startYm: String(r.start_ym ?? '2025-01'),
      endYm: String(r.end_ym ?? ''),
      memo: String(r.memo ?? ''),
      active: String(r.active_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_order) || 1,
    }));
  }

  async savePlanItemMaster(item: PlanItemMaster): Promise<void> {
    const itemCode = item.itemCode.trim().toUpperCase();
    if (!itemCode || !item.itemName.trim()) {
      throw new Error('항목 코드와 항목명을 모두 입력해 주세요.');
    }
    const { error } = await this.client.from('tb_plan_item_master').upsert(
      [
        {
          item_code: itemCode,
          owner_code: item.ownerCode || (item.ownerName === '은지' ? 'EUNJI' : 'SANGMIN'),
          owner_name: item.ownerName,
          item_name: item.itemName.trim(),
          sign_code: item.signCode,
          mobile_group_code: item.mobileGroupCode || 'CARD',
          mobile_visible_yn: item.mobileVisible ? 'Y' : 'N',
          calc_type_code: item.calcTypeCode || 'NONE',
          start_ym: item.startYm.trim() || '2025-01',
          end_ym: item.endYm.trim(),
          memo: item.memo.trim(),
          active_yn: item.active ? 'Y' : 'N',
          sort_order: Number(item.sortOrder) || 1,
        },
      ],
      { onConflict: 'item_code' },
    );
    if (error) throw translateSupabaseError(error);
  }

  async deletePlanItemMaster(itemCode: string): Promise<void> {
    const { error } = await this.client
      .from('tb_plan_item_master')
      .delete()
      .eq('item_code', itemCode);
    if (error) throw translateSupabaseError(error);
  }

  async getFixedExpenseItems(): Promise<FixedExpenseItem[]> {
    const { data, error } = await this.client
      .from('tb_fixed_expense_item')
      .select(
        'id, plan_item_code, sub_item_name, category_code, default_amount, memo, active_yn, sort_order',
      )
      .order('plan_item_code', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw translateSupabaseError(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      planItemCode: String(r.plan_item_code ?? ''),
      subItemName: String(r.sub_item_name ?? ''),
      categoryCode: String(r.category_code ?? 'ETC'),
      defaultAmount: Number(r.default_amount) || 0,
      memo: String(r.memo ?? ''),
      active: String(r.active_yn ?? 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r.sort_order) || 1,
    }));
  }

  async saveFixedExpenseItem(item: FixedExpenseItem): Promise<void> {
    if (!item.planItemCode.trim() || !item.subItemName.trim()) {
      throw new Error('연결 월정산 항목과 세부 항목명을 모두 입력해 주세요.');
    }
    const row = {
      plan_item_code: item.planItemCode.trim(),
      sub_item_name: item.subItemName.trim(),
      category_code: item.categoryCode || 'ETC',
      default_amount: Math.max(0, Math.round(Number(item.defaultAmount) || 0)),
      memo: item.memo.trim(),
      active_yn: item.active ? 'Y' : 'N',
      sort_order: Number(item.sortOrder) || 1,
    };
    if (item.id) {
      const { error } = await this.client
        .from('tb_fixed_expense_item')
        .update(row)
        .eq('id', item.id);
      if (error) throw translateSupabaseError(error);
    } else {
      const { error } = await this.client.from('tb_fixed_expense_item').insert([row]);
      if (error) throw translateSupabaseError(error);
    }
  }

  async deleteFixedExpenseItem(id: number): Promise<void> {
    const { error } = await this.client.from('tb_fixed_expense_item').delete().eq('id', id);
    if (error) throw translateSupabaseError(error);
  }
}
