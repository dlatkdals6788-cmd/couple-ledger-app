export type PlanOwner = '상민' | '은지';

/**
 * Supabase TB_USER_AUTH_INFO 조회 행으로부터 로그인한 사용자의 월정산 소유자(상민/은지)를 판정
 * - DISP_NM에 이름('은지'/'상민')이 포함되면 우선 사용
 * - 없으면 ROLE_CD('member' -> '은지', 'owner' -> '상민') 폴백
 */
export function resolveOwnerFromAuthRow(
  row: { disp_nm?: string | null; role_cd?: string | null } | null | undefined,
): PlanOwner | null {
  if (!row) return null;

  const dispName = typeof row.disp_nm === 'string' ? row.disp_nm.trim() : '';
  if (dispName.includes('은지')) return '은지';
  if (dispName.includes('상민')) return '상민';

  const roleCode = typeof row.role_cd === 'string' ? row.role_cd.trim().toLowerCase() : '';
  if (roleCode === 'member') return '은지';
  if (roleCode === 'owner') return '상민';

  return null;
}

/**
 * 로그인한 사용자를 좌측(첫 번째)으로 두는 정렬 순서 반환
 */
export function getOwnerOrder(primaryOwner: PlanOwner): readonly [PlanOwner, PlanOwner] {
  return primaryOwner === '은지' ? ['은지', '상민'] : ['상민', '은지'];
}
