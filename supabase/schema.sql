-- ============================================================================
-- 부부가계부 — Supabase (PostgreSQL) DB 스키마 DDL v1.0
-- ----------------------------------------------------------------------------
-- 실행 방법:
--   Supabase 웹 콘솔 → 왼쪽 [SQL Editor] → [New query] → 이 내용 전체 붙여넣기 → [Run]
-- 주의:
--   1) 여러 번 다시 실행해도 안전하도록 IF NOT EXISTS / CREATE OR REPLACE 로 작성했습니다.
--   2) 실제 금액·이메일·비밀번호는 이 파일에 절대 적지 않습니다.
--   3) 맨 아래 "사용자 허용 목록 등록 예시"만 실제 부부 이메일로 따로 실행하세요.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. 공통 트리거 함수: updated_at 자동 갱신 (Oracle의 BEFORE UPDATE 트리거와 동일)
-- ----------------------------------------------------------------------------
create or replace function public.fn_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. 허용 사용자 화이트리스트 (상민·은지 2명만 접근 가능하게 제한)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_allowed_users (
  email text primary key check (position('@' in email) > 1),
  display_name text not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now()
);

comment on table public.tb_allowed_users is '앱/DB 접근을 허용할 부부 이메일 화이트리스트';

-- 로그인한 사용자가 화이트리스트에 있는지 확인하는 보안 함수
create or replace function public.fn_is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tb_allowed_users u
    where lower(u.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.fn_is_allowed_user() from public;
grant execute on function public.fn_is_allowed_user() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. 통장 코드마스터 (기존 Google 시트 [코드마스터] 탭 대체)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_account (
  code text primary key check (char_length(trim(code)) >= 1),
  name text not null unique,
  group_name text not null default '공동 통장',
  memo text not null default '',
  active_yn char(1) not null default 'Y' check (active_yn in ('Y', 'N')),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.tb_account is '통장 구분 코드마스터 (PC에서 관리, 모바일 읽기 전용)';

drop trigger if exists trg_tb_account_touch on public.tb_account;
create trigger trg_tb_account_touch
  before update on public.tb_account
  for each row execute function public.fn_touch_updated_at();

-- 기본 통장 코드 6종 초기값 (실제 잔액 정보 없음)
insert into public.tb_account (code, name, group_name, memo, active_yn, sort_order)
values
  ('A', '저금통장', '공동 통장', '토스(TOGETHER)', 'Y', 1),
  ('B', '여행통장', '공동 통장', '토스(행복하자)', 'Y', 2),
  ('C', '생활비현금', '공동 통장', '카카오(생활비)', 'Y', 3),
  ('D', '비상금', '공동 통장', '토스(TOGETHER 보관)', 'Y', 4),
  ('E', '적금', '저축 · 투자', '적금 계좌', 'Y', 5),
  ('F', '투자', '저축 · 투자', '투자 계좌', 'Y', 6)
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- 3. 기초잔액 마스터 (기존 2025 시트 수기 입력 이월잔액 대체)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_opening (
  account_code text not null references public.tb_account(code) on update cascade,
  base_year integer not null check (base_year between 2000 and 2100),
  base_month integer not null check (base_month between 1 and 12),
  opening_amount bigint not null default 0,
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (account_code, base_year, base_month)
);

comment on table public.tb_opening is '통장별 기초 이월 잔액 기준표 (원장 기록 시작 시점 직전 잔액)';

drop trigger if exists trg_tb_opening_touch on public.tb_opening;
create trigger trg_tb_opening_touch
  before update on public.tb_opening
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 4. 통합 거래 원장 (기존 2025~2027사용일지 전 연도 통합 단일 테이블)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_journal (
  id text primary key,
  year integer not null check (year between 2000 and 2100),
  month integer not null check (month between 1 and 12),
  day integer not null check (day between 1 and 31),
  account_code text not null references public.tb_account(code) on update cascade,
  deposit bigint not null default 0 check (deposit >= 0),
  withdraw bigint not null default 0 check (withdraw >= 0),
  desc_text text not null default '',
  memo text not null default '',
  transfer_group_id text not null default '',
  sort_key text not null default '',
  created_by text not null default '',
  updated_at timestamptz not null default now(),
  deleted_yn char(1) not null default 'N' check (deleted_yn in ('Y', 'N')),
  constraint chk_tb_journal_one_sided check (
    (deposit > 0 and withdraw = 0) or (withdraw > 0 and deposit = 0)
  )
);

comment on table public.tb_journal is '부부 공동 가계부 통합 거래 원장 (현금주의 기준, 소프트 삭제 적용)';

create index if not exists idx_tb_journal_ym
  on public.tb_journal (year, month, day, account_code)
  where deleted_yn = 'N';

create index if not exists idx_tb_journal_account
  on public.tb_journal (account_code, year, month)
  where deleted_yn = 'N';

create index if not exists idx_tb_journal_transfer_group
  on public.tb_journal (transfer_group_id)
  where transfer_group_id <> '' and deleted_yn = 'N';

drop trigger if exists trg_tb_journal_touch on public.tb_journal;
create trigger trg_tb_journal_touch
  before update on public.tb_journal
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 5. 월 정산 계획 (기존 YYYY 시트 B3~N16 영역 대체)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_monthly_plan (
  id bigint generated by default as identity primary key,
  year integer not null check (year between 2000 and 2100),
  month integer not null check (month between 1 and 12),
  owner text not null check (owner in ('상민', '은지')),
  item_name text not null,
  sign text not null check (sign in ('IN', 'OUT')),
  amount bigint not null default 0 check (amount >= 0),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (year, month, owner, item_name)
);

comment on table public.tb_monthly_plan is '공동통장 입금 전 개인별 월 정산 계획표 (연도별 동적 항목 지원)';

create index if not exists idx_tb_monthly_plan_ym
  on public.tb_monthly_plan (year, month, owner, sort_order);

drop trigger if exists trg_tb_monthly_plan_touch on public.tb_monthly_plan;
create trigger trg_tb_monthly_plan_touch
  before update on public.tb_monthly_plan
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 6. 설정 / 목표값 테이블 (추후 계산기 3종 확장용)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_setting (
  key text primary key,
  value text not null,
  description text not null default '',
  updated_at timestamptz not null default now()
);

comment on table public.tb_setting is '생활비현금 목표·저금통장 목표 등 가계부 기준 설정';

drop trigger if exists trg_tb_setting_touch on public.tb_setting;
create trigger trg_tb_setting_touch
  before update on public.tb_setting
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Row Level Security (RLS) — 로그인 + 화이트리스트 부부 2명만 접근 허용
-- ----------------------------------------------------------------------------
alter table public.tb_allowed_users enable row level security;
alter table public.tb_account enable row level security;
alter table public.tb_opening enable row level security;
alter table public.tb_journal enable row level security;
alter table public.tb_monthly_plan enable row level security;
alter table public.tb_setting enable row level security;

-- tb_allowed_users: 본인 이메일 1건만 조회 가능 (수정/추가/삭제는 SQL Editor에서만)
drop policy if exists pol_allowed_users_self_read on public.tb_allowed_users;
create policy pol_allowed_users_self_read
  on public.tb_allowed_users
  for select
  to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- tb_account
drop policy if exists pol_tb_account_all on public.tb_account;
create policy pol_tb_account_all
  on public.tb_account
  for all
  to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

-- tb_opening
drop policy if exists pol_tb_opening_all on public.tb_opening;
create policy pol_tb_opening_all
  on public.tb_opening
  for all
  to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

-- tb_journal
drop policy if exists pol_tb_journal_all on public.tb_journal;
create policy pol_tb_journal_all
  on public.tb_journal
  for all
  to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

-- tb_monthly_plan
drop policy if exists pol_tb_monthly_plan_all on public.tb_monthly_plan;
create policy pol_tb_monthly_plan_all
  on public.tb_monthly_plan
  for all
  to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

-- tb_setting
drop policy if exists pol_tb_setting_all on public.tb_setting;
create policy pol_tb_setting_all
  on public.tb_setting
  for all
  to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

-- ----------------------------------------------------------------------------
-- 8. 실시간 조회용 VIEW (SQL Editor에서 바로 잔액/집계 검산 가능)
--    security_invoker = true 설정으로 RLS 보안 정책이 그대로 적용됩니다.
-- ----------------------------------------------------------------------------

-- 8-1. 통장별 현재 누적 잔액 (기초잔액 + 전체 입금 - 전체 출금)
create or replace view public.vw_account_balance
with (security_invoker = true) as
with op as (
  select account_code, sum(opening_amount)::bigint as opening_sum
  from public.tb_opening
  group by account_code
),
jn as (
  select
    account_code,
    sum(deposit)::bigint as deposit_sum,
    sum(withdraw)::bigint as withdraw_sum,
    count(*)::bigint as tx_count
  from public.tb_journal
  where deleted_yn = 'N'
  group by account_code
)
select
  a.code,
  a.name,
  a.group_name,
  a.active_yn,
  a.sort_order,
  coalesce(op.opening_sum, 0) as opening_sum,
  coalesce(jn.deposit_sum, 0) as deposit_sum,
  coalesce(jn.withdraw_sum, 0) as withdraw_sum,
  (coalesce(op.opening_sum, 0) + coalesce(jn.deposit_sum, 0) - coalesce(jn.withdraw_sum, 0)) as current_balance,
  coalesce(jn.tx_count, 0) as tx_count
from public.tb_account a
left join op on op.account_code = a.code
left join jn on jn.account_code = a.code
order by a.sort_order, a.code;

-- 8-2. 연·월·통장별 입금/출금/순증감 집계표 (기존 YYYY!B19:Q32 대체)
create or replace view public.vw_monthly_summary
with (security_invoker = true) as
select
  j.year,
  j.month,
  j.account_code,
  a.name as account_name,
  sum(j.deposit)::bigint as in_sum,
  sum(j.withdraw)::bigint as out_sum,
  (sum(j.deposit) - sum(j.withdraw))::bigint as net_change,
  count(*)::bigint as tx_count
from public.tb_journal j
join public.tb_account a on a.code = j.account_code
where j.deleted_yn = 'N'
group by j.year, j.month, j.account_code, a.name, a.sort_order
order by j.year desc, j.month desc, a.sort_order, j.account_code;

-- 8-3. 연·월·소유자별 월 정산 남은돈 집계 (기존 YYYY!B3:N16 대체)
create or replace view public.vw_monthly_plan_summary
with (security_invoker = true) as
select
  year,
  month,
  owner,
  sum(case when sign = 'IN' then amount else 0 end)::bigint as total_in,
  sum(case when sign = 'OUT' then amount else 0 end)::bigint as total_out,
  sum(case when sign = 'IN' then amount else -amount end)::bigint as remaining_amount
from public.tb_monthly_plan
group by year, month, owner
order by year desc, month desc, owner;

-- ----------------------------------------------------------------------------
-- 9. authenticated 역할 기본 권한 부여 (실제 접근 제어는 RLS + tb_allowed_users)
-- ----------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select on public.tb_allowed_users to authenticated;
grant select, insert, update, delete on public.tb_account to authenticated;
grant select, insert, update, delete on public.tb_opening to authenticated;
grant select, insert, update, delete on public.tb_journal to authenticated;
grant select, insert, update, delete on public.tb_monthly_plan to authenticated;
grant select, insert, update, delete on public.tb_setting to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.vw_account_balance to authenticated;
grant select on public.vw_monthly_summary to authenticated;
grant select on public.vw_monthly_plan_summary to authenticated;
notify pgrst, 'reload schema';

-- ============================================================================
-- [실행 후 별도 1회 작업] 부부 이메일 2건을 SQL Editor에서 직접 등록하세요.
--   insert into public.tb_allowed_users (email, display_name, role)
--   values
--     ('남편이메일@example.com', '상민', 'owner'),
--     ('아내이메일@example.com', '은지', 'member');
-- ============================================================================
