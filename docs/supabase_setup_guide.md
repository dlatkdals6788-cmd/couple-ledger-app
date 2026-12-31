# 부부가계부 — Supabase (PostgreSQL) 1단계 구축 가이드

프로그램을 회사 PC에 설치하지 않고, **웹 브라우저만으로** 진짜 관계형 DB(테이블 + SQL)를 만드는 순서입니다.  
소요 시간은 약 **5분**이며, **기존 Google 시트 연동 앱은 전혀 건드리지 않고** 안전하게 병행 구축합니다.

---

## 1단계. Supabase 프로젝트 만들기 (무료)

1. 브라우저에서 [https://supabase.com](https://supabase.com) 접속 → **`Start your project`** 클릭 → GitHub(또는 Google) 계정으로 로그인
2. **`New project`** 클릭 후 아래와 같이 입력
   - **Organization**: 기본값 선택
   - **Name**: `bubu-ledger` *(원하는 이름)*
   - **Database Password**: 강한 비밀번호 설정 후 본인 비밀번호 관리자에 보관 *(나중에 DB 직접 접속할 때만 필요)*
   - **Region**: **`Northeast Asia (Seoul)`** *(한국에서 가장 빠름!)*
   - **Plan**: **`Free ($0/month)`**
3. **`Create new project`** 클릭 후 1~2분 대기하면 준비 완료됩니다.

---

## 2단계. 테이블 & VIEW 한 번에 생성하기

1. 왼쪽 메뉴 **`SQL Editor`** → **`+ New query`** 클릭
2. 이 저장소의 [`supabase/schema.sql`](../supabase/schema.sql) 내용 전체를 복사해 붙여넣기
3. 우측 하단 **`Run`** 버튼 클릭 → **`Success. No rows returned`** 가 뜨면 성공!
4. 왼쪽 메뉴 **`Table Editor`**를 눌러 아래 6개 테이블이 생겼는지 확인하세요.
   - `tb_account` *(통장 코드마스터 — A~F 기본 6종 자동 등록됨)*
   - `tb_opening` *(기초잔액 마스터)*
   - `tb_journal` *(통합 거래 원장)*
   - `tb_monthly_plan` *(월 정산 계획 — 기존 `B3~N16`)*
   - `tb_setting` *(목표값/설정)*
   - `tb_allowed_users` *(부부 접근 허용 목록)*
5. **`SQL Editor`**에서 `select * from public.vw_account_balance;` 를 실행하면 Oracle처럼 바로 조회됩니다!

---

## 3단계. 부부 로그인 계정 2개 + 접근 허용(RLS) 등록

> **RLS(행 수준 보안)란?** 쉽게 말해 *"데이터베이스 출입증 검사"*입니다.  
> 아래 두 곳 모두에 부부 이메일을 등록해야 **상민·은지 2명만** 읽고 쓸 수 있고, 다른 사람은 절대 접근할 수 없습니다.

1. 왼쪽 메뉴 **`Authentication` → `Users` → `Add user` → `Create new user`**
   - 남편 이메일 + 앱 로그인용 비밀번호 입력 (**`Auto Confirm User` 체크!**)
   - 아내 이메일 + 앱 로그인용 비밀번호 입력 (**`Auto Confirm User` 체크!**)
2. 왼쪽 메뉴 **`SQL Editor`**에서 아래 쿼리의 이메일만 실제 이메일로 바꿔 **`Run`** 실행:
   ```sql
   insert into public.tb_allowed_users (email, display_name, role)
   values
     ('남편이메일@example.com', '상민', 'owner'),
     ('아내이메일@example.com', '은지', 'member')
   on conflict (email) do nothing;
   ```
   *(주의: 채팅이나 소스 코드에 이메일·비밀번호를 절대 적지 마시고, Supabase 콘솔 안에서만 직접 입력하세요.)*

---

## 4단계. 앱 연결용 키 2개 위치 확인 (2단계 앱 연결 시 사용)

왼쪽 메뉴 **`Project Settings` (톱니바퀴) → `API Keys` (또는 `API`)**에서 아래 두 값의 위치를 확인해 두세요.

1. **Project URL** (`https://xxxxxxxx.supabase.co` 형태)
2. **anon / publishable key** *(브라우저 앱에 넣는 공개용 키 — 실제 보안은 위 3단계의 로그인+RLS가 담당)*

> **절대 주의**: `service_role` (또는 `secret`) 키는 관리자 마스터키이므로 **절대 앱이나 채팅에 붙여넣지 마세요.**  
> 나중에 앱 `설정` 화면에 **Project URL**과 **anon key**만 직접 입력하고, 이메일/비밀번호로 로그인하는 방식으로 연결합니다.

---

## 참고: 무료 플랜 운영 팁

- **7일 휴면 방지**: Supabase 무료 플랜은 7일 동안 접속이 전혀 없으면 일시정지됩니다. 부부가 주 1회 이상 가계부를 열면 멈추지 않으며, 멈추더라도 대시보드에서 **`Restore project`** 버튼 한 번으로 복구됩니다.
- **백업**: 앱에 있는 **CSV / JSON 백업** 버튼을 계속 사용할 수 있고, 기존 `가계부의 사본` 시트도 그대로 안전하게 보존됩니다.
