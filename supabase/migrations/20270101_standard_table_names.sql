-- ============================================================================
-- 부부가계부 — ERP 표준 테이블/컬럼명 무손실 전환 SQL (v3.0)
-- 쿼리 이름: 20270101_테이블명_표준화
-- ----------------------------------------------------------------------------
-- 특징:
--   1) 이전 [20270101_코드_기준정보_확장] 실행 여부와 관계없이 자동으로 감지해
--      기존 데이터를 1건도 잃지 않고 _MST / _DTL / _INFO 표준 구조로 맞춥니다.
--   2) PostgreSQL은 따옴표 없이 생성 시 대소문자 구분 없이 조회할 수 있으므로
--      SQL Editor에서 TB_ACCT_MST, TB_JRNL_INFO처럼 대문자로 편하게 사용하세요.
--   3) 실제 개인 금액·상호명·이메일은 포함하지 않습니다.
--   4) 여러 번 실행해도 안전합니다.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. 공통 트리거 함수: MOD_DT 자동 갱신
-- ----------------------------------------------------------------------------
create or replace function public.FN_TOUCH_MOD_DT()
returns trigger
language plpgsql
as $$
begin
  new.MOD_DT := now();
  return new;
end;
$$;

-- 이전 컬럼명(updated_at)을 참조하는 구 트리거가 rename 도중 UPDATE를 막지 않도록 임시 안전 처리
create or replace function public.fn_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. 기존 테이블 & 컬럼 무손실 이름 변경 (존재하는 경우에만 수행)
-- ----------------------------------------------------------------------------
do $$
begin
  -- 1-1. tb_allowed_users -> TB_USER_AUTH_INFO
  if to_regclass('public.tb_allowed_users') is not null and to_regclass('public.tb_user_auth_info') is null then
    alter table public.tb_allowed_users rename to TB_USER_AUTH_INFO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_user_auth_info' and column_name='email') then
    alter table public.TB_USER_AUTH_INFO rename column email to USER_EMAIL;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_user_auth_info' and column_name='display_name') then
    alter table public.TB_USER_AUTH_INFO rename column display_name to DISP_NM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_user_auth_info' and column_name='role') then
    alter table public.TB_USER_AUTH_INFO rename column role to ROLE_CD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_user_auth_info' and column_name='created_at') then
    alter table public.TB_USER_AUTH_INFO rename column created_at to REG_DT;
  end if;

  -- 1-2. tb_account -> TB_ACCT_MST
  if to_regclass('public.tb_account') is not null and to_regclass('public.tb_acct_mst') is null then
    alter table public.tb_account rename to TB_ACCT_MST;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='code') then
    alter table public.TB_ACCT_MST rename column code to ACCT_CD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='name') then
    alter table public.TB_ACCT_MST rename column name to ACCT_NM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='group_name') then
    alter table public.TB_ACCT_MST rename column group_name to ACCT_GRP_NM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='memo') then
    alter table public.TB_ACCT_MST rename column memo to MEMO_TXT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='active_yn') then
    alter table public.TB_ACCT_MST rename column active_yn to USE_YN;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='sort_order') then
    alter table public.TB_ACCT_MST rename column sort_order to SORT_NO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_mst' and column_name='updated_at') then
    alter table public.TB_ACCT_MST rename column updated_at to MOD_DT;
  end if;

  -- 1-3. tb_opening -> TB_ACCT_OPEN_INFO
  if to_regclass('public.tb_opening') is not null and to_regclass('public.tb_acct_open_info') is null then
    alter table public.tb_opening rename to TB_ACCT_OPEN_INFO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='account_code') then
    alter table public.TB_ACCT_OPEN_INFO rename column account_code to ACCT_CD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='base_year') then
    alter table public.TB_ACCT_OPEN_INFO rename column base_year to BASE_YR;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='base_month') then
    alter table public.TB_ACCT_OPEN_INFO rename column base_month to BASE_MM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='opening_amount') then
    alter table public.TB_ACCT_OPEN_INFO rename column opening_amount to OPEN_AMT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='note') then
    alter table public.TB_ACCT_OPEN_INFO rename column note to NOTE_TXT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_acct_open_info' and column_name='updated_at') then
    alter table public.TB_ACCT_OPEN_INFO rename column updated_at to MOD_DT;
  end if;

  -- 1-4. tb_journal -> TB_JRNL_INFO
  if to_regclass('public.tb_journal') is not null and to_regclass('public.tb_jrnl_info') is null then
    alter table public.tb_journal rename to TB_JRNL_INFO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='id') then
    alter table public.TB_JRNL_INFO rename column id to JRNL_ID;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='year') then
    alter table public.TB_JRNL_INFO rename column year to JRNL_YR;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='month') then
    alter table public.TB_JRNL_INFO rename column month to JRNL_MM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='day') then
    alter table public.TB_JRNL_INFO rename column day to JRNL_DD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='account_code') then
    alter table public.TB_JRNL_INFO rename column account_code to ACCT_CD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='deposit') then
    alter table public.TB_JRNL_INFO rename column deposit to DEP_AMT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='withdraw') then
    alter table public.TB_JRNL_INFO rename column withdraw to WDR_AMT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='desc_text') then
    alter table public.TB_JRNL_INFO rename column desc_text to DESC_TXT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='memo') then
    alter table public.TB_JRNL_INFO rename column memo to MEMO_TXT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='transfer_group_id') then
    alter table public.TB_JRNL_INFO rename column transfer_group_id to TR_GRP_ID;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='created_by') then
    alter table public.TB_JRNL_INFO rename column created_by to REG_USER;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='updated_at') then
    alter table public.TB_JRNL_INFO rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_jrnl_info' and column_name='deleted_yn') then
    alter table public.TB_JRNL_INFO rename column deleted_yn to DEL_YN;
  end if;

  -- 1-5. tb_monthly_plan -> TB_PLAN_MON_INFO
  if to_regclass('public.tb_monthly_plan') is not null and to_regclass('public.tb_plan_mon_info') is null then
    alter table public.tb_monthly_plan rename to TB_PLAN_MON_INFO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='id') then
    alter table public.TB_PLAN_MON_INFO rename column id to PLAN_ID;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='year') then
    alter table public.TB_PLAN_MON_INFO rename column year to PLAN_YR;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='month') then
    alter table public.TB_PLAN_MON_INFO rename column month to PLAN_MM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='owner') then
    alter table public.TB_PLAN_MON_INFO rename column owner to OWNER_NM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='item_name') then
    alter table public.TB_PLAN_MON_INFO rename column item_name to ITEM_NM;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='sign') then
    alter table public.TB_PLAN_MON_INFO rename column sign to SIGN_CD;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='amount') then
    alter table public.TB_PLAN_MON_INFO rename column amount to PLAN_AMT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='sort_order') then
    alter table public.TB_PLAN_MON_INFO rename column sort_order to SORT_NO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='updated_at') then
    alter table public.TB_PLAN_MON_INFO rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_mon_info' and column_name='item_code') then
    alter table public.TB_PLAN_MON_INFO rename column item_code to ITEM_CD;
  end if;

  -- 1-6. tb_setting -> TB_SYS_SET_INFO
  if to_regclass('public.tb_setting') is not null and to_regclass('public.tb_sys_set_info') is null then
    alter table public.tb_setting rename to TB_SYS_SET_INFO;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_sys_set_info' and column_name='key') then
    alter table public.TB_SYS_SET_INFO rename column key to SET_KEY;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_sys_set_info' and column_name='value') then
    alter table public.TB_SYS_SET_INFO rename column value to SET_VAL;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_sys_set_info' and column_name='description') then
    alter table public.TB_SYS_SET_INFO rename column description to DESC_TXT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_sys_set_info' and column_name='updated_at') then
    alter table public.TB_SYS_SET_INFO rename column updated_at to MOD_DT;
  end if;

  -- 1-7. 만약 이전 확장 SQL(tb_code_group 등)을 이미 실행했을 경우에도 표준명으로 변환
  if to_regclass('public.tb_code_group') is not null and to_regclass('public.tb_comm_code_mst') is null then
    alter table public.tb_code_group rename to TB_COMM_CODE_MST;
  end if;
  if to_regclass('public.tb_code_detail') is not null and to_regclass('public.tb_comm_code_dtl') is null then
    alter table public.tb_code_detail rename to TB_COMM_CODE_DTL;
  end if;
  if to_regclass('public.tb_plan_item_master') is not null and to_regclass('public.tb_plan_item_mst') is null then
    alter table public.tb_plan_item_master rename to TB_PLAN_ITEM_MST;
  end if;
  if to_regclass('public.tb_fixed_expense_item') is not null and to_regclass('public.tb_fixed_exp_mst') is null then
    alter table public.tb_fixed_expense_item rename to TB_FIXED_EXP_MST;
  end if;
  if to_regclass('public.tb_plan_calc_detail') is not null and to_regclass('public.tb_plan_calc_dtl') is null then
    alter table public.tb_plan_calc_detail rename to TB_PLAN_CALC_DTL;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. TB_ACCT_MST에 공통코드 참조 컬럼(ACCT_GRP_CD) 보강
