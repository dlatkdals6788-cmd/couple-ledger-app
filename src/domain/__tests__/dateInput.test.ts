import { describe, expect, it } from 'vitest';
import {
  formatIsoDate,
  formatPcAmountInput,
  formatYyyyMmDd,
  parseYyyyMmDd,
  sanitizeDateDigits,
  sanitizeDateInput,
  shouldShowDateError,
  validateDateInput,
  stepCalendarDate,
} from '../../utils/dateInput';

describe('dateInput PC 날짜·금액 입력 헬퍼 검증', () => {
  it('formatYyyyMmDd / formatIsoDate: 연·월·일을 8자리 및 YYYY-MM-DD 문자열로 반환한다', () => {
    expect(formatYyyyMmDd(2027, 1, 5)).toBe('20270105');
    expect(formatYyyyMmDd(2026, 12, 31)).toBe('20261231');
    expect(formatIsoDate(2027, 1, 5)).toBe('2027-01-05');
    expect(formatIsoDate(2026, 12, 31)).toBe('2026-12-31');
  });

  it('sanitizeDateDigits: 구분 기호를 제거하고 최대 8자리만 남긴다', () => {
    expect(sanitizeDateDigits('2027-01-15')).toBe('20270115');
    expect(sanitizeDateDigits('2027.01.1599')).toBe('20270115');
    expect(sanitizeDateDigits('abc2027')).toBe('2027');
  });

  it('sanitizeDateInput: 숫자와 하이픈을 유지하고 점·슬래시를 하이픈으로 치환한다', () => {
    expect(sanitizeDateInput('20270115')).toBe('20270115');
    expect(sanitizeDateInput('2027-01-15')).toBe('2027-01-15');
    expect(sanitizeDateInput('2027/01/15')).toBe('2027-01-15');
    expect(sanitizeDateInput('2027.01.15')).toBe('2027-01-15');
    expect(sanitizeDateInput('2027-01-1599')).toBe('2027-01-15');
    expect(sanitizeDateInput('a2027-b01')).toBe('2027-01');
  });

  it('validateDateInput: YYYYMMDD 및 YYYY-MM-DD 형식과 윤년·월말·범위 오류를 판정한다', () => {
    expect(validateDateInput('20270105')).toEqual({
      valid: true,
      year: 2027,
      month: 1,
      day: 5,
      compact: '20270105',
      iso: '2027-01-05',
    });
    expect(validateDateInput('2027-01-05')).toEqual({
      valid: true,
      year: 2027,
      month: 1,
      day: 5,
      compact: '20270105',
      iso: '2027-01-05',
    });
    expect(validateDateInput('2024-02-29')).toMatchObject({ valid: true, iso: '2024-02-29' });
    expect(validateDateInput('2027-02-29')).toEqual({
      valid: false,
      reason: 'day',
      message: '2027년 02월은 28일까지입니다',
    });
    expect(validateDateInput('2027-04-31')).toEqual({
      valid: false,
      reason: 'day',
      message: '2027년 04월은 30일까지입니다',
    });
    expect(validateDateInput('2027-13-01')).toEqual({
      valid: false,
      reason: 'month',
      message: '월은 01~12 사이로 입력',
    });
    expect(validateDateInput('2027-13')).toEqual({
      valid: false,
      reason: 'month',
      message: '월은 01~12 사이로 입력',
    });
    expect(validateDateInput('202713')).toEqual({
      valid: false,
      reason: 'month',
      message: '월은 01~12 사이로 입력',
    });
    expect(validateDateInput('2027-00-10')).toMatchObject({ valid: false, reason: 'month' });
    expect(validateDateInput('2027-01-00')).toMatchObject({ valid: false, reason: 'day' });
    expect(validateDateInput('1899-01-01')).toMatchObject({ valid: false, reason: 'year' });
    expect(validateDateInput('2101-01-01')).toMatchObject({ valid: false, reason: 'year' });
    expect(validateDateInput('2027-1-5')).toMatchObject({ valid: false, reason: 'format' });
    expect(validateDateInput('202701')).toMatchObject({ valid: false, reason: 'format' });
    expect(validateDateInput('')).toMatchObject({ valid: false, reason: 'empty' });
  });

  it('shouldShowDateError: 정상 입력 도중에는 숨기고 잘못된 형식·값·이탈 시 즉시 표시한다', () => {
    expect(shouldShowDateError('2027', false)).toBe(false);
    expect(shouldShowDateError('202701', false)).toBe(false);
    expect(shouldShowDateError('2027-01', false)).toBe(false);
    expect(shouldShowDateError('2027-01-', false)).toBe(false);
    expect(shouldShowDateError('2027-01-05', false)).toBe(false);
    expect(shouldShowDateError('202701', true)).toBe(true);
    expect(shouldShowDateError('', true)).toBe(true);
    expect(shouldShowDateError('2027-13', false)).toBe(true);
    expect(shouldShowDateError('202713', false)).toBe(true);
    expect(shouldShowDateError('2027-1-', false)).toBe(true);
    expect(shouldShowDateError('2027-02-29', false)).toBe(true);
    expect(shouldShowDateError('20270229', false)).toBe(true);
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
