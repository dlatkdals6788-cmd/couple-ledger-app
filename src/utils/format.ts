/**
 * 원화(KRW) 천 단위 콤마 포맷 유틸리티
 */
export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatNumber(amount: number): string {
  return Math.round(amount).toLocaleString('ko-KR');
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function getDayOfWeekShort(year: number, month: number, day: number): string {
  const labels = ['일', '월', '화', '수', '목', '금', '토'];
  return labels[new Date(year, month - 1, day).getDay()] ?? '';
}

export function getDayOfWeekLong(year: number, month: number, day: number): string {
  return `${getDayOfWeekShort(year, month, day)}요일`;
}

export function formatInputDateLabel(year: number, month: number, day: number): string {
  return `${year}. ${pad2(month)}. ${pad2(day)}. (${getDayOfWeekShort(year, month, day)})`;
}
