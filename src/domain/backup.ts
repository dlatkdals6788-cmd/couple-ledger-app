import type { JournalEntry, LedgerBackupPayload } from '../types/ledger';
import { generateSortKey } from './sortKey';

/**
 * JSON 백업 파일을 안전하게 파싱하고 스키마를 검증·정규화합니다.
 */
export function parseAndValidateBackupJson(rawText: string): LedgerBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON 형식이 올바르지 않습니다.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('백업 파일 최상위 구조가 올바르지 않습니다.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || !Array.isArray(obj.entries)) {
    throw new Error('지원하지 않는 백업 버전이거나 거래 목록이 없습니다.');
  }

  const normalizedEntries: JournalEntry[] = obj.entries.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`${idx + 1}번째 거래 형식이 올바르지 않습니다.`);
    }
    const r = item as Record<string, unknown>;
    const year = Number(r.year);
    const month = Number(r.month);
    const day = Number(r.day);
    const code = String(r.code ?? '').trim();
    const deposit = Math.max(0, Math.round(Number(r.deposit) || 0));
    const withdraw = Math.max(0, Math.round(Number(r.withdraw) || 0));
    const desc = String(r.desc ?? '').trim();

    if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31 || !code) {
      throw new Error(`${idx + 1}번째 거래에 필수 항목(날짜/코드)이 누락되었습니다.`);
    }

    return {
      id: String(r.id ?? `restored-${idx}`),
      year,
      month,
      day,
      code,
      deposit,
      withdraw,
      desc,
      memo: String(r.memo ?? ''),
      sortKey: String(r.sortKey || generateSortKey(month, day, code)),
      transferGroupId: String(r.transferGroupId ?? ''),
    };
  });

  const normalizedOpenings = Array.isArray(obj.openingBalances)
    ? obj.openingBalances
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o) => ({
          year: Number(o.year) || 2025,
          month: Math.min(12, Math.max(1, Number(o.month) || 1)),
          code: String(o.code ?? '').trim(),
          amount: Math.round(Number(o.amount) || 0),
        }))
        .filter((o) => Boolean(o.code))
    : undefined;

  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    entries: normalizedEntries,
    pcMonthlyPlans: Array.isArray(obj.pcMonthlyPlans) ? obj.pcMonthlyPlans : [],
    openingBalances: normalizedOpenings,
  };
}
