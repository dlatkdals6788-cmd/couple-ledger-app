-- ============================================================================
-- 부부가계부 — 공통코드 · 기준정보 확장 SQL (v2.0)
-- 쿼리 이름: 20270101_코드_기준정보_확장
-- ----------------------------------------------------------------------------
-- 실행 방법:
--   Supabase 왼쪽 [SQL Editor] → [+ New query] → 이름: 20270101_코드_기준정보_확장
--   전체 붙여넣기 → [Run]
-- 특징:
--   1) 기존 원장(tb_journal)·통장(tb_account)·기초잔액(tb_opening)·월정산(tb_monthly_plan)은
--      전혀 삭제하지 않고 100% 보존합니다.
--   2) 여러 번 다시 실행해도 안전(IF NOT EXISTS / ON CONFLICT)합니다.
--   3) 실제 개인 금액·상호명·이메일은 포함하지 않습니다.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. 공통코드 그룹 마스터 (tb_code_group)
--    - 속성1~4 라벨과 참조 그룹(ref_group_code)을 그룹별로 자유롭게 정의
-- ----------------------------------------------------------------------------
create table if not exists public.tb_code_group (
  group_code text primary key check (char_length(trim(group_code)) >= 1),
  group_name text not null,
  description text not null default '',
  attr1_label text not null default '',
  attr2_label text not null default '',
  attr3_label text not null default '',
  attr4_label text not null default '',
  ref_group_code text references public.tb_code_group(group_code) on update cascade on delete set null,
  system_yn char(1) not null default 'N' check (system_yn in ('Y', 'N')),
  active_yn char(1) not null default 'Y' check (active_yn in ('Y', 'N')),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.tb_code_group is '공통코드 그룹 마스터 (그룹별 속성 라벨 및 참조 그룹 정의)';

drop trigger if exists trg_tb_code_group_touch on public.tb_code_group;
create trigger trg_tb_code_group_touch
  before update on public.tb_code_group
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 2. 공통코드 상세 마스터 (tb_code_detail)
--    - 속성(attr1~attr4)과 참조값(ref_group_code, ref_code)으로 유연한 조합 지원
-- ----------------------------------------------------------------------------
create table if not exists public.tb_code_detail (
  group_code text not null references public.tb_code_group(group_code) on update cascade on delete cascade,
  code text not null check (char_length(trim(code)) >= 1),
  code_name text not null,
  attr1 text not null default '',
  attr2 text not null default '',
  attr3 text not null default '',
  attr4 text not null default '',
  ref_group_code text not null default '',
  ref_code text not null default '',
  memo text not null default '',
  active_yn char(1) not null default 'Y' check (active_yn in ('Y', 'N')),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (group_code, code)
);

comment on table public.tb_code_detail is '공통코드 상세 마스터 (코드·속성1~4·참조코드 조합 관리)';

create index if not exists idx_tb_code_detail_ref
  on public.tb_code_detail (ref_group_code, ref_code)
  where ref_code <> '';

drop trigger if exists trg_tb_code_detail_touch on public.tb_code_detail;
create trigger trg_tb_code_detail_touch
  before update on public.tb_code_detail
  for each row execute function public.fn_touch_updated_at();

-- 기본 공통코드 그룹 시드
insert into public.tb_code_group (
  group_code, group_name, description,
  attr1_label, attr2_label, attr3_label, attr4_label,
  ref_group_code, system_yn, active_yn, sort_order
)
values
  ('ACCOUNT_GROUP', '자산 그룹', '통장/자산 분류 그룹', '표시색상', '요약포함여부', '', '', null, 'Y', 'Y', 1),
  ('PLAN_OWNER', '정산 주체', '월정산 대상자 구분', '약칭', '정렬우선순위', '', '', null, 'Y', 'Y', 2),
  ('SIGN_TYPE', '입출 부호', '월정산 금액 가감 부호', '기호', '계산계수(1/-1)', '', '', null, 'Y', 'Y', 3),
  ('MOBILE_GROUP', '모바일 통계 구분', '모바일 통계>월정산 노출 그룹', '기본부호', '화면노출순서', '요약배지', '', 'SIGN_TYPE', 'N', 'Y', 4),
  ('CALC_TYPE', '계산기 유형', '월정산 항목별 계산기 연결 방식', '팝업사용여부', '기본세부마스터', '', '', null, 'Y', 'Y', 5),
  ('FIXED_CAT', '고정지출 분류', '고정지출 계산기 세부 항목 분류', '결제주기', '카드/계좌유형', '', '', null, 'N', 'Y', 6)
on conflict (group_code) do nothing;

-- 기본 공통코드 상세 시드
insert into public.tb_code_detail (
  group_code, code, code_name,
  attr1, attr2, attr3, attr4,
  ref_group_code, ref_code, memo, active_yn, sort_order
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
  ('CALC_TYPE', 'FIXED_POPUP', '고정지출 팝업', 'Y', 'tb_fixed_expense_item', '', '', '', '', '고정지출 마스터 항목 기반 팝업', 'Y', 3),

  ('FIXED_CAT', 'HOUSING', '주거·관리', '월납', '계좌이체', '', '', '', '', '관리비/공과금', 'Y', 1),
  ('FIXED_CAT', 'TELECOM', '통신·구독', '월납', '자동이체', '', '', '', '', '휴대폰/인터넷/구독', 'Y', 2),
  ('FIXED_CAT', 'INSURANCE', '보험', '월납', '자동이체', '', '', '', '', '각종 보험료', 'Y', 3),
  ('FIXED_CAT', 'ETC', '기타', '수시', '', '', '', '', '', '기타 고정지출', 'Y', 4)
on conflict (group_code, code) do nothing;

-- ----------------------------------------------------------------------------
-- 3. 월정산 항목 마스터 (tb_plan_item_master)
--    - 공통코드(PLAN_OWNER, SIGN_TYPE, MOBILE_GROUP, CALC_TYPE)와 조합하여 운영
-- ----------------------------------------------------------------------------
create table if not exists public.tb_plan_item_master (
  item_code text primary key check (char_length(trim(item_code)) >= 1),
  owner_code text not null default 'SANGMIN',
  owner_name text not null check (owner_name in ('상민', '은지')),
  item_name text not null,
  sign_code text not null default 'OUT' check (sign_code in ('IN', 'OUT')),
  mobile_group_code text not null default 'CARD',
  mobile_visible_yn char(1) not null default 'Y' check (mobile_visible_yn in ('Y', 'N')),
  calc_type_code text not null default 'NONE',
  start_ym text not null default '2025-01',
  end_ym text not null default '',
  memo text not null default '',
  active_yn char(1) not null default 'Y' check (active_yn in ('Y', 'N')),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (owner_name, item_name)
);

comment on table public.tb_plan_item_master is '월정산 항목 기준정보 (공통코드 참조, 모바일 노출 구분/계산기/유효기간 관리)';

drop trigger if exists trg_tb_plan_item_master_touch on public.tb_plan_item_master;
create trigger trg_tb_plan_item_master_touch
  before update on public.tb_plan_item_master
  for each row execute function public.fn_touch_updated_at();

-- 기존 tb_monthly_plan에 이미 들어온 항목들을 마스터로 자동 추출 적재 (수동 재입력 0건)
with distinct_items as (
  select
    owner,
    item_name,
    max(sign) as sign,
    min(sort_order) as min_sort,
    row_number() over (partition by owner order by min(sort_order), item_name) as rn
  from public.tb_monthly_plan
  where trim(item_name) <> ''
  group by owner, item_name
)
insert into public.tb_plan_item_master (
  item_code, owner_code, owner_name, item_name, sign_code,
  mobile_group_code, mobile_visible_yn, calc_type_code,
  start_ym, end_ym, memo, active_yn, sort_order
)
select
  case when owner = '상민' then 'S' else 'E' end || lpad(rn::text, 2, '0'),
  case when owner = '상민' then 'SANGMIN' else 'EUNJI' end,
  owner,
  item_name,
  sign,
  case
    when sign = 'IN' then 'INCOME'
    when item_name like '%고정%' or item_name like '%대출%' then 'FIXED'
    when item_name like '%적금%' or item_name like '%여행%' or item_name like '%투자%' then 'TRANSFER'
    else 'CARD'
  end,
  'Y',
  case
    when item_name like '%고정%' then 'FIXED_POPUP'
    else 'NONE'
  end,
  '2025-01',
  '',
  '기존 월정산 데이터 자동 추출',
  'Y',
  min_sort
from distinct_items
on conflict do nothing;

-- 기존 tb_monthly_plan에 item_code 컬럼 안전 추가 + 자동 매핑
alter table public.tb_monthly_plan
  add column if not exists item_code text references public.tb_plan_item_master(item_code) on update cascade;

update public.tb_monthly_plan p
set item_code = m.item_code
from public.tb_plan_item_master m
where p.item_code is null
  and p.owner = m.owner_name
  and p.item_name = m.item_name;

-- ----------------------------------------------------------------------------
-- 4. 고정지출 계산기 세부 항목 마스터 (tb_fixed_expense_item)
-- ----------------------------------------------------------------------------
create table if not exists public.tb_fixed_expense_item (
  id bigint generated by default as identity primary key,
  plan_item_code text not null references public.tb_plan_item_master(item_code) on update cascade on delete cascade,
  sub_item_name text not null,
  category_code text not null default 'ETC',
  default_amount bigint not null default 0 check (default_amount >= 0),
  memo text not null default '',
  active_yn char(1) not null default 'Y' check (active_yn in ('Y', 'N')),
  sort_order integer not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.tb_fixed_expense_item is '고정지출 계산기 팝업용 기본 세부 항목 기준정보';

drop trigger if exists trg_tb_fixed_expense_item_touch on public.tb_fixed_expense_item;
create trigger trg_tb_fixed_expense_item_touch
  before update on public.tb_fixed_expense_item
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 5. 월정산 항목별 계산기 세부 내역 (tb_plan_calc_detail) — 2월 전월 불러오기용
-- ----------------------------------------------------------------------------
create table if not exists public.tb_plan_calc_detail (
  id bigint generated by default as identity primary key,
  year integer not null check (year between 2000 and 2100),
  month integer not null check (month between 1 and 12),
  plan_item_code text not null references public.tb_plan_item_master(item_code) on update cascade on delete cascade,
  sub_item_name text not null,
  category_code text not null default 'ETC',
  amount bigint not null default 0 check (amount >= 0),
  sort_order integer not null default 1,
  memo text not null default '',
  updated_at timestamptz not null default now()
);

comment on table public.tb_plan_calc_detail is '월정산 항목별 계산기 팝업 세부 입력 내역 (전월 불러오기 원본)';

create index if not exists idx_tb_plan_calc_detail_ymp
  on public.tb_plan_calc_detail (year, month, plan_item_code, sort_order);

drop trigger if exists trg_tb_plan_calc_detail_touch on public.tb_plan_calc_detail;
create trigger trg_tb_plan_calc_detail_touch
  before update on public.tb_plan_calc_detail
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 6. RLS 보안 정책 + authenticated 권한 부여
-- ----------------------------------------------------------------------------
alter table public.tb_code_group enable row level security;
alter table public.tb_code_detail enable row level security;
alter table public.tb_plan_item_master enable row level security;
alter table public.tb_fixed_expense_item enable row level security;
alter table public.tb_plan_calc_detail enable row level security;

drop policy if exists pol_tb_code_group_all on public.tb_code_group;
create policy pol_tb_code_group_all on public.tb_code_group
  for all to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_code_detail_all on public.tb_code_detail;
create policy pol_tb_code_detail_all on public.tb_code_detail
  for all to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_plan_item_master_all on public.tb_plan_item_master;
create policy pol_tb_plan_item_master_all on public.tb_plan_item_master
  for all to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_fixed_expense_item_all on public.tb_fixed_expense_item;
create policy pol_tb_fixed_expense_item_all on public.tb_fixed_expense_item
  for all to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

drop policy if exists pol_tb_plan_calc_detail_all on public.tb_plan_calc_detail;
create policy pol_tb_plan_calc_detail_all on public.tb_plan_calc_detail
  for all to authenticated
  using (public.fn_is_allowed_user())
  with check (public.fn_is_allowed_user());

grant select, insert, update, delete on public.tb_code_group to authenticated;
grant select, insert, update, delete on public.tb_code_detail to authenticated;
grant select, insert, update, delete on public.tb_plan_item_master to authenticated;
grant select, insert, update, delete on public.tb_fixed_expense_item to authenticated;
grant select, insert, update, delete on public.tb_plan_calc_detail to authenticated;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