-- ----------------------------------------------------------------------------
alter table public.TB_ACCT_MST
  add column if not exists ACCT_GRP_CD text not null default 'SHARED';

update public.TB_ACCT_MST
set ACCT_GRP_CD = case
  when ACCT_GRP_NM like '%저축%' or ACCT_GRP_NM like '%투자%' then 'SAVING'
  else 'SHARED'
end;

-- ----------------------------------------------------------------------------
-- 3. 신규 표준 테이블 생성 (아직 없는 경우에만 생성)
-- ----------------------------------------------------------------------------
create table if not exists public.TB_COMM_CODE_MST (
  GRP_CD text primary key check (char_length(trim(GRP_CD)) >= 1),
  GRP_NM text not null,
  DESC_TXT text not null default '',
  ATTR1_LBL text not null default '',
  ATTR2_LBL text not null default '',
  ATTR3_LBL text not null default '',
  ATTR4_LBL text not null default '',
  REF_GRP_CD text references public.TB_COMM_CODE_MST(GRP_CD) on update cascade on delete set null,
  SYS_YN char(1) not null default 'N' check (SYS_YN in ('Y', 'N')),
  USE_YN char(1) not null default 'Y' check (USE_YN in ('Y', 'N')),
  SORT_NO integer not null default 1,
  MOD_DT timestamptz not null default now()
);

