import { describe, expect, it } from 'vitest';
import { parseSupabaseShareLink } from '../../utils/supabaseConfig';

describe('parseSupabaseShareLink 카톡 공유 링크 파싱 검증', () => {
  it('정상 공유 링크 URL에서 Project URL과 Anon Key를 추출한다', () => {
    const url =
      'https://example.github.io/couple-ledger-app/?sbUrl=https%3A%2F%2Fdemo.supabase.co&sbKey=sb_publishable_1234567890';
    expect(parseSupabaseShareLink(url)).toEqual({
      projectUrl: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_1234567890',
    });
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
