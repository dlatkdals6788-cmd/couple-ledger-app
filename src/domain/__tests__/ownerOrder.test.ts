import { describe, expect, it } from 'vitest';
import { getOwnerOrder, resolveOwnerFromAuthRow } from '../ownerOrder';

describe('ownerOrder 사용자 판정 및 표시 순서', () => {
  it('resolveOwnerFromAuthRow: 표시 이름(disp_nm)을 우선 판정한다', () => {
    expect(resolveOwnerFromAuthRow({ disp_nm: '상민', role_cd: 'member' })).toBe('상민');
    expect(resolveOwnerFromAuthRow({ disp_nm: '은지', role_cd: 'owner' })).toBe('은지');
    expect(resolveOwnerFromAuthRow({ disp_nm: '김은지', role_cd: '' })).toBe('은지');
    expect(resolveOwnerFromAuthRow({ disp_nm: '이상민', role_cd: null })).toBe('상민');
  });

  it('resolveOwnerFromAuthRow: 표시 이름이 없으면 역할 코드(role_cd)로 폴백한다', () => {
    expect(resolveOwnerFromAuthRow({ disp_nm: '', role_cd: 'owner' })).toBe('상민');
    expect(resolveOwnerFromAuthRow({ disp_nm: null, role_cd: 'member' })).toBe('은지');
    expect(resolveOwnerFromAuthRow({ disp_nm: '게스트', role_cd: 'OWNER' })).toBe('상민');
  });

  it('resolveOwnerFromAuthRow: 판정 불가/빈 값은 null을 반환한다', () => {
    expect(resolveOwnerFromAuthRow(null)).toBeNull();
    expect(resolveOwnerFromAuthRow(undefined)).toBeNull();
    expect(resolveOwnerFromAuthRow({ disp_nm: '관리자', role_cd: 'admin' })).toBeNull();
  });

  it('getOwnerOrder: 로그인한 본인을 왼쪽(첫 번째)으로 배치한다', () => {
    expect(getOwnerOrder('상민')).toEqual(['상민', '은지']);
    expect(getOwnerOrder('은지')).toEqual(['은지', '상민']);
  });
});
