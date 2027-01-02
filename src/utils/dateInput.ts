import { evalCalcExpression } from '../domain/calculations';
import { formatNumber, pad2 } from './format';

/**
 * 연/월/일을 8자리 숫자 문자열(예: 20270101)로 변환
 */
export function formatYyyyMmDd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}${pad2(month)}${pad2(day)}`;
}

/**
 * 날짜 입력값에서 숫자만 추출해 최대 8자리로 정리 (붙여넣기 2027-01-01 대응)
 */
export function sanitizeDateDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 8);
}

/**
 * 8자리 날짜 문자열(YYYYMMDD)을 검증해 연/월/일 객체로 변환 (유효하지 않으면 null)
 */
export function parseYyyyMmDd(
  raw: string,
): { year: number; month: number; day: number } | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;

  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));

  if (year < 1900 || year > 2100) return null;
  if (month < 1 || month > 12) return null;

  const maxDay = new Date(year, month, 0).getDate();
  if (day < 1 || day > maxDay) return null;

  return { year, month, day };
}

/**
 * PC 키보드 금액 입력값 포맷 및 수식 평가
 * - 일반 숫자 입력 시 천 단위 콤마 자동 삽입
 * - 사칙연산 기호(+, -, *, /, ×, ÷) 포함 시 수식을 유지하고 미리보기 합계를 계산
 */
export function formatPcAmountInput(raw: string): {
  display: string;
  evaluated: number;
  isExpression: boolean;
} {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  if (!cleaned) {
    return { display: '', evaluated: 0, isExpression: false };
  }

  if (/[+\-*/×÷]/.test(cleaned)) {
    const display = cleaned.replace(/[^0-9+\-*/×÷.,]/g, '');
    return {
      display,
      evaluated: evalCalcExpression(display),
      isExpression: true,
    };
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    return { display: '', evaluated: 0, isExpression: false };
  }
  const num = Number(digits);
  if (!Number.isFinite(num) || num <= 0) {
    return { display: digits === '0' ? '0' : '', evaluated: 0, isExpression: false };
  }
  return {
    display: formatNumber(num),
    evaluated: Math.round(num),
    isExpression: false,
  };
}

/**
 * 연/월/일에서 delta일 만큼 이동 (월 경계·연도 경계·윤년 자동 처리)
 */
export function stepCalendarDate(
  year: number,
  month: number,
  day: number,
  delta: number,
): { year: number; month: number; day: number } {
  const next = new Date(year, month - 1, day + delta);
  return {
    year: next.getFullYear(),
    month: next.getMonth() + 1,
    day: next.getDate(),
  };
}

