import { describe, expect, it, vi } from 'vitest';
import { CODE_MASTER_SEED } from '../../data/seed';
import { GoogleSheetsRepository } from '../../repositories/GoogleSheetsRepository';

describe('GoogleSheetsRepository 어댑터 검증 (Mock Fetch)', () => {
  it('bootstrap 조회 시 코드마스터와 원장 목록을 정상 파싱한다', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        codeMaster: CODE_MASTER_SEED,
        entries: [
          {
            id: 'gs-1',
            year: 2027,
            month: 1,
            day: 5,
            code: 'A',
            deposit: 1000000,
            withdraw: 0,
            desc: '사본 테스트 입금',
            memo: '',
            sortKey: '0105A',
            transferGroupId: '',
          },
        ],
        pcMonthlyPlans: [],
      }),
    });

    const repo = new GoogleSheetsRepository(
      { webAppUrl: 'https://example.test/exec', pin: '0000' },
      mockFetch as unknown as typeof fetch,
    );

    const snapshot = await repo.loadAllSnapshot();
    expect(snapshot.codeMaster).toHaveLength(6);
    expect(snapshot.entries).toHaveLength(1);
    expect(snapshot.entries[0].desc).toBe('사본 테스트 입금');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('이체 등록 시 2줄 쌍 전표를 addEntries POST로 전송한다', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, entries: [] }),
    });

    const repo = new GoogleSheetsRepository(
      { webAppUrl: 'https://example.test/exec', pin: '0000' },
      mockFetch as unknown as typeof fetch,
    );

    const pair = await repo.addTransferPair({
      mode: 'transfer',
      year: 2027,
      month: 1,
      day: 10,
      code: 'A',
      fromCode: 'A',
      toCode: 'B',
      amount: 200000,
      desc: '사본 이체 테스트',
      memo: '',
    });

    expect(pair).toHaveLength(2);
    expect(pair[0].transferGroupId).toBe(pair[1].transferGroupId);
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.action).toBe('addEntries');
    expect(parsedBody.entries).toHaveLength(2);
  });

  it('Google 시트 모드에서는 실수 방지를 위해 resetToSeed 및 전체 덮어쓰기 importBackup을 차단한다', async () => {
    const mockFetch = vi.fn();
    const repo = new GoogleSheetsRepository(
      { webAppUrl: 'https://example.test/exec' },
      mockFetch as unknown as typeof fetch,
    );

    await expect(repo.resetToSeed()).rejects.toThrow();
    await expect(
      repo.importBackup({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        entries: [],
        pcMonthlyPlans: [],
      }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('여러 대기 작업을 batchSync로 한 번에 전송하고, 구버전 시트면 개별 요청으로 폴백한다', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: false, error: '지원하지 않는 POST action입니다.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, entries: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, entries: [] }),
      });

    const repo = new GoogleSheetsRepository(
      { webAppUrl: 'https://example.test/exec', pin: '0000' },
      mockFetch as unknown as typeof fetch,
    );

    await repo.flushBatch([
      {
        opId: 'op-1',
        type: 'addEntries',
        createdAt: 1,
        entries: [
          {
            id: 'gs-1',
            year: 2027,
            month: 1,
            day: 1,
            code: 'A',
            deposit: 10000,
            withdraw: 0,
            desc: '테스트1',
            memo: '',
            sortKey: '0101A',
            transferGroupId: '',
          },
        ],
      },
      {
        opId: 'op-2',
        type: 'deleteByGroupOrId',
        entryId: 'gs-old',
        transferGroupId: '',
        createdAt: 2,
      },
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(3);
    const firstBody = JSON.parse(String((mockFetch.mock.calls[0][1] as RequestInit).body));
    const secondBody = JSON.parse(String((mockFetch.mock.calls[1][1] as RequestInit).body));
    const thirdBody = JSON.parse(String((mockFetch.mock.calls[2][1] as RequestInit).body));
    expect(firstBody.action).toBe('batchSync');
    expect(secondBody.action).toBe('addEntries');
    expect(thirdBody.action).toBe('deleteByGroupOrId');
  });
});
