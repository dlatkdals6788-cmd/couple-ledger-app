import { describe, expect, it } from 'vitest';
import { getActiveCodes, resolveCodeName, type CodeDetailItem } from '../../types/master';

const SAMPLE_DETAILS: CodeDetailItem[] = [
  {
    groupCode: 'MOBILE_GROUP',
    code: 'CARD',
    codeName: '카드·개인',
    attr1: 'OUT',
    attr2: '3',
    attr3: '',
    attr4: '',
    refGroupCode: 'SIGN_TYPE',
    refCode: 'OUT',
    memo: '',
    active: true,
    sortOrder: 3,
  },
  {
    groupCode: 'MOBILE_GROUP',
    code: 'INCOME',
    codeName: '수입',
    attr1: 'IN',
    attr2: '1',
    attr3: '',
    attr4: '',
    refGroupCode: 'SIGN_TYPE',
    refCode: 'IN',
    memo: '',
    active: true,
    sortOrder: 1,
  },
  {
    groupCode: 'MOBILE_GROUP',
    code: 'HIDDEN',
    codeName: '숨김구분',
    attr1: 'OUT',
    attr2: '9',
    attr3: '',
    attr4: '',
    refGroupCode: 'SIGN_TYPE',
    refCode: 'OUT',
    memo: '',
    active: false,
    sortOrder: 9,
  },
];

describe('공통코드 조회 헬퍼 검증', () => {
  it('활성 코드만 sortOrder 순서로 반환한다', () => {
    const active = getActiveCodes(SAMPLE_DETAILS, 'MOBILE_GROUP');
    expect(active.map((c) => c.code)).toEqual(['INCOME', 'CARD']);
  });

  it('코드값으로 코드명을 조회하고 없으면 fallback 또는 코드값을 반환한다', () => {
    expect(resolveCodeName(SAMPLE_DETAILS, 'MOBILE_GROUP', 'INCOME')).toBe('수입');
    expect(resolveCodeName(SAMPLE_DETAILS, 'MOBILE_GROUP', 'UNKNOWN', '기타')).toBe('기타');
    expect(resolveCodeName(SAMPLE_DETAILS, 'MOBILE_GROUP', 'UNKNOWN')).toBe('UNKNOWN');
  });
});
