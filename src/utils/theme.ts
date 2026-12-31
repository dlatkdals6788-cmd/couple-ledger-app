export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'couple_ledger_theme_v1';
let memoryTheme: ThemeMode = 'light';

export function getSavedTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      memoryTheme = saved;
      return saved;
    }
  } catch {
    // 샌드박스 환경에서는 메모리 테마 사용
  }
  return memoryTheme;
}

export function saveTheme(theme: ThemeMode): void {
  memoryTheme = theme;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 샌드박스 환경 무시
  }
}

export function applyThemeToDocument(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}
