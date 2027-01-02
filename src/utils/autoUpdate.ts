export const LAST_SEEN_VERSION_KEY = 'bubu_last_seen_version_v1';
export const UPDATING_TO_KEY = 'bubu_updating_to_v1';
export const JUST_UPDATED_KEY = 'bubu_just_updated_v1';

/**
 * 앱 시작 시 방금 신규 버전으로 업데이트되었는지 확인하고
 * 완료 알림 표시용 버전 문자열을 반환한다. (URL의 _u 파라미터는 항상 정리)
 */
export function consumeJustUpdatedNotice(currentVersion: string): string | null {
  try {
    let hasUrlFlag = false;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_u')) {
        hasUrlFlag = true;
        url.searchParams.delete('_u');
        const clean = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', clean);
      }
    }

    const justUpdated = window.localStorage.getItem(JUST_UPDATED_KEY);
    const lastSeen = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);

    const updated =
      hasUrlFlag ||
      justUpdated === currentVersion ||
      (Boolean(lastSeen) && lastSeen !== currentVersion);

    if (updated) {
      window.localStorage.removeItem(JUST_UPDATED_KEY);
      window.sessionStorage.removeItem(UPDATING_TO_KEY);
      window.localStorage.setItem(LAST_SEEN_VERSION_KEY, currentVersion);
      return currentVersion;
    }

    if (!lastSeen) {
      window.localStorage.setItem(LAST_SEEN_VERSION_KEY, currentVersion);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 서버의 ./version.json을 확인해 현재 실행 버전과 다르면 캐시를 비우고 자동 새로고침한다.
 * - CDN 지연으로 인한 무한 새로고침을 막기 위해 sessionStorage에 1회 가드를 둔다.
 */
export async function checkAndApplyAppUpdate(currentVersion: string): Promise<boolean> {
  try {
    const res = await fetch(`./version.json?_t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { version?: unknown };
    const remoteVersion = typeof data.version === 'string' ? data.version.trim() : '';
    if (!remoteVersion || remoteVersion === currentVersion) return false;

    if (window.sessionStorage.getItem(UPDATING_TO_KEY) === remoteVersion) {
      return false;
    }
    window.sessionStorage.setItem(UPDATING_TO_KEY, remoteVersion);
    window.localStorage.setItem(JUST_UPDATED_KEY, remoteVersion);

    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // 캐시 정리 실패 시에도 강제 새로고침 진행
    }

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_u', remoteVersion);
    window.location.replace(nextUrl.toString());
    return true;
  } catch {
    return false;
  }
}
