/**
 * 통장 구분 코드 (Google 시트 [코드마스터] 탭이 유일한 원본)
 * - A: 저금통장, B: 여행통장, C: 생활비현금, D: 비상금, E: 적금, F: 투자
 */
export type AccountCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | (string & {});

export type AccountGroup = '공동 통장' | '저축 · 투자' | (string & {});

/**
 * [코드마스터] 탭 기준정보 항목 (모바일에서는 읽기 전용)
 */
export interface CodeMasterItem {
  code: AccountCode;
  name: string;
  group: AccountGroup;
  memo: string;
  active: boolean;
  sortOrder: number;
}

/**
 * 거래 유형 ('입금' | '출금' | '이체')
 */
export type EntryMode = 'deposit' | 'withdraw' | 'transfer';

/**
 * 사용일지 거래 원장 (현금주의 기준: 실제 통장 입출금 일자/금액)
 */
export interface JournalEntry {
  id: string;
  year: number;
  month: number;
  day: number;
  code: AccountCode;
  deposit: number;
  withdraw: number;
  desc: string;
  memo: string;
  sortKey: string;
  /** 내부 이체로 생성된 쌍 전표 묶음 ID (일반 입출금은 빈 문자열) */
  transferGroupId: string;
}

/**
 * 신규/수정 입력 폼 데이터
 */
export interface EntryDraft {
  mode: EntryMode;
  year: number;
  month: number;
  day: number;
  code: AccountCode;
  fromCode: AccountCode;
  toCode: AccountCode;
  amount: number;
  desc: string;
  memo: string;
}

/**
 * 거래별 누적잔액이 포함된 통장 상세 행
 */
export interface JournalEntryWithBalance extends JournalEntry {
  runningBalance: number;
}

/**
 * PC 시트 B3~N16 영역 (공동통장 입금 전 월 정산 계산 · 모바일 읽기 전용 조회)
 */
export interface PcMonthlyPlanItem {
  label: string;
  /** 입금(+), 공제(-) */
  amount: number;
  /** TB_PLAN_ITEM_MST 항목 코드 (Supabase 연동 시) */
  itemCode?: string;
  /** 모바일 통계 노출 그룹 코드 (MOBILE_GROUP) */
  mobileGroupCode?: string;
  /** 모바일 통계 노출 그룹 표시명 */
  mobileGroupName?: string;
  /** 모바일 통계 그룹 정렬 순서 */
  mobileGroupSortOrder?: number;
  /** 계산기 유형 코드 (NONE / ITEM_SUM / FIXED_POPUP) */
  calcTypeCode?: string;
}

export interface PcMonthlySettlementPlan {
  year: number;
  month: number;
  sangmin: PcMonthlyPlanItem[];
  eunji: PcMonthlyPlanItem[];
}

/**
 * 시트 기초 이월 잔액 (2025년 등 사용일지 기록 이전의 통장 기초 잔액)
 */
export interface OpeningBalanceItem {
  year: number;
  month: number;
  code: AccountCode;
  amount: number;
}

/**
 * JSON 전체 백업 파일 형식
 */
export interface LedgerBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  entries: JournalEntry[];
  pcMonthlyPlans: PcMonthlySettlementPlan[];
  openingBalances?: OpeningBalanceItem[];
}