create table if not exists public.TB_COMM_CODE_DTL (
  GRP_CD text not null references public.TB_COMM_CODE_MST(GRP_CD) on update cascade on delete cascade,
  CD text not null check (char_length(trim(CD)) >= 1),
  CD_NM text not null,
  ATTR1 text not null default '',
  ATTR2 text not null default '',
  ATTR3 text not null default '',
  ATTR4 text not null default '',
  REF_GRP_CD text not null default '',
  REF_CD text not null default '',
  MEMO_TXT text not null default '',
  USE_YN char(1) not null default 'Y' check (USE_YN in ('Y', 'N')),
  SORT_NO integer not null default 1,
  MOD_DT timestamptz not null default now(),
  primary key (GRP_CD, CD)
);

create table if not exists public.TB_PLAN_ITEM_MST (
  ITEM_CD text primary key check (char_length(trim(ITEM_CD)) >= 1),
  OWNER_CD text not null default 'SANGMIN',
  OWNER_NM text not null check (OWNER_NM in ('상민', '은지')),
  ITEM_NM text not null,
  SIGN_CD text not null default 'OUT' check (SIGN_CD in ('IN', 'OUT')),
  MOB_GRP_CD text not null default 'CARD',
  MOB_DISP_YN char(1) not null default 'Y' check (MOB_DISP_YN in ('Y', 'N')),
  CALC_TYPE_CD text not null default 'NONE',
  START_YM text not null default '2025-01',
  END_YM text not null default '',
  MEMO_TXT text not null default '',
  USE_YN char(1) not null default 'Y' check (USE_YN in ('Y', 'N')),
  SORT_NO integer not null default 1,
  MOD_DT timestamptz not null default now(),
  unique (OWNER_NM, ITEM_NM)
);

create table if not exists public.TB_FIXED_EXP_MST (
  FIXED_ID bigint generated by default as identity primary key,
  ITEM_CD text not null references public.TB_PLAN_ITEM_MST(ITEM_CD) on update cascade on delete cascade,
  SUB_ITEM_NM text not null,
  CAT_CD text not null default 'ETC',
  DEF_AMT bigint not null default 0 check (DEF_AMT >= 0),
  MEMO_TXT text not null default '',
  USE_YN char(1) not null default 'Y' check (USE_YN in ('Y', 'N')),
  SORT_NO integer not null default 1,
  MOD_DT timestamptz not null default now()
);

create table if not exists public.TB_PLAN_CALC_DTL (
  CALC_DTL_ID bigint generated by default as identity primary key,
  PLAN_YR integer not null check (PLAN_YR between 2000 and 2100),
  PLAN_MM integer not null check (PLAN_MM between 1 and 12),
  ITEM_CD text not null references public.TB_PLAN_ITEM_MST(ITEM_CD) on update cascade on delete cascade,
  SUB_ITEM_NM text not null,
  CAT_CD text not null default 'ETC',
  DTL_AMT bigint not null default 0 check (DTL_AMT >= 0),
  SORT_NO integer not null default 1,
  MEMO_TXT text not null default '',
  MOD_DT timestamptz not null default now()
);

