import { beforeEach, describe, expect, it } from 'vitest';
import { CODE_MASTER_SEED } from '../../data/seed';
import { parseAndValidateBackupJson } from '../backup';
import { calculateAccountBalanceUpTo } from '../calculations';
import { LocalStorageRepository } from '../../repositories/LocalStorageRepository';

function createMemoryWindowLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

describe('LocalStorageRepository 및 JSON 백업/복원 검증', () => {
  beforeEach(() => {
    createMemoryWindowLocalStorage();
  });

  it('단일 입출금 추가 -> 수정 -> 삭제가 통장 잔액에 정확히 반영된다', async () => {
    const repo = new LocalStorageRepository();
    const initial = await repo.getEntries();
    const baseC = calculateAccountBalanceUpTo(initial, 'C', 2027, 1);

    const created = await repo.addEntry({
      mode: 'withdraw',
      year: 2027,
      month: 1,
      day: 28,
      code: 'C',
      fromCode: 'A',
      toCode: 'B',
      amount: 15000,
      desc: '검증 테스트 출금',
      memo: '3단계',
    });

    let current = await repo.getEntries();
    expect(calculateAccountBalanceUpTo(current, 'C', 2027, 1)).toBe(baseC - 15000);

    current = await repo.updateEntry(created.id, {
      mode: 'withdraw',
      year: 2027,
      month: 1,
      day: 28,
      code: 'C',
      fromCode: 'A',
      toCode: 'B',
      amount: 25000,
      desc: '검증 테스트 수정',
      memo: '',
    });
    expect(calculateAccountBalanceUpTo(current, 'C', 2027, 1)).toBe(baseC - 25000);

    current = await repo.deleteEntry(created.id);
    expect(calculateAccountBalanceUpTo(current, 'C', 2027, 1)).toBe(baseC);
  });

  it('내부 이체는 2줄을 생성·수정·동시 삭제해 통장 합계 정합성을 유지한다', async () => {
    const repo = new LocalStorageRepository();
    const beforeAll = await repo.getEntries();
    const totalBefore = CODE_MASTER_SEED.reduce(
      (sum, c) => sum + calculateAccountBalanceUpTo(beforeAll, c.code, 2027, 1),
      0,
    );

    const [outRow] = await repo.addTransferPair({
      mode: 'transfer',
      year: 2027,
      month: 1,
      day: 29,
      code: 'A',
      fromCode: 'A',
      toCode: 'E',
      amount: 300000,
      desc: '추가 적금 이체 테스트',
      memo: '',
    });

    let current = await repo.getEntries();
    expect(current).toHaveLength(beforeAll.length + 2);
    const totalAfterAdd = CODE_MASTER_SEED.reduce(
      (sum, c) => sum + calculateAccountBalanceUpTo(current, c.code, 2027, 1),
      0,
    );
    expect(totalAfterAdd).toBe(totalBefore);

    current = await repo.updateTransferPair(outRow.transferGroupId, {
      mode: 'transfer',
      year: 2027,
      month: 1,
      day: 29,
      code: 'A',
      fromCode: 'A',
      toCode: 'F',
      amount: 500000,
      desc: '투자로 이체 수정',
      memo: '',
    });
    expect(current).toHaveLength(beforeAll.length + 2);

    const modifiedRow = current.find((e) => e.transferGroupId === outRow.transferGroupId)!;
    current = await repo.deleteEntry(modifiedRow.id);
    expect(current).toHaveLength(beforeAll.length);
  });

  it('JSON 백업 내보내기 후 초기화하고 복원하면 기존 데이터가 100% 되살아난다', async () => {
    const repo = new LocalStorageRepository();
    await repo.addEntry({
      mode: 'deposit',
      year: 2027,
      month: 1,
      day: 30,
      code: 'A',
      fromCode: 'A',
      toCode: 'B',
      amount: 777000,
      desc: '백업 복원 검증용 입금',
      memo: '',
    });

    const backup = await repo.exportBackup();
    const rawJson = JSON.stringify(backup);

    await repo.resetToSeed();
    const afterReset = await repo.getEntries();
    expect(afterReset.some((e) => e.desc === '백업 복원 검증용 입금')).toBe(false);

    const validated = parseAndValidateBackupJson(rawJson);
    await repo.importBackup(validated);
    const restored = await repo.getEntries();
    expect(restored.some((e) => e.desc === '백업 복원 검증용 입금' && e.deposit === 777000)).toBe(true);
  });

  it('손상되거나 스키마가 다른 JSON 백업 파일은 명확한 오류를 던진다', () => {
    expect(() => parseAndValidateBackupJson('{not-json')).toThrow();
    expect(() => parseAndValidateBackupJson('{"schemaVersion":99,"entries":[]}')).toThrow();
  });
});
