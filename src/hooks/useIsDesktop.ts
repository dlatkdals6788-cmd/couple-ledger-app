import { useEffect, useState } from 'react';

/**
 * 데스크톱 화면 여부 판정 훅 (기본 768px = Tailwind md 브레이크포인트)
 * - Node/Vitest 환경에서는 안전하게 false 반환
 */
export function useIsDesktop(breakpoint = 768): boolean {
  const query = `(min-width: ${breakpoint}px)`;
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(query);
    setIsDesktop(mql.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    // 구형 Safari 호환 폴백
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, [query]);

  return isDesktop;
}
