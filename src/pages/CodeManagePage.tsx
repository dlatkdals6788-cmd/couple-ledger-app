import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type { CodeDetailItem, CodeGroupItem } from '../types/master';
import { handleEnterFocusNext } from '../utils/formKeyboard';

interface CodeManagePageProps {
  repository: SupabaseRepository | null;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

const EMPTY_GROUP: CodeGroupItem = {
  groupCode: '',
  groupName: '',
  description: '',
  attr1Label: '',
  attr2Label: '',
  attr3Label: '',
  attr4Label: '',
  refGroupCode: '',
  systemYn: false,
  active: true,
  sortOrder: 10,
};

function makeEmptyDetail(groupCode: string, refGroupCode: string, nextOrder: number): CodeDetailItem {
  return {
    groupCode,
    code: '',
    codeName: '',
    attr1: '',
    attr2: '',
    attr3: '',
    attr4: '',
    refGroupCode,
    refCode: '',
    memo: '',
    active: true,
    sortOrder: nextOrder,
  };
}

/**
 * PC 전용 공통코드 관리 화면
 * - 좌측: 코드 그룹 마스터 (tb_code_group) — 속성1~4 라벨 및 참조 그룹 정의
 * - 우측: 상세 코드 마스터 (tb_code_detail) — 속성값 입력 및 참조 코드 조합
 */
export function CodeManagePage({ repository, onNotify }: CodeManagePageProps) {
  const [groups, setGroups] = useState<CodeGroupItem[]>([]);
  const [details, setDetails] = useState<CodeDetailItem[]>([]);
  const [selectedGroupCode, setSelectedGroupCode] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [groupDraft, setGroupDraft] = useState<CodeGroupItem | null>(null);
  const [groupIsNew, setGroupIsNew] = useState(false);

  const [detailDraft, setDetailDraft] = useState<CodeDetailItem | null>(null);
  const [detailIsNew, setDetailIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!repository) return;
    setLoading(true);
    setLoadError('');
    try {
      const [gList, dList] = await Promise.all([
        repository.getCodeGroups(),
        repository.getCodeDetails(),
      ]);
      setGroups(gList);
      setDetails(dList);
      setSelectedGroupCode((prev) =>
        prev && gList.some((g) => g.groupCode === prev) ? prev : gList[0]?.groupCode ?? '',
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '공통코드 조회에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }, [repository]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.groupCode === selectedGroupCode) ?? null,
    [groups, selectedGroupCode],
  );

  const groupDetails = useMemo(
    () =>
      details
        .filter((d) => d.groupCode === selectedGroupCode)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)),
    [details, selectedGroupCode],
  );