-- 이미 이전 확장 SQL로 만들어진 경우 컬럼명 보정
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_comm_code_mst' and column_name='group_code') then
    alter table public.TB_COMM_CODE_MST rename column group_code to GRP_CD;
    alter table public.TB_COMM_CODE_MST rename column group_name to GRP_NM;
    alter table public.TB_COMM_CODE_MST rename column description to DESC_TXT;
    alter table public.TB_COMM_CODE_MST rename column attr1_label to ATTR1_LBL;
    alter table public.TB_COMM_CODE_MST rename column attr2_label to ATTR2_LBL;
    alter table public.TB_COMM_CODE_MST rename column attr3_label to ATTR3_LBL;
    alter table public.TB_COMM_CODE_MST rename column attr4_label to ATTR4_LBL;
    alter table public.TB_COMM_CODE_MST rename column ref_group_code to REF_GRP_CD;
    alter table public.TB_COMM_CODE_MST rename column system_yn to SYS_YN;
    alter table public.TB_COMM_CODE_MST rename column active_yn to USE_YN;
    alter table public.TB_COMM_CODE_MST rename column sort_order to SORT_NO;
    alter table public.TB_COMM_CODE_MST rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_comm_code_dtl' and column_name='group_code') then
    alter table public.TB_COMM_CODE_DTL rename column group_code to GRP_CD;
    alter table public.TB_COMM_CODE_DTL rename column code to CD;
    alter table public.TB_COMM_CODE_DTL rename column code_name to CD_NM;
    alter table public.TB_COMM_CODE_DTL rename column ref_group_code to REF_GRP_CD;
    alter table public.TB_COMM_CODE_DTL rename column ref_code to REF_CD;
    alter table public.TB_COMM_CODE_DTL rename column memo to MEMO_TXT;
    alter table public.TB_COMM_CODE_DTL rename column active_yn to USE_YN;
    alter table public.TB_COMM_CODE_DTL rename column sort_order to SORT_NO;
    alter table public.TB_COMM_CODE_DTL rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_item_mst' and column_name='item_code') then
    alter table public.TB_PLAN_ITEM_MST rename column item_code to ITEM_CD;
    alter table public.TB_PLAN_ITEM_MST rename column owner_code to OWNER_CD;
    alter table public.TB_PLAN_ITEM_MST rename column owner_name to OWNER_NM;
    alter table public.TB_PLAN_ITEM_MST rename column item_name to ITEM_NM;
    alter table public.TB_PLAN_ITEM_MST rename column sign_code to SIGN_CD;
    alter table public.TB_PLAN_ITEM_MST rename column mobile_group_code to MOB_GRP_CD;
    alter table public.TB_PLAN_ITEM_MST rename column mobile_visible_yn to MOB_DISP_YN;
    alter table public.TB_PLAN_ITEM_MST rename column calc_type_code to CALC_TYPE_CD;
    alter table public.TB_PLAN_ITEM_MST rename column memo to MEMO_TXT;
    alter table public.TB_PLAN_ITEM_MST rename column active_yn to USE_YN;
    alter table public.TB_PLAN_ITEM_MST rename column sort_order to SORT_NO;
    alter table public.TB_PLAN_ITEM_MST rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_fixed_exp_mst' and column_name='id') then
    alter table public.TB_FIXED_EXP_MST rename column id to FIXED_ID;
    alter table public.TB_FIXED_EXP_MST rename column plan_item_code to ITEM_CD;
    alter table public.TB_FIXED_EXP_MST rename column sub_item_name to SUB_ITEM_NM;
    alter table public.TB_FIXED_EXP_MST rename column category_code to CAT_CD;
    alter table public.TB_FIXED_EXP_MST rename column default_amount to DEF_AMT;
    alter table public.TB_FIXED_EXP_MST rename column memo to MEMO_TXT;
    alter table public.TB_FIXED_EXP_MST rename column active_yn to USE_YN;
    alter table public.TB_FIXED_EXP_MST rename column sort_order to SORT_NO;
    alter table public.TB_FIXED_EXP_MST rename column updated_at to MOD_DT;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='tb_plan_calc_dtl' and column_name='id') then
    alter table public.TB_PLAN_CALC_DTL rename column id to CALC_DTL_ID;
    alter table public.TB_PLAN_CALC_DTL rename column year to PLAN_YR;
    alter table public.TB_PLAN_CALC_DTL rename column month to PLAN_MM;
    alter table public.TB_PLAN_CALC_DTL rename column plan_item_code to ITEM_CD;
    alter table public.TB_PLAN_CALC_DTL rename column sub_item_name to SUB_ITEM_NM;
    alter table public.TB_PLAN_CALC_DTL rename column category_code to CAT_CD;
    alter table public.TB_PLAN_CALC_DTL rename column amount to DTL_AMT;
    alter table public.TB_PLAN_CALC_DTL rename column sort_order to SORT_NO;
    alter table public.TB_PLAN_CALC_DTL rename column memo to MEMO_TXT;
    alter table public.TB_PLAN_CALC_DTL rename column updated_at to MOD_DT;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. 기존 fn_is_allowed_user() 함수 & RLS 정책을 TB_USER_AUTH_INFO 기준으로 갱신
-- ----------------------------------------------------------------------------
create or replace function public.fn_is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.TB_USER_AUTH_INFO u
    where lower(u.USER_EMAIL) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.fn_is_allowed_user() from public;
grant execute on function public.fn_is_allowed_user() to authenticated;

-- ----------------------------------------------------------------------------
-- 5. 구 updated_at 트리거 제거 후 MOD_DT 트리거 일괄 재연결
-- ----------------------------------------------------------------------------
drop trigger if exists trg_tb_account_touch on public.TB_ACCT_MST;
drop trigger if exists trg_tb_opening_touch on public.TB_ACCT_OPEN_INFO;
drop trigger if exists trg_tb_journal_touch on public.TB_JRNL_INFO;
drop trigger if exists trg_tb_monthly_plan_touch on public.TB_PLAN_MON_INFO;
drop trigger if exists trg_tb_setting_touch on public.TB_SYS_SET_INFO;
drop trigger if exists trg_tb_code_group_touch on public.TB_COMM_CODE_MST;
drop trigger if exists trg_tb_code_detail_touch on public.TB_COMM_CODE_DTL;
drop trigger if exists trg_tb_plan_item_master_touch on public.TB_PLAN_ITEM_MST;
drop trigger if exists trg_tb_fixed_expense_item_touch on public.TB_FIXED_EXP_MST;
drop trigger if exists trg_tb_plan_calc_detail_touch on public.TB_PLAN_CALC_DTL;

