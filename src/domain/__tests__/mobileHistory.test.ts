import { describe, expect, it } from 'vitest';
import { buildNavHistoryState, resolveMobilePopAction } from '../../utils/mobileHistory';

describe('mobileHistory 모바일 계층형 뒤로가기 판정', () => {
  it('일반 최상위 탭에서는 뒤로가기 시 다른 탭으로 가지 않고 유지한다', () => {
    for (const tab of ['ledger', 'assets', 'journal', 'stats', 'settings'] as const) {
      expect(
        resolveMobilePopAction({
          activeTab: tab,
          selectedAssetCode: null,
          modalOpen: false,
          hasOverlayBack: false,
        }),
      ).toBe('stay');
    }
  });

  it('자산 탭에서 통장 상세(하위)로 진입한 경우 자산 목록으로만 뒤로간다', () => {
    expect(
      resolveMobilePopAction({
        activeTab: 'assets',
        selectedAssetCode: 'A',
        modalOpen: false,
        hasOverlayBack: false,
      }),
    ).toBe('closeAssetDetail');
  });

  it('다른 탭으로 넘어온 뒤에는 남아 있는 selectedAssetCode가 있어도 뒤로가기하지 않는다', () => {
    expect(
      resolveMobilePopAction({
        activeTab: 'stats',
        selectedAssetCode: 'A',
        modalOpen: false,
        hasOverlayBack: false,
      }),
    ).toBe('stay');
  });

  it('설정 > 기준정보 조회 등 하위 오버레이가 열려 있으면 오버레이를 닫는다', () => {
    expect(
      resolveMobilePopAction({
        activeTab: 'settings',
        selectedAssetCode: null,
        modalOpen: false,
        hasOverlayBack: true,
      }),
    ).toBe('closeOverlay');
  });

  it('가계부 입력 모달이 열려 있을 때는 실수로 닫히거나 이탈하지 않도록 유지한다', () => {
    expect(
      resolveMobilePopAction({
        activeTab: 'assets',
        selectedAssetCode: 'A',
        modalOpen: true,
        hasOverlayBack: false,
      }),
    ).toBe('stay');
    expect(
      resolveMobilePopAction({
        activeTab: 'settings',
        selectedAssetCode: null,
        modalOpen: true,
        hasOverlayBack: true,
      }),
    ).toBe('stay');
  });

  it('buildNavHistoryState는 자산 외 탭에서 assetCode를 null로 정규화한다', () => {
    expect(buildNavHistoryState('assets', 'A', 'assetDetail')).toEqual({
      __bubuNav: true,
      tab: 'assets',
      assetCode: 'A',
      subview: 'assetDetail',
    });
    expect(buildNavHistoryState('ledger', 'A')).toEqual({
      __bubuNav: true,
      tab: 'ledger',
      assetCode: null,
      subview: null,
    });
  });
});
