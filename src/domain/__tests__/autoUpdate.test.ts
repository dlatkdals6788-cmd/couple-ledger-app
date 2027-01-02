import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  consumeJustUpdatedNotice,
  JUST_UPDATED_KEY,
  LAST_SEEN_VERSION_KEY,
} from '../../utils/autoUpdate';

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe('자동 업데이트 완료 알림 판정 (autoUpdate)', () => {
  const local = makeStorage();
  const session = makeStorage();

  beforeEach(() => {
    local.clear();
    session.clear();
    vi.stubGlobal('window', {
      localStorage: local,
      sessionStorage: session,
      location: { href: 'https://example.com/app/' },
      history: { state: null, replaceState: vi.fn() },
    });
  });

  it('최초 방문 시에는 버전만 기록하고 업데이트 완료 알림을 띄우지 않는다', () => {
    expect(consumeJustUpdatedNotice('2027.01.02-4')).toBeNull();
    expect(local.getItem(LAST_SEEN_VERSION_KEY)).toBe('2027.01.02-4');
  });

  it('같은 버전으로 재방문하면 null을 반환한다', () => {
    local.setItem(LAST_SEEN_VERSION_KEY, '2027.01.02-4');
    expect(consumeJustUpdatedNotice('2027.01.02-4')).toBeNull();
  });

  it('이전 버전에서 신규 버전으로 올라가면 현재 버전을 반환하고 기록을 갱신한다', () => {
    local.setItem(LAST_SEEN_VERSION_KEY, '2027.01.02-3');
    local.setItem(JUST_UPDATED_KEY, '2027.01.02-4');
    expect(consumeJustUpdatedNotice('2027.01.02-4')).toBe('2027.01.02-4');
    expect(local.getItem(LAST_SEEN_VERSION_KEY)).toBe('2027.01.02-4');
    expect(local.getItem(JUST_UPDATED_KEY)).toBeNull();
  });

  it('URL의 _u 플래그가 있으면 완료 버전을 반환하고 파라미터를 제거한다', () => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', {
      localStorage: local,
      sessionStorage: session,
      location: { href: 'https://example.com/app/?_u=2027.01.02-4' },
      history: { state: null, replaceState },
    });
    expect(consumeJustUpdatedNotice('2027.01.02-4')).toBe('2027.01.02-4');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/app/');
  });
});