drop trigger if exists TRG_TB_ACCT_MST_MOD on public.TB_ACCT_MST;
create trigger TRG_TB_ACCT_MST_MOD before update on public.TB_ACCT_MST for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_ACCT_OPEN_INFO_MOD on public.TB_ACCT_OPEN_INFO;
create trigger TRG_TB_ACCT_OPEN_INFO_MOD before update on public.TB_ACCT_OPEN_INFO for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_JRNL_INFO_MOD on public.TB_JRNL_INFO;
create trigger TRG_TB_JRNL_INFO_MOD before update on public.TB_JRNL_INFO for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_PLAN_MON_INFO_MOD on public.TB_PLAN_MON_INFO;
create trigger TRG_TB_PLAN_MON_INFO_MOD before update on public.TB_PLAN_MON_INFO for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_SYS_SET_INFO_MOD on public.TB_SYS_SET_INFO;
create trigger TRG_TB_SYS_SET_INFO_MOD before update on public.TB_SYS_SET_INFO for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_COMM_CODE_MST_MOD on public.TB_COMM_CODE_MST;
create trigger TRG_TB_COMM_CODE_MST_MOD before update on public.TB_COMM_CODE_MST for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_COMM_CODE_DTL_MOD on public.TB_COMM_CODE_DTL;
create trigger TRG_TB_COMM_CODE_DTL_MOD before update on public.TB_COMM_CODE_DTL for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_PLAN_ITEM_MST_MOD on public.TB_PLAN_ITEM_MST;
create trigger TRG_TB_PLAN_ITEM_MST_MOD before update on public.TB_PLAN_ITEM_MST for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_FIXED_EXP_MST_MOD on public.TB_FIXED_EXP_MST;
create trigger TRG_TB_FIXED_EXP_MST_MOD before update on public.TB_FIXED_EXP_MST for each row execute function public.FN_TOUCH_MOD_DT();

drop trigger if exists TRG_TB_PLAN_CALC_DTL_MOD on public.TB_PLAN_CALC_DTL;
create trigger TRG_TB_PLAN_CALC_DTL_MOD before update on public.TB_PLAN_CALC_DTL for each row execute function public.FN_TOUCH_MOD_DT();

-- ----------------------------------------------------------------------------
-- 6. 공통코드 기본 시드 + 기존 월정산 항목 마스터 자동 추출
-- ----------------------------------------------------------------------------
insert into public.TB_COMM_CODE_MST (
  GRP_CD, GRP_NM, DESC_TXT, ATTR1_LBL, ATTR2_LBL, ATTR3_LBL, ATTR4_LBL, REF_GRP_CD, SYS_YN, USE_YN, SORT_NO
)
values
  ('ACCOUNT_GROUP', '자산 그룹', '통장/자산 분류 그룹', '표시색상', '요약포함여부', '', '', null, 'Y', 'Y', 1),
  ('PLAN_OWNER', '정산 주체', '월정산 대상자 구분', '약칭', '정렬우선순위', '', '', null, 'Y', 'Y', 2),
  ('SIGN_TYPE', '입출 부호', '월정산 금액 가감 부호', '기호', '계산계수(1/-1)', '', '', null, 'Y', 'Y', 3),
  ('MOBILE_GROUP', '모바일 통계 구분', '모바일 통계>월정산 노출 그룹', '기본부호', '화면노출순서', '요약배지', '', 'SIGN_TYPE', 'N', 'Y', 4),
  ('CALC_TYPE', '계산기 유형', '월정산 항목별 계산기 연결 방식', '팝업사용여부', '기본세부마스터', '', '', null, 'Y', 'Y', 5),
  ('FIXED_CAT', '고정지출 분류', '고정지출 계산기 세부 항목 분류', '결제주기', '카드/계좌유형', '', '', null, 'N', 'Y', 6)
on conflict (GRP_CD) do nothing;