  const refOptions = useMemo(() => {
    if (!selectedGroup?.refGroupCode) return [];
    return details
      .filter((d) => d.groupCode === selectedGroup.refGroupCode && d.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  }, [details, selectedGroup]);

  if (!repository) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] p-6 text-sm text-[#636366] dark:text-[#98989d]">
          코드관리는 <strong>Supabase DB 로그인 연결</strong> 후 PC 화면에서 사용할 수 있습니다.
          <br />
          왼쪽 메뉴의 <strong>설정</strong>에서 먼저 Supabase DB에 연결해 주세요.
        </div>
      </div>
    );
  }

  const handleSaveGroup = async () => {
    if (!groupDraft) return;
    setSaving(true);
    try {
      await repository.saveCodeGroup(groupDraft);
      const code = groupDraft.groupCode.trim().toUpperCase();
      setGroupDraft(null);
      await loadAll();
      setSelectedGroupCode(code);
      onNotify(`코드 그룹 [${code}] 저장 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '그룹 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroup = async (g: CodeGroupItem) => {
    if (g.systemYn) {
      onNotify('시스템 기본 그룹은 삭제할 수 없습니다. 사용 여부(N)로 전환해 주세요.', 'err');
      return;
    }
    if (!window.confirm(`[${g.groupCode}] ${g.groupName} 그룹과 하위 코드를 삭제할까요?`)) {
      return;
    }
    setSaving(true);
    try {
      await repository.deleteCodeGroup(g.groupCode);
      setGroupDraft(null);
      await loadAll();
      onNotify(`코드 그룹 [${g.groupCode}] 삭제 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '그룹 삭제 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDetail = async () => {
    if (!detailDraft) return;
    setSaving(true);
    try {
      await repository.saveCodeDetail(detailDraft);
      setDetailDraft(null);
      await loadAll();
      onNotify(`상세 코드 [${detailDraft.code.trim().toUpperCase()}] 저장 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '상세 코드 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDetail = async (d: CodeDetailItem) => {
    if (!window.confirm(`[${d.groupCode} / ${d.code}] ${d.codeName} 항목을 삭제할까요?`)) {
      return;
    }
    setSaving(true);
    try {
      await repository.deleteCodeDetail(d.groupCode, d.code);
      setDetailDraft(null);
      await loadAll();
      onNotify(`상세 코드 [${d.code}] 삭제 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '상세 코드 삭제 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 space-y-4 text-xs">
      {/* 상단 제목 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#d1d1d6] dark:border-[#38383a]">
        <div>
          <h2 className="text-base font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">공통코드 관리</h2>
          <p className="text-xs text-[#636366] dark:text-[#98989d] mt-0.5">
            코드 그룹별 속성 라벨(속성1~4)과 참조 그룹을 정의하고, 상세 코드 조합을 관리합니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="px-3 py-1.5 rounded-md border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] text-[#1c1c1e] dark:text-[#f2f2f7] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            새로고침
          </button>
          <button
            type="button"
            onClick={() => {
              setGroupIsNew(true);
              setGroupDraft({ ...EMPTY_GROUP, sortOrder: groups.length + 1 });
            }}
            className="px-3 py-1.5 rounded-md bg-[#007aff] dark:bg-[#0a84ff] text-white font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            코드 그룹 추가
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-lg border border-[#ff3b30]/40 bg-[#fff5f5] dark:bg-[#ff453a]/10 px-4 py-3 text-[#c93400] dark:text-[#ff6961]">
          {loadError}
        </div>
      )}

      {/* 좌측: 그룹 목록 / 우측: 상세 코드 */}
      <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4 items-start">
        {/* 그룹 목록 */}
        <section className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#f7f7f5] dark:bg-[#202020] border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex items-center justify-between font-medium text-[#37352f] dark:text-[#e6e6e4]">
            <span>코드 그룹 (TB_COMM_CODE_MST)</span>
            <span className="text-[#787774] dark:text-[#9b9a97]">{groups.length}건</span>
          </div>
          <div className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
            {groups.map((g) => {
              const selected = g.groupCode === selectedGroupCode;
              const cnt = details.filter((d) => d.groupCode === g.groupCode).length;
              return (
                <div
                  key={g.groupCode}
                  onClick={() => {
                    setSelectedGroupCode(g.groupCode);
                    setDetailDraft(null);
                  }}
                  className={`px-3.5 py-2.5 cursor-pointer transition ${
                    selected
                      ? 'bg-[#e5f1ff] dark:bg-[#0a84ff]/20'
                      : 'hover:bg-[#f9f9fb] dark:hover:bg-[#2c2c2e]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] flex items-center gap-1.5">
                        <span>{g.groupCode}</span>
                        {!g.active && (
                          <span className="text-[11px] text-[#8e8e93]">(미사용)</span>
                        )}
                      </div>
                      <div className="text-[#3a3a3c] dark:text-[#d1d1d6] mt-0.5 truncate">
                        {g.groupName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-[#636366] dark:text-[#98989d] tabular-nums">
                        {cnt}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGroupIsNew(false);
                          setGroupDraft({ ...g });
                        }}
                        className="px-1.5 py-0.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] text-[11px] cursor-pointer"
                      >
                        설정
                      </button>
                    </div>
                  </div>
                  {g.refGroupCode && (
                    <div className="text-[11px] text-[#636366] dark:text-[#98989d] mt-1 font-mono">
                      참조 그룹 → {g.refGroupCode}
                    </div>
                  )}
                </div>
              );
            })}
            {groups.length === 0 && !loading && (
              <div className="px-4 py-8 text-center text-[#8e8e93]">등록된 코드 그룹이 없습니다.</div>
            )}
          </div>
        </section>

        {/* 우측: 선택된 그룹 상세 코드 */}
        <section className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] overflow-hidden min-w-0">
          <div className="px-4 py-2.5 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#d1d1d6] dark:border-[#38383a] flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-medium text-[#37352f] dark:text-[#e6e6e4]">
                {selectedGroup
                  ? `${selectedGroup.groupName} (${selectedGroup.groupCode}) 상세 코드`
                  : '상세 코드 (TB_COMM_CODE_DTL)'}
              </span>
              {selectedGroup?.description && (
                <span className="ml-2 text-[#636366] dark:text-[#98989d]">
                  — {selectedGroup.description}
                </span>
              )}
            </div>
            {selectedGroup && (
              <button
                type="button"
                onClick={() => {
                  setDetailIsNew(true);
                  setDetailDraft(
                    makeEmptyDetail(
                      selectedGroup.groupCode,
                      selectedGroup.refGroupCode,
                      groupDetails.length + 1,
                    ),
                  );
                }}
                className="px-2.5 py-1 rounded-md bg-[#1c1c1e] dark:bg-[#f2f2f7] text-white dark:text-[#1c1c1e] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                상세 코드 추가
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse">
              <thead>
                <tr className="border-b border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]/50 text-[#636366] dark:text-[#98989d] text-left">
                  <th className="px-3 py-2 font-medium">코드</th>
                  <th className="px-3 py-2 font-medium">코드명</th>
                  <th className="px-3 py-2 font-medium">
                    {selectedGroup?.attr1Label || '속성1'}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {selectedGroup?.attr2Label || '속성2'}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {selectedGroup?.refGroupCode
                      ? `참조(${selectedGroup.refGroupCode})`
                      : '참조코드'}
                  </th>
                  <th className="px-3 py-2 font-medium text-center">정렬</th>
                  <th className="px-3 py-2 font-medium text-center">사용</th>
                  <th className="px-3 py-2 font-medium text-center">작업</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                {groupDetails.map((d) => (
                  <tr
                    key={`${d.groupCode}-${d.code}`}
                    className={!d.active ? 'text-[#8e8e93]' : ''}
                  >
                    <td className="px-3 py-2 font-mono font-semibold">{d.code}</td>
                    <td className="px-3 py-2 font-medium">{d.codeName}</td>
                    <td className="px-3 py-2">{d.attr1 || '-'}</td>
                    <td className="px-3 py-2">{d.attr2 || '-'}</td>
                    <td className="px-3 py-2 font-mono">
                      {d.refCode ? `${d.refCode}` : '-'}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">{d.sortOrder}</td>
                    <td className="px-3 py-2 text-center">{d.active ? 'Y' : 'N'}</td>
                    <td className="px-3 py-2 text-center whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailIsNew(false);
                          setDetailDraft({ ...d });
                        }}
                        className="text-[#007aff] dark:text-[#409cff] font-medium cursor-pointer"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDetail(d)}
                        className="text-[#ff3b30] dark:text-[#ff453a] cursor-pointer"
                      >
                        삭제
                      </button>
                    </td>
                  </tr>
                ))}
                {groupDetails.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#8e8e93]">
                      등록된 상세 코드가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 그룹 편집 패널 */}
      {groupDraft && (
        <div
          onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
          className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-[#e8e8e5] dark:border-[#2f2f2f] pb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {groupIsNew ? '새 코드 그룹 등록' : `코드 그룹 설정 (${groupDraft.groupCode})`}
              </span>
              <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
            </div>
            <button
              type="button"
              onClick={() => setGroupDraft(null)}
              className="text-[#636366] dark:text-[#98989d] cursor-pointer"
            >
              닫기
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">그룹 코드 (영문 대문자)</span>
              <input
                type="text"
                disabled={!groupIsNew}
                value={groupDraft.groupCode}
                onChange={(e) =>
                  setGroupDraft({ ...groupDraft, groupCode: e.target.value.toUpperCase() })
                }
                placeholder="예: CARD_TYPE"
                className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">그룹명</span>
              <input
                type="text"
                value={groupDraft.groupName}
                onChange={(e) => setGroupDraft({ ...groupDraft, groupName: e.target.value })}
                placeholder="예: 카드 종류"
                className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">참조 그룹 (선택)</span>
              <select
                value={groupDraft.refGroupCode}
                onChange={(e) => setGroupDraft({ ...groupDraft, refGroupCode: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
              >
                <option value="">없음</option>
                {groups
                  .filter((g) => g.groupCode !== groupDraft.groupCode)
                  .map((g) => (
                    <option key={g.groupCode} value={g.groupCode}>
                      {g.groupCode} ({g.groupName})
                    </option>
                  ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">정렬 / 사용</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={groupDraft.sortOrder}
                  onChange={(e) =>
                    setGroupDraft({ ...groupDraft, sortOrder: Number(e.target.value) || 1 })
                  }
                  className="w-20 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] tabular-nums"
                />
                <select
                  value={groupDraft.active ? 'Y' : 'N'}
                  onChange={(e) =>
                    setGroupDraft({ ...groupDraft, active: e.target.value === 'Y' })
                  }
                  className="flex-1 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  <option value="Y">사용(Y)</option>
                  <option value="N">미사용(N)</option>
                </select>
              </div>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {(['attr1Label', 'attr2Label', 'attr3Label', 'attr4Label'] as const).map((k, idx) => (
              <label key={k} className="space-y-1">
                <span className="text-[#636366] dark:text-[#98989d]">속성{idx + 1} 라벨</span>
                <input
                  type="text"
                  value={groupDraft[k]}
                  onChange={(e) => setGroupDraft({ ...groupDraft, [k]: e.target.value })}
                  placeholder={`예: 속성${idx + 1} 이름`}
                  className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
              </label>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-[#636366] dark:text-[#98989d]">설명</span>
            <input
              type="text"
              value={groupDraft.description}
              onChange={(e) => setGroupDraft({ ...groupDraft, description: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
            />
          </label>
          <div className="flex justify-between items-center pt-1">
            {!groupIsNew && !groupDraft.systemYn ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteGroup(groupDraft)}
                className="px-3 py-1.5 rounded border border-[#ff3b30]/40 text-[#ff3b30] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                그룹 삭제
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGroupDraft(null)}
                className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                data-enter-save="true"
                disabled={saving}
                onClick={() => void handleSaveGroup()}
                className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 상세 코드 편집 패널 */}
      {detailDraft && selectedGroup && (
        <div
          onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
          className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-[#e8e8e5] dark:border-[#2f2f2f] pb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                {detailIsNew
                  ? `[${selectedGroup.groupCode}] 새 상세 코드 등록`
                  : `[${selectedGroup.groupCode} / ${detailDraft.code}] 수정`}
              </span>
              <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
            </div>
            <button
              type="button"
              onClick={() => setDetailDraft(null)}
              className="text-[#636366] dark:text-[#98989d] cursor-pointer"
            >
              닫기
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">상세 코드</span>
              <input
                type="text"
                disabled={!detailIsNew}
                value={detailDraft.code}
                onChange={(e) =>
                  setDetailDraft({ ...detailDraft, code: e.target.value.toUpperCase() })
                }
                placeholder="예: EXTRA"
                className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">코드명</span>
              <input
                type="text"
                value={detailDraft.codeName}
                onChange={(e) => setDetailDraft({ ...detailDraft, codeName: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">
                {selectedGroup.refGroupCode ? `참조 (${selectedGroup.refGroupCode})` : '참조 코드'}
              </span>
              {selectedGroup.refGroupCode ? (
                <select
                  value={detailDraft.refCode}
                  onChange={(e) =>
                    setDetailDraft({
                      ...detailDraft,
                      refGroupCode: selectedGroup.refGroupCode,
                      refCode: e.target.value,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  <option value="">선택 안 함</option>
                  {refOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.code} · {opt.codeName}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={detailDraft.refCode}
                  onChange={(e) => setDetailDraft({ ...detailDraft, refCode: e.target.value })}
                  placeholder="직접 입력 (선택)"
                  className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
              )}
            </label>
            <label className="space-y-1">
              <span className="text-[#636366] dark:text-[#98989d]">정렬 / 사용</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={detailDraft.sortOrder}
                  onChange={(e) =>
                    setDetailDraft({ ...detailDraft, sortOrder: Number(e.target.value) || 1 })
                  }
                  className="w-20 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] tabular-nums"
                />
                <select
                  value={detailDraft.active ? 'Y' : 'N'}
                  onChange={(e) =>
                    setDetailDraft({ ...detailDraft, active: e.target.value === 'Y' })
                  }
                  className="flex-1 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  <option value="Y">Y</option>
                  <option value="N">N</option>
                </select>
              </div>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {(['attr1', 'attr2', 'attr3', 'attr4'] as const).map((field, idx) => {
              const labelKey = `attr${idx + 1}Label` as keyof CodeGroupItem;
              const label = String(selectedGroup[labelKey] || `속성${idx + 1}`);
              return (
                <label key={field} className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">{label}</span>
                  <input
                    type="text"
                    value={detailDraft[field]}
                    onChange={(e) => setDetailDraft({ ...detailDraft, [field]: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  />
                </label>
              );
            })}
          </div>
          <label className="block space-y-1">
            <span className="text-[#636366] dark:text-[#98989d]">메모</span>
            <input
              type="text"
              value={detailDraft.memo}
              onChange={(e) => setDetailDraft({ ...detailDraft, memo: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDetailDraft(null)}
              className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              data-enter-save="true"
              disabled={saving}
              onClick={() => void handleSaveDetail()}
              className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              저장
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
