/**
 * 공통코드 · 기준정보 관리 타입 정의 (PC 전용 관리, Supabase 테이블 1:1 매핑)
 */

export interface CodeGroupItem {
  groupCode: string;
  groupName: string;
  description: string;
  attr1Label: string;
  attr2Label: string;
  attr3Label: string;
  attr4Label: string;
  refGroupCode: string;
  systemYn: boolean;
  active: boolean;
  sortOrder: number;
}

export interface CodeDetailItem {
  groupCode: string;
  code: string;
  codeName: string;
  attr1: string;
  attr2: string;
  attr3: string;
  attr4: string;
  refGroupCode: string;
  refCode: string;
  memo: string;
  active: boolean;
  sortOrder: number;
}

export interface PlanItemMaster {
  itemCode: string;
  ownerCode: string;
  ownerName: '상민' | '은지';
  itemName: string;
  signCode: 'IN' | 'OUT';
  mobileGroupCode: string;
  mobileVisible: boolean;
  calcTypeCode: string;
  startYm: string;
  endYm: string;
  memo: string;
  active: boolean;
  sortOrder: number;
}

export interface FixedExpenseItem {
  id?: number;
  planItemCode: string;
  subItemName: string;
  categoryCode: string;
  defaultAmount: number;
  memo: string;
  active: boolean;
  sortOrder: number;
}

export interface PlanCalcDetail {
  id?: number;
  year: number;
  month: number;
  planItemCode: string;
  subItemName: string;
  categoryCode: string;
  amount: number;
  sortOrder: number;
  memo: string;
}

/**
 * 공통코드 그룹 내 활성 상세코드 조회 헬퍼
 */
export function getActiveCodes(
  details: readonly CodeDetailItem[],
  groupCode: string,
): CodeDetailItem[] {
  return details
    .filter((d) => d.groupCode === groupCode && d.active)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
}

/**
 * 코드값 -> 표시명 조회 헬퍼 (없으면 기본값 또는 코드값 그대로 반환)
 */
export function resolveCodeName(
  details: readonly CodeDetailItem[],
  groupCode: string,
  code: string,
  fallback?: string,
): string {
  const found = details.find((d) => d.groupCode === groupCode && d.code === code);
  return found?.codeName ?? fallback ?? code;
}