insert into public.TB_COMM_CODE_DTL (
  GRP_CD, CD, CD_NM, ATTR1, ATTR2, ATTR3, ATTR4, REF_GRP_CD, REF_CD, MEMO_TXT, USE_YN, SORT_NO
)
values
  ('ACCOUNT_GROUP', 'SHARED', '공동 통장', 'blue', 'Y', '', '', '', '', '부부 공동 생활/비상/여행 통장', 'Y', 1),
  ('ACCOUNT_GROUP', 'SAVING', '저축 · 투자', 'green', 'Y', '', '', '', '', '적금 및 투자 자산', 'Y', 2),
  ('PLAN_OWNER', 'SANGMIN', '상민', 'SM', '1', '', '', '', '', '상민 월정산', 'Y', 1),
  ('PLAN_OWNER', 'EUNJI', '은지', 'EJ', '2', '', '', '', '', '은지 월정산', 'Y', 2),
  ('SIGN_TYPE', 'IN', '입금(+)', '+', '1', '', '', '', '', '월정산 플러스 항목', 'Y', 1),
  ('SIGN_TYPE', 'OUT', '공제(-)', '-', '-1', '', '', '', '', '월정산 차감 항목', 'Y', 2),
  ('MOBILE_GROUP', 'INCOME', '수입', 'IN', '1', '수입', '', 'SIGN_TYPE', 'IN', '월급·기타수입', 'Y', 1),
  ('MOBILE_GROUP', 'FIXED', '고정지출', 'OUT', '2', '고정', '', 'SIGN_TYPE', 'OUT', '관리비·대출·통신 등', 'Y', 2),
  ('MOBILE_GROUP', 'CARD', '카드·개인', 'OUT', '3', '카드', '', 'SIGN_TYPE', 'OUT', '신용카드·용돈', 'Y', 3),
  ('MOBILE_GROUP', 'TRANSFER', '저축·이체', 'OUT', '4', '이체', '', 'SIGN_TYPE', 'OUT', '적금·여행통장 이체', 'Y', 4),
  ('CALC_TYPE', 'NONE', '직접 입력', 'N', '', '', '', '', '', '계산기 없이 금액 직접 입력', 'Y', 1),
  ('CALC_TYPE', 'ITEM_SUM', '세부 합계 계산기', 'Y', 'DETAIL', '', '', '', '', '임시 세부 항목 합산 적용', 'Y', 2),
  ('CALC_TYPE', 'FIXED_POPUP', '고정지출 팝업', 'Y', 'TB_FIXED_EXP_MST', '', '', '', '', '고정지출 마스터 항목 기반 팝업', 'Y', 3),
  ('FIXED_CAT', 'HOUSING', '주거·관리', '월납', '계좌이체', '', '', '', '', '관리비/공과금', 'Y', 1),
  ('FIXED_CAT', 'TELECOM', '통신·구독', '월납', '자동이체', '', '', '', '', '휴대폰/인터넷/구독', 'Y', 2),
  ('FIXED_CAT', 'INSURANCE', '보험', '월납', '자동이체', '', '', '', '', '각종 보험료', 'Y', 3),
  ('FIXED_CAT', 'ETC', '기타', '수시', '', '', '', '', '', '기타 고정지출', 'Y', 4)
on conflict (GRP_CD, CD) do nothing;

-- 기존 월정산(TB_PLAN_MON_INFO)에서 항목 마스터 자동 추출 적재
alter table public.TB_PLAN_MON_INFO
  add column if not exists ITEM_CD text references public.TB_PLAN_ITEM_MST(ITEM_CD) on update cascade;

with distinct_items as (
  select
    OWNER_NM,
    ITEM_NM,
    max(SIGN_CD) as SIGN_CD,
    min(SORT_NO) as MIN_SORT,
    row_number() over (partition by OWNER_NM order by min(SORT_NO), ITEM_NM) as RN
  from public.TB_PLAN_MON_INFO
  where trim(ITEM_NM) <> ''
  group by OWNER_NM, ITEM_NM
)
insert into public.TB_PLAN_ITEM_MST (
  ITEM_CD, OWNER_CD, OWNER_NM, ITEM_NM, SIGN_CD, MOB_GRP_CD, MOB_DISP_YN,
  CALC_TYPE_CD, START_YM, END_YM, MEMO_TXT, USE_YN, SORT_NO
)
select
  case when OWNER_NM = '상민' then 'S' else 'E' end || lpad(RN::text, 2, '0'),
  case when OWNER_NM = '상민' then 'SANGMIN' else 'EUNJI' end,
  OWNER_NM,
  ITEM_NM,
  SIGN_CD,
  case
    when SIGN_CD = 'IN' then 'INCOME'
    when ITEM_NM like '%고정%' or ITEM_NM like '%대출%' then 'FIXED'
    when ITEM_NM like '%적금%' or ITEM_NM like '%여행%' or ITEM_NM like '%투자%' then 'TRANSFER'
    else 'CARD'
  end,
  'Y',
  case when ITEM_NM like '%고정%' then 'FIXED_POPUP' else 'NONE' end,
  '2025-01',
  '',
  '기존 월정산 자동 추출',
  'Y',
  MIN_SORT
from distinct_items
on conflict do nothing;

update public.TB_PLAN_MON_INFO p
set ITEM_CD = m.ITEM_CD
from public.TB_PLAN_ITEM_MST m
where p.ITEM_CD is null
  and p.OWNER_NM = m.OWNER_NM
  and p.ITEM_NM = m.ITEM_NM;

-- ----------------------------------------------------------------------------
-- 7. 인덱스 · 표준 VIEW 4종 재생성 (security_invoker = true)
-- ----------------------------------------------------------------------------
create index if not exists IDX_TB_COMM_CODE_DTL_REF on public.TB_COMM_CODE_DTL (REF_GRP_CD, REF_CD) where REF_CD <> '';
create index if not exists IDX_TB_PLAN_CALC_DTL_YMP on public.TB_PLAN_CALC_DTL (PLAN_YR, PLAN_MM, ITEM_CD, SORT_NO);

drop view if exists public.vw_account_balance;
drop view if exists public.vw_monthly_summary;
drop view if exists public.vw_monthly_plan_summary;

