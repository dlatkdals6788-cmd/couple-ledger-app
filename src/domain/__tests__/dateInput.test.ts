import { describe, expect, it } from 'vitest';
import {
  formatPcAmountInput,
  formatYyyyMmDd,
  parseYyyyMmDd,
  sanitizeDateDigits,
  stepCalendarDate,
} from '../../utils/dateInput';

describe('dateInput PC 날짜·금액 입력 헬퍼 검증', () => {
  it('formatYyyyMmDd: 연·월·일을 8자리 숫자 문자열로 반환한다', () => {
    expect(formatYyyyMmDd(2027, 1, 5)).toBe('20270105');
    expect(formatYyyyMmDd(2026, 12, 31)).toBe('20261231');
  });

  it('sanitizeDateDigits: 구분 기호를 제거하고 최대 8자리만 남긴다', () => {
    expect(sanitizeDateDigits('2027-01-15')).toBe('20270115');
    expect(sanitizeDateDigits('2027.01.1599')).toBe('20270115');
    expect(sanitizeDateDigits('abc2027')).toBe('2027');
  });

  it('parseYyyyMmDd: 유효한 날짜 및 윤년/오류 날짜를 정확히 판정한다', () => {
    expect(parseYyyyMmDd('20270101')).toEqual({ year: 2027, month: 1, day: 1 });
    expect(parseYyyyMmDd('2027-01-15')).toEqual({ year: 2027, month: 1, day: 15 });
    expect(parseYyyyMmDd('20240229')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseYyyyMmDd('20270229')).toBeNull();
    expect(parseYyyyMmDd('20271301')).toBeNull();
    expect(parseYyyyMmDd('20270431')).toBeNull();
    expect(parseYyyyMmDd('202701')).toBeNull();
  });

  it('formatPcAmountInput: 숫자 콤마 포맷 및 간단한 사칙연산 수식을 처리한다', () => {
    expect(formatPcAmountInput('')).toEqual({
      display: '',
      evaluated: 0,
      isExpression: false,
    });
    expect(formatPcAmountInput('1250000')).toEqual({
      display: '1,250,000',
      evaluated: 1250000,
      isExpression: false,
    });
    expect(formatPcAmountInput('15000+3200')).toEqual({
      display: '15000+3200',
      evaluated: 18200,
      isExpression: true,
    });
    expect(formatPcAmountInput('12000*3')).toEqual({
      display: '12000*3',
      evaluated: 36000,
      isExpression: true,
    });
  });

  it('stepCalendarDate: 월 경계·연도 경계·윤년을 넘어 날짜를 이동한다', () => {
    expect(stepCalendarDate(2027, 1, 1, -1)).toEqual({ year: 2026, month: 12, day: 31 });
    expect(stepCalendarDate(2026, 12, 31, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(stepCalendarDate(2027, 3, 1, -1)).toEqual({ year: 2027, month: 2, day: 28 });
    expect(stepCalendarDate(2024, 3, 1, -1)).toEqual({ year: 2024, month: 2, day: 29 });
  });
});
