import { evalCalcExpression } from '../domain/calculations';
import { formatNumber, pad2 } from './format';

/**
 * 연/월/일을 8자리 숫자 문자열(예: 20270101)로 변환
 */
export function formatYyyyMmDd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}${pad2(month)}${pad2(day)}`;
}

/**
 * 연/월/일을 ISO 날짜 문자열(예: 2027-01-01)로 변환
 */
export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * 날짜 입력값에서 숫자만 추출해 최대 8자리로 정리 (붙여넣기 2027-01-01 대응)
 */
export function sanitizeDateDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 8);
}

/**
 * 날짜 입력값 정리: 숫자 및 하이픈(-) 허용, 점(.)·슬래시(/)는 하이픈으로 치환, 최대 10자
 * - 20270101 / 2027-01-01 두 형식을 모두 자연스럽게 입력·붙여넣기 가능
 */
export function sanitizeDateInput(raw: string): string {
  return String(raw || '')
    .replace(/[./]/g, '-')
    .replace(/[^0-9-]/g, '')
    .slice(0, 10);
}

export type DateValidationResult =
  | {
      valid: true;
      year: number;
      month: number;
      day: number;
      compact: string;
      iso: string;
    }
  | {
      valid: false;
      reason: 'empty' | 'format' | 'year' | 'month' | 'day';
      message: string;
    };

/**
 * YYYYMMDD 또는 YYYY-MM-DD 형식 및 실제 달력 날짜(윤년·월말 일수 포함) 적합성 검사
 */
export function validateDateInput(raw: string): DateValidationResult {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: 'empty',
      message: '날짜를 입력해 주세요',
    };
  }

  let yearStr = '';
  let monthStr = '';
  let dayStr = '';

  if (/^\d{8}$/.test(trimmed)) {
    yearStr = trimmed.slice(0, 4);
    monthStr = trimmed.slice(4, 6);
    dayStr = trimmed.slice(6, 8);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    [yearStr, monthStr, dayStr] = trimmed.split('-');
  } else {
    const partialMonthMatch = trimmed.match(/^\d{4}-?(\d{2})(?:-\d{0,2}|\d{0,1})?$/);
    if (partialMonthMatch) {
      const m = Number(partialMonthMatch[1]);
      if (m < 1 || m > 12) {
        return {
          valid: false,
          reason: 'month',
          message: '월은 01~12 사이로 입력',
        };
      }
    }
    return {
      valid: false,
      reason: 'format',
      message: '형식: YYYYMMDD 또는 YYYY-MM-DD',
    };
  }

  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (year < 1900 || year > 2100) {
    return {
      valid: false,
      reason: 'year',
      message: '연도는 1900~2100 사이로 입력',
    };
  }

  if (month < 1 || month > 12) {
    return {
      valid: false,
      reason: 'month',
      message: '월은 01~12 사이로 입력',
    };
  }

  const maxDay = new Date(year, month, 0).getDate();
  const checkDate = new Date(year, month - 1, day);
  if (
    day < 1 ||
    day > maxDay ||
    checkDate.getFullYear() !== year ||
    checkDate.getMonth() + 1 !== month ||
    checkDate.getDate() !== day
  ) {
    return {
      valid: false,
      reason: 'day',
      message: `${year}년 ${pad2(month)}월은 ${maxDay}일까지입니다`,
    };
  }

  return {
    valid: true,
    year,
    month,
    day,
    compact: formatYyyyMmDd(year, month, day),
    iso: formatIsoDate(year, month, day),
  };
}

/**
 * 입력 도중 불필요한 경고를 줄이면서, 잘못된 값이나 완료·이탈 시 즉시 에러를 표시할지 판정
 */
export function shouldShowDateError(raw: string, touched: boolean): boolean {
  const trimmed = String(raw || '').trim();
  const result = validateDateInput(trimmed);
  if (result.valid) return false;
  if (touched) return true;
  if (!trimmed) return false;

  if (/^\d{8}$/.test(trimmed) || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return true;
  }

  if (trimmed.includes('-')) {
    if (!/^\d{4}-(\d{0,2}|\d{2}-\d{0,2})$/.test(trimmed)) {
      return true;
    }
    const parts = trimmed.split('-');
    if (parts[1]?.length === 2) {
      const m = Number(parts[1]);
      if (m < 1 || m > 12) return true;
      if (parts[2]?.length === 2) {
        const y = Number(parts[0]);
        const d = Number(parts[2]);
        const maxDay = new Date(y, m, 0).getDate();
        if (d < 1 || d > maxDay) return true;
      }
    }
    return false;
  }

  if (trimmed.length >= 6) {
    const m = Number(trimmed.slice(4, 6));
    if (m < 1 || m > 12) return true;
  }

  return trimmed.length > 8;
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