create or replace view public.VW_ACCT_BAL_INFO
with (security_invoker = true) as
with op as (
  select ACCT_CD, sum(OPEN_AMT)::bigint as OPEN_SUM
  from public.TB_ACCT_OPEN_INFO
  group by ACCT_CD
),
jn as (
  select
    ACCT_CD,
    sum(DEP_AMT)::bigint as DEP_SUM,
    sum(WDR_AMT)::bigint as WDR_SUM,
    count(*)::bigint as TX_CNT
  from public.TB_JRNL_INFO
  where DEL_YN = 'N'
  group by ACCT_CD
)
select
  a.ACCT_CD,
  a.ACCT_NM,
  a.ACCT_GRP_CD,
  a.ACCT_GRP_NM,
  a.USE_YN,
  a.SORT_NO,
  coalesce(op.OPEN_SUM, 0) as OPEN_SUM,
  coalesce(jn.DEP_SUM, 0) as DEP_SUM,
  coalesce(jn.WDR_SUM, 0) as WDR_SUM,
  (coalesce(op.OPEN_SUM, 0) + coalesce(jn.DEP_SUM, 0) - coalesce(jn.WDR_SUM, 0)) as CUR_BAL_AMT,
  coalesce(jn.TX_CNT, 0) as TX_CNT
from public.TB_ACCT_MST a
left join op on op.ACCT_CD = a.ACCT_CD
left join jn on jn.ACCT_CD = a.ACCT_CD
order by a.SORT_NO, a.ACCT_CD;

create or replace view public.VW_MON_SUM_INFO
with (security_invoker = true) as
select
  j.JRNL_YR,
  j.JRNL_MM,
  j.ACCT_CD,
  a.ACCT_NM,
  sum(j.DEP_AMT)::bigint as IN_AMT,
  sum(j.WDR_AMT)::bigint as OUT_AMT,
  (sum(j.DEP_AMT) - sum(j.WDR_AMT))::bigint as NET_AMT,
  count(*)::bigint as TX_CNT
from public.TB_JRNL_INFO j
join public.TB_ACCT_MST a on a.ACCT_CD = j.ACCT_CD
where j.DEL_YN = 'N'
group by j.JRNL_YR, j.JRNL_MM, j.ACCT_CD, a.ACCT_NM, a.SORT_NO
order by j.JRNL_YR desc, j.JRNL_MM desc, a.SORT_NO, j.ACCT_CD;

create or replace view public.VW_PLAN_SUM_INFO
with (security_invoker = true) as
select
  PLAN_YR,
  PLAN_MM,
  OWNER_NM,
  sum(case when SIGN_CD = 'IN' then PLAN_AMT else 0 end)::bigint as TOT_IN_AMT,
  sum(case when SIGN_CD = 'OUT' then PLAN_AMT else 0 end)::bigint as TOT_OUT_AMT,
  sum(case when SIGN_CD = 'IN' then PLAN_AMT else -PLAN_AMT end)::bigint as REM_AMT
from public.TB_PLAN_MON_INFO
group by PLAN_YR, PLAN_MM, OWNER_NM
order by PLAN_YR desc, PLAN_MM desc, OWNER_NM;

create or replace view public.VW_MOB_PLAN_INFO
with (security_invoker = true) as
select
  p.PLAN_YR,
  p.PLAN_MM,
  p.OWNER_NM,
  p.ITEM_CD,
  p.ITEM_NM,
  p.SIGN_CD,
  p.PLAN_AMT,
  coalesce(m.MOB_GRP_CD, case when p.SIGN_CD = 'IN' then 'INCOME' else 'CARD' end) as MOB_GRP_CD,
  coalesce(c.CD_NM, '기타') as MOB_GRP_NM,
  coalesce(c.SORT_NO, 99) as MOB_GRP_SORT_NO,
  coalesce(m.MOB_DISP_YN, 'Y') as MOB_DISP_YN,
  coalesce(m.CALC_TYPE_CD, 'NONE') as CALC_TYPE_CD,
  coalesce(m.SORT_NO, p.SORT_NO) as ITEM_SORT_NO
from public.TB_PLAN_MON_INFO p
left join public.TB_PLAN_ITEM_MST m on m.ITEM_CD = p.ITEM_CD
left join public.TB_COMM_CODE_DTL c on c.GRP_CD = 'MOBILE_GROUP' and c.CD = m.MOB_GRP_CD
where coalesce(m.MOB_DISP_YN, 'Y') = 'Y'
order by p.PLAN_YR desc, p.PLAN_MM desc, p.OWNER_NM, MOB_GRP_SORT_NO, ITEM_SORT_NO;

