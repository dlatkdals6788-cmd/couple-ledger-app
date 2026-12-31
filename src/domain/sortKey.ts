import type { AccountCode } from '../types/ledger';

/**
 * 사용일지 정렬기준 생성기 (예: 1월 5일 A코드 -> "0105A")
 */
export function generateSortKey(month: number, day: number, code: AccountCode): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${mm}${dd}${code}`;
}
