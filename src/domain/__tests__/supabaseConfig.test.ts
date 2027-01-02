import { describe, expect, it } from 'vitest';
import {
  buildSupabaseShareLink,
  loadInitialSupabaseConnectionForEnv,
  markPcSessionUnlocked,
  parseSupabaseShareLink,
  PC_SESSION_UNLOCKED_KEY,
  saveSupabaseConnection,
} from '../../utils/supabaseConfig';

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

describe('parseSupabaseShareLink 카톡 공유 링크 · PC 즐겨찾기 파싱 검증', () => {
  it('정상 공유 링크 URL에서 Project URL과 Anon Key를 추출한다', () => {
    const url =
      'https://example.github.io/couple-ledger-app/?sbUrl=https%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_1234567890';
    expect(parseSupabaseShareLink(url)).toEqual({
      projectUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_1234567890',
    });
  });

  it('PC 즐겨찾기 링크에 sbEmail이 있으면 함께 추출한다 (비밀번호 미포함)', () => {
    const url =
      'https://example.github.io/couple-ledger-app/?sbUrl=https%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_1234567890&sbEmail=user%40example.com';
    expect(parseSupabaseShareLink(url)).toEqual({
      projectUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_1234567890',
      userEmail: 'user@example.com',
    });
  });

  it('buildSupabaseShareLink: email 전달 시에만 sbEmail을 포함한다', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: { origin: 'https://example.github.io', pathname: '/couple-ledger-app/' },
    };
    try {
      const spouseUrl = buildSupabaseShareLink('https://demo.supabase.co', 'sb_publishable_1234567890');
      expect(spouseUrl).not.toContain('sbEmail=');

      const bookmarkUrl = buildSupabaseShareLink(
        'https://demo.supabase.co',
        'sb_publishable_1234567890',
        'user@example.com',
      );
      expect(bookmarkUrl).toContain('sbEmail=user%40example.com');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('앞뒤 한국어 안내 문구가 섞인 카톡 메시지에서도 링크를 추출한다', () => {
    const msg =
      '여보 부부가계부 링크야! https://example.github.io/app/?sbUrl=https%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_abcdefghij 열어봐~';
    expect(parseSupabaseShareLink(msg)).toEqual({
      projectUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_abcdefghij',
    });
  });

  it('쿼리 문자열만 단독으로 붙여넣어도 정상 파싱한다', () => {
    expect(
      parseSupabaseShareLink('?sbUrl=https%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_9999999999'),
    ).toEqual({
      projectUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_9999999999',
    });
  });

  it('https가 아니거나 키가 누락된 잘못된 입력은 null을 반환한다', () => {
    expect(
      parseSupabaseShareLink('https://example.com/?sbUrl=http%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_1234567890'),
    ).toBeNull();
    expect(
      parseSupabaseShareLink('https://example.com/?sbUrl=https%3A%2F%2Fdemo.supabase.co'),
    ).toBeNull();
    expect(parseSupabaseShareLink('그냥 아무 텍스트')).toBeNull();
    expect(parseSupabaseShareLink('')).toBeNull();
  });
});

describe('PC 재시작 비밀번호 재입력 잠금 (supabaseConfig)', () => {
  it('sessionOnly=true 저장 시 sessionStorage에 활성 상태, localStorage에 비활성 프로필(enabled=false)을 기억한다', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const localStorage = makeStorage();
    const sessionStorage = makeStorage();
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1280,
      navigator: { userAgent: 'Mozilla/5.0' },
      matchMedia: () => ({ matches: false }),
      localStorage,
      sessionStorage,
    };
    try {
      saveSupabaseConnection({
        enabled: true,
        projectUrl: 'https://demo.supabase.co',
        anonKey: 'sb_publishable_1234567890',
        userEmail: 'test@gmail.com',
        sessionOnly: true,
        lastSyncedAt: '12:00:00',
      });
      const sess = JSON.parse(sessionStorage.getItem('couple_ledger_supabase_config_v1') ?? '{}');
      const loc = JSON.parse(localStorage.getItem('couple_ledger_supabase_config_v1') ?? '{}');
      expect(sess.enabled).toBe(true);
      expect(loc.enabled).toBe(false);
      expect(loc.userEmail).toBe('test@gmail.com');
      expect(loc.projectUrl).toBe('https://demo.supabase.co');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('PC 웹에서 sessionStorage가 비어 있으면(컴퓨터·브라우저 재시작) 비밀번호 팝업이 필요하고 기존 로컬 토큰을 삭제한다', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const localStorage = makeStorage();
    const sessionStorage = makeStorage();
    localStorage.setItem(
      'couple_ledger_supabase_config_v1',
      JSON.stringify({
        enabled: true,
        projectUrl: 'https://demo.supabase.co',
        anonKey: 'sb_publishable_1234567890',
        userEmail: 'test@gmail.com',
        sessionOnly: false,
        lastSyncedAt: '12:00:00',
      }),
    );
    localStorage.setItem('couple-ledger-sb-auth-local', '{"access_token":"old"}');
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1280,
      navigator: { userAgent: 'Mozilla/5.0' },
      matchMedia: () => ({ matches: false }),
      localStorage,
      sessionStorage,
    };
    try {
      const boot = loadInitialSupabaseConnectionForEnv();
      expect(boot.config.enabled).toBe(false);
      expect(boot.config.sessionOnly).toBe(true);
      expect(boot.config.userEmail).toBe('test@gmail.com');
      expect(boot.needsPcPasswordUnlock).toBe(true);
      expect(localStorage.getItem('couple-ledger-sb-auth-local')).toBeNull();

      // 동일 세션에서 잠금 해제 후에는 유지됨
      markPcSessionUnlocked();
      expect(sessionStorage.getItem(PC_SESSION_UNLOCKED_KEY)).toBe('1');
      saveSupabaseConnection({ ...boot.config, enabled: true, sessionOnly: true });
      const unlockedBoot = loadInitialSupabaseConnectionForEnv();
      expect(unlockedBoot.config.enabled).toBe(true);
      expect(unlockedBoot.needsPcPasswordUnlock).toBe(false);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('모바일(390px) 환경에서는 기존 로그인 유지 상태를 그대로 보존한다', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const localStorage = makeStorage();
    const sessionStorage = makeStorage();
    localStorage.setItem(
      'couple_ledger_supabase_config_v1',
      JSON.stringify({
        enabled: true,
        projectUrl: 'https://demo.supabase.co',
        anonKey: 'sb_publishable_1234567890',
        userEmail: 'test@gmail.com',
        sessionOnly: false,
        lastSyncedAt: '12:00:00',
      }),
    );
    (globalThis as { window?: unknown }).window = {
      innerWidth: 390,
      navigator: { userAgent: 'Mozilla/5.0 (iPhone)' },
      matchMedia: () => ({ matches: false }),
      localStorage,
      sessionStorage,
    };
    try {
      const boot = loadInitialSupabaseConnectionForEnv();
      expect(boot.config.enabled).toBe(true);
      expect(boot.needsPcPasswordUnlock).toBe(false);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