-- ----------------------------------------------------------------------------
-- 8. RLS 보안 정책 + authenticated 권한 부여
-- ----------------------------------------------------------------------------
alter table public.TB_USER_AUTH_INFO enable row level security;
alter table public.TB_ACCT_MST enable row level security;
alter table public.TB_ACCT_OPEN_INFO enable row level security;
alter table public.TB_JRNL_INFO enable row level security;
alter table public.TB_PLAN_MON_INFO enable row level security;
alter table public.TB_SYS_SET_INFO enable row level security;
alter table public.TB_COMM_CODE_MST enable row level security;
alter table public.TB_COMM_CODE_DTL enable row level security;
alter table public.TB_PLAN_ITEM_MST enable row level security;
alter table public.TB_FIXED_EXP_MST enable row level security;
alter table public.TB_PLAN_CALC_DTL enable row level security;

drop policy if exists pol_allowed_users_self_read on public.TB_USER_AUTH_INFO;
drop policy if exists POL_TB_USER_AUTH_INFO_SELF on public.TB_USER_AUTH_INFO;
create policy POL_TB_USER_AUTH_INFO_SELF on public.TB_USER_AUTH_INFO
  for select to authenticated
  using (lower(USER_EMAIL) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists pol_tb_account_all on public.TB_ACCT_MST;
drop policy if exists POL_TB_ACCT_MST_ALL on public.TB_ACCT_MST;
create policy POL_TB_ACCT_MST_ALL on public.TB_ACCT_MST for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_opening_all on public.TB_ACCT_OPEN_INFO;
drop policy if exists POL_TB_ACCT_OPEN_INFO_ALL on public.TB_ACCT_OPEN_INFO;
create policy POL_TB_ACCT_OPEN_INFO_ALL on public.TB_ACCT_OPEN_INFO for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_journal_all on public.TB_JRNL_INFO;
drop policy if exists POL_TB_JRNL_INFO_ALL on public.TB_JRNL_INFO;
create policy POL_TB_JRNL_INFO_ALL on public.TB_JRNL_INFO for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_monthly_plan_all on public.TB_PLAN_MON_INFO;
drop policy if exists POL_TB_PLAN_MON_INFO_ALL on public.TB_PLAN_MON_INFO;
create policy POL_TB_PLAN_MON_INFO_ALL on public.TB_PLAN_MON_INFO for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_setting_all on public.TB_SYS_SET_INFO;
drop policy if exists POL_TB_SYS_SET_INFO_ALL on public.TB_SYS_SET_INFO;
create policy POL_TB_SYS_SET_INFO_ALL on public.TB_SYS_SET_INFO for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_code_group_all on public.TB_COMM_CODE_MST;
drop policy if exists POL_TB_COMM_CODE_MST_ALL on public.TB_COMM_CODE_MST;
create policy POL_TB_COMM_CODE_MST_ALL on public.TB_COMM_CODE_MST for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_code_detail_all on public.TB_COMM_CODE_DTL;
drop policy if exists POL_TB_COMM_CODE_DTL_ALL on public.TB_COMM_CODE_DTL;
create policy POL_TB_COMM_CODE_DTL_ALL on public.TB_COMM_CODE_DTL for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_plan_item_master_all on public.TB_PLAN_ITEM_MST;
drop policy if exists POL_TB_PLAN_ITEM_MST_ALL on public.TB_PLAN_ITEM_MST;
create policy POL_TB_PLAN_ITEM_MST_ALL on public.TB_PLAN_ITEM_MST for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_fixed_expense_item_all on public.TB_FIXED_EXP_MST;
drop policy if exists POL_TB_FIXED_EXP_MST_ALL on public.TB_FIXED_EXP_MST;
create policy POL_TB_FIXED_EXP_MST_ALL on public.TB_FIXED_EXP_MST for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_plan_calc_detail_all on public.TB_PLAN_CALC_DTL;
drop policy if exists POL_TB_PLAN_CALC_DTL_ALL on public.TB_PLAN_CALC_DTL;
create policy POL_TB_PLAN_CALC_DTL_ALL on public.TB_PLAN_CALC_DTL for all to authenticated using (public.fn_is_allowed_user()) with check (public.fn_is_allowed_user());

grant usage on schema public to authenticated;
grant select on public.TB_USER_AUTH_INFO to authenticated;
grant select, insert, update, delete on public.TB_ACCT_MST to authenticated;
grant select, insert, update, delete on public.TB_ACCT_OPEN_INFO to authenticated;
grant select, insert, update, delete on public.TB_JRNL_INFO to authenticated;
grant select, insert, update, delete on public.TB_PLAN_MON_INFO to authenticated;
grant select, insert, update, delete on public.TB_SYS_SET_INFO to authenticated;
grant select, insert, update, delete on public.TB_COMM_CODE_MST to authenticated;
grant select, insert, update, delete on public.TB_COMM_CODE_DTL to authenticated;
grant select, insert, update, delete on public.TB_PLAN_ITEM_MST to authenticated;
grant select, insert, update, delete on public.TB_FIXED_EXP_MST to authenticated;
grant select, insert, update, delete on public.TB_PLAN_CALC_DTL to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.VW_ACCT_BAL_INFO to authenticated;
grant select on public.VW_MON_SUM_INFO to authenticated;
grant select on public.VW_PLAN_SUM_INFO to authenticated;
grant select on public.VW_MOB_PLAN_INFO to authenticated;

notify pgrst, 'reload schema';
