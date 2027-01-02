import type { AccountCode } from '../types/ledger';

export type AppTab =
  | 'ledger'
  | 'assets'
  | 'journal'
  | 'stats'
  | 'plan'
  | 'settings'
  | 'master'
  | 'codes';

export type MobileSubview = 'assetDetail' | 'masterView' | null;

export interface BubuNavHistoryState {
  __bubuNav: true;
  tab: AppTab;
  assetCode: AccountCode | null;
  subview?: MobileSubview;
}

export type MobilePopAction = 'stay' | 'closeOverlay' | 'closeAssetDetail';

/**
 * 모바일 브라우저/PWA 뒤로가기(왼쪽→오른쪽 쓸기) 동작 판정
 * - 탭 간 이동 이력은 무시하고, 상위→하위 진입 상태일 때만 상위로 복귀한다.
 * - 입력 모달(EntryModal)이 열려 있을 때는 실수로 입력 내용이 사라지지 않도록 유지한다.
 */
export function resolveMobilePopAction(context: {
  activeTab: AppTab;
  selectedAssetCode: AccountCode | null;
  modalOpen: boolean;
  hasOverlayBack: boolean;
}): MobilePopAction {
  if (context.modalOpen) {
    return 'stay';
  }
  if (context.hasOverlayBack) {
    return 'closeOverlay';
  }
  if (context.activeTab === 'assets' && context.selectedAssetCode !== null) {
    return 'closeAssetDetail';
  }
  return 'stay';
}

export function buildNavHistoryState(
  tab: AppTab,
  assetCode: AccountCode | null = null,
  subview: MobileSubview = null,
): BubuNavHistoryState {
  const safeAsset = tab === 'assets' ? assetCode : null;
  return {
    __bubuNav: true,
    tab,
    assetCode: safeAsset,
    subview,
  };
}
