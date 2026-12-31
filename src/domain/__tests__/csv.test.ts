import { describe, expect, it } from 'vitest';
import { CODE_MASTER_SEED, createSeedEntries } from '../../data/seed';
import { exportEntriesToCsv, importEntriesFromCsv } from '../csv';

describe('CSV 내보내기/불러오기 (2025 6열 및 2026/2027 9열 호환)', () => {
  it('2027 9열 CSV 내보내기 후 다시 불러오면 동일한 항목이 복원된다', () => {
    const entries = createSeedEntries().filter((e) => e.year === 2027 && e.month === 1);
    const csv = exportEntriesToCsv(entries, CODE_MASTER_SEED, 2027);
    const imported = importEntriesFromCsv(csv, CODE_MASTER_SEED, 2027);

    expect(imported).toHaveLength(entries.length);
    expect(imported[0].code).toBe(entries[0].code);
    expect(imported[0].deposit).toBe(entries[0].deposit);
    expect(imported[0].sortKey).toBe(entries[0].sortKey);
  });

  it('2025사용일지 6컬럼(유형,년월,일,입금,출금,내역) 형식도 정상 파싱한다', () => {
    const csv2025 = [
      '유형,년월,일,입금,출금,내역',
      '비상금,2025-11,10,"1,000,000",0,샘플 비상금 입금',
      '생활비현금,2025-11,15,0,"45,000",테스트 장보기',
    ].join('\n');

    const imported = importEntriesFromCsv(csv2025, CODE_MASTER_SEED, 2025);
    expect(imported).toHaveLength(2);
    expect(imported[0]).toMatchObject({
      year: 2025,
      month: 11,
      day: 10,
      code: 'D',
      deposit: 1000000,
      withdraw: 0,
      sortKey: '1110D',
    });
    expect(imported[1]).toMatchObject({
      year: 2025,
      month: 11,
      day: 15,
      code: 'C',
      deposit: 0,
      withdraw: 45000,
      sortKey: '1115C',
    });
  });
});
