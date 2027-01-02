import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Plus, RefreshCw, Save, Unlock } from 'lucide-react';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type { AccountGroup, CodeMasterItem, OpeningBalanceItem } from '../types/ledger';
import {
  getActiveCodes,
  resolveCodeName,
  type CodeDetailItem,
  type FixedExpenseItem,
  type PlanItemMaster,
} from '../types/master';
import { handleEnterFocusNext } from '../utils/formKeyboard';
import { formatNumber, pad2 } from '../utils/format';

interface MasterDataPageProps {
  repository: SupabaseRepository | null;
  codeMaster: readonly CodeMasterItem[];
  openingBalances: readonly OpeningBalanceItem[];
  onRefreshLedger: () => Promise<void>;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

type MasterTab = 'account' | 'opening' | 'planItem' | 'fixedItem';

/**
 * PC 전용 기준정보 관리 화면 (독립 마스터 테이블 4종 + 공통코드 드롭다운 참조)
 * - 통장 · 자산 (TB_ACCT_MST)
 * - 기초잔액 (TB_ACCT_OPEN_INFO — 기본 읽기 전용 잠금)
 * - 월정산 항목 (TB_PLAN_ITEM_MST — 모바일 통계 노출 구분/유효기간/계산기 사용 여부)
 * - 고정지출 기본 항목 (TB_FIXED_EXP_MST)
 */
export function MasterDataPage({
  repository,
  codeMaster,
  openingBalances,
  onRefreshLedger,
  onNotify,
}: MasterDataPageProps) {
  const [subTab, setSubTab] = useState<MasterTab>('account');
  const [openingUnlocked, setOpeningUnlocked] = useState(false);
  const [codeDetails, setCodeDetails] = useState<CodeDetailItem[]>([]);
  const [planItems, setPlanItems] = useState<PlanItemMaster[]>([]);
  const [fixedItems, setFixedItems] = useState<FixedExpenseItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  // 각 탭별 편집 초안
  const [accountDraft, setAccountDraft] = useState<CodeMasterItem | null>(null);
  const [openingDraft, setOpeningDraft] = useState<(OpeningBalanceItem & { note: string }) | null>(null);
  const [planDraft, setPlanDraft] = useState<PlanItemMaster | null>(null);
  const [fixedDraft, setFixedDraft] = useState<FixedExpenseItem | null>(null);

  const loadMasters = useCallback(async () => {
    if (!repository) return;
    setLoading(true);
    setLoadError('');
    try {
      const [details, plans, fixed] = await Promise.all([
        repository.getCodeDetails(),
        repository.getPlanItemMasters(),
        repository.getFixedExpenseItems(),
      ]);
      setCodeDetails(details);
      setPlanItems(plans);
      setFixedItems(fixed);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '기준정보 조회 실패');
    } finally {
      setLoading(false);
    }
  }, [repository]);

  useEffect(() => {
    void loadMasters();
  }, [loadMasters]);

  const ownerCodes = useMemo(() => getActiveCodes(codeDetails, 'PLAN_OWNER'), [codeDetails]);
  const signCodes = useMemo(() => getActiveCodes(codeDetails, 'SIGN_TYPE'), [codeDetails]);
  const mobileGroupCodes = useMemo(() => getActiveCodes(codeDetails, 'MOBILE_GROUP'), [codeDetails]);
  const calcTypeCodes = useMemo(() => getActiveCodes(codeDetails, 'CALC_TYPE'), [codeDetails]);
  const accountGroupCodes = useMemo(() => getActiveCodes(codeDetails, 'ACCOUNT_GROUP'), [codeDetails]);
  const fixedCatCodes = useMemo(() => getActiveCodes(codeDetails, 'FIXED_CAT'), [codeDetails]);

  const calcLinkedPlanItems = useMemo(
    () => planItems.filter((p) => p.calcTypeCode !== 'NONE' && p.active),
    [planItems],
  );

  if (!repository) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] p-6 text-sm text-[#636366] dark:text-[#98989d]">
          기준정보관리는 <strong>Supabase DB 로그인 연결</strong> 후 PC 화면에서 사용할 수 있습니다.
          <br />
          왼쪽 메뉴의 <strong>설정</strong>에서 먼저 Supabase DB에 연결해 주세요.
        </div>
      </div>
    );
  }

  const handleSaveAccount = async () => {
    if (!accountDraft) return;
    setSaving(true);
    try {
      await repository.saveAccountMaster(accountDraft);
      setAccountDraft(null);
      await onRefreshLedger();
      onNotify(`통장 [${accountDraft.code.trim().toUpperCase()}] 저장 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '통장 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOpening = async () => {
    if (!openingDraft) return;
    setSaving(true);
    try {
      await repository.saveOpeningBalance(openingDraft);
      setOpeningDraft(null);
      await onRefreshLedger();
      onNotify('기초잔액 저장 완료');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '기초잔액 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOpening = async (o: OpeningBalanceItem) => {
    if (!window.confirm(`${o.code} (${o.year}-${pad2(o.month)}) 기초잔액을 삭제할까요?`)) return;
    setSaving(true);
    try {
      await repository.deleteOpeningBalance(o.code, o.year, o.month);
      await onRefreshLedger();
      onNotify('기초잔액 삭제 완료');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '기초잔액 삭제 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePlanItem = async () => {
    if (!planDraft) return;
    setSaving(true);
    try {
      await repository.savePlanItemMaster(planDraft);
      setPlanDraft(null);
      await loadMasters();
      onNotify(`월정산 항목 [${planDraft.itemCode.trim().toUpperCase()}] 저장 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '월정산 항목 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlanItem = async (p: PlanItemMaster) => {
    if (!window.confirm(`[${p.itemCode}] ${p.itemName} 항목을 삭제할까요?`)) return;
    setSaving(true);
    try {
      await repository.deletePlanItemMaster(p.itemCode);
      setPlanDraft(null);
      await loadMasters();
      onNotify(`월정산 항목 [${p.itemCode}] 삭제 완료`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '월정산 항목 삭제 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFixedItem = async () => {
    if (!fixedDraft) return;
    setSaving(true);
    try {
      await repository.saveFixedExpenseItem(fixedDraft);
      setFixedDraft(null);
      await loadMasters();
      onNotify('고정지출 세부 항목 저장 완료');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '고정지출 항목 저장 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFixedItem = async (f: FixedExpenseItem) => {
    if (!f.id) return;
    if (!window.confirm(`[${f.subItemName}] 세부 항목을 삭제할까요?`)) return;
    setSaving(true);
    try {
      await repository.deleteFixedExpenseItem(f.id);
      setFixedDraft(null);
      await loadMasters();
      onNotify('고정지출 세부 항목 삭제 완료');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '고정지출 항목 삭제 실패', 'err');
    } finally {
      setSaving(false);
    }
  };

  const TABS: Array<{ key: MasterTab; label: string; table: string; count: number; desc: string }> = [
    { key: 'account', label: '통장 · 자산', table: 'TB_ACCT_MST', count: codeMaster.length, desc: '계좌 코드·그룹·사용 여부' },
    { key: 'opening', label: '기초잔액', table: 'TB_ACCT_OPEN_INFO', count: openingBalances.length, desc: '최초 기준 금액 (기본 잠금)' },
    { key: 'planItem', label: '월정산 항목', table: 'TB_PLAN_ITEM_MST', count: planItems.length, desc: '상민·은지 항목·계산기 사용' },
    { key: 'fixedItem', label: '고정지출 항목', table: 'TB_FIXED_EXP_MST', count: fixedItems.length, desc: '계산기 기본 불러오기 항목' },
  ];

  return (
    <div className="p-5 space-y-4 text-xs text-[#37352f] dark:text-[#e6e6e4]">
      {/* 상단 제목 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e8e8e5] dark:border-[#2f2f2f]">
        <div>
          <h2 className="text-lg font-bold tracking-tight">기준정보 관리</h2>
          <p className="text-xs text-[#787774] dark:text-[#9b9a97] mt-0.5">
            통장·기초잔액·월정산 항목·고정지출 기본 항목을 카드별로 선택해 관리합니다. (사용 N 전환 시 과거 내역은 유지됩니다)
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void Promise.all([loadMasters(), onRefreshLedger()])}
          className="px-3 py-1.5 rounded-md border border-[#e3e3e0] dark:border-[#383838] bg-white dark:bg-[#202020] hover:bg-[#efefec] dark:hover:bg-[#2c2c2c] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {loadError && (
        <div className="rounded-lg border border-[#f5c2c0] bg-[#fff5f5] dark:bg-[#3a1f1f] px-4 py-3 text-[#c92a2a] dark:text-[#ff8787]">
          {loadError}
        </div>
      )}

      {/* 카드 리스트 그리드 (탭 대체) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {TABS.map((t) => {
          const active = subTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSubTab(t.key);
                if (t.key !== 'opening') setOpeningUnlocked(false);
                setAccountDraft(null);
                setOpeningDraft(null);
                setPlanDraft(null);
                setFixedDraft(null);
              }}
              className={`p-3.5 rounded-lg border text-left transition cursor-pointer ${
                active
                  ? 'border-[#37352f] dark:border-[#e6e6e4] bg-[#f7f7f5] dark:bg-[#262626]'
                  : 'border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] hover:bg-[#f7f7f5] dark:hover:bg-[#262626]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold flex items-center gap-1.5">
                  {t.key === 'opening' && !openingUnlocked && (
                    <Lock className="w-3 h-3 text-[#787774]" />
                  )}
                  {t.label}
                </span>
                <span className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded bg-[#efefec] dark:bg-[#333333] text-[#5a5854] dark:text-[#d1d1ce]">
                  {t.count}건
                </span>
              </div>
              <div className="text-[11px] text-[#787774] dark:text-[#9b9a97] mt-1 truncate">
                {t.desc}
              </div>
              <div className="text-[10px] font-mono text-[#9b9a97] mt-1.5">
                {t.table}
              </div>
            </button>
          );
        })}
      </div>

      {/* 1. 통장 · 자산 */}
      {subTab === 'account' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#d1d1d6] dark:border-[#38383a] flex justify-between items-center">
              <span className="font-semibold">통장 · 자산 마스터 ({codeMaster.length}건)</span>
              <button
                type="button"
                onClick={() =>
                  setAccountDraft({
                    code: '',
                    name: '',
                    group: (accountGroupCodes[0]?.codeName as AccountGroup) || '공동 통장',
                    memo: '',
                    active: true,
                    sortOrder: codeMaster.length + 1,
                  })
                }
                className="px-2.5 py-1 rounded bg-[#007aff] text-white font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                통장 추가
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse">
                <thead>
                  <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/50 border-b border-[#d1d1d6] dark:border-[#38383a] text-[#636366] dark:text-[#98989d] text-left">
                    <th className="px-3 py-2 font-medium">코드</th>
                    <th className="px-3 py-2 font-medium">통장명</th>
                    <th className="px-3 py-2 font-medium">자산 그룹</th>
                    <th className="px-3 py-2 font-medium">연동 메모</th>
                    <th className="px-3 py-2 font-medium text-center">정렬</th>
                    <th className="px-3 py-2 font-medium text-center">사용</th>
                    <th className="px-3 py-2 font-medium text-center">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                  {codeMaster.map((c) => (
                    <tr key={c.code} className={!c.active ? 'text-[#8e8e93]' : ''}>
                      <td className="px-3 py-2 font-mono font-semibold">{c.code}</td>
                      <td className="px-3 py-2 font-medium">{c.name}</td>
                      <td className="px-3 py-2">{c.group}</td>
                      <td className="px-3 py-2 text-[#636366] dark:text-[#98989d]">{c.memo}</td>
                      <td className="px-3 py-2 text-center tabular-nums">{c.sortOrder}</td>
                      <td className="px-3 py-2 text-center">{c.active ? 'Y' : 'N'}</td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setAccountDraft({ ...c })}
                          className="text-[#007aff] dark:text-[#409cff] font-medium cursor-pointer"
                        >
                          수정
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {accountDraft && (
            <div
              onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
              className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">통장 저장</span>
                <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <input
                  type="text"
                  value={accountDraft.code}
                  onChange={(e) =>
                    setAccountDraft({ ...accountDraft, code: e.target.value.toUpperCase() })
                  }
                  placeholder="코드 (예: G)"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono"
                />
                <input
                  type="text"
                  value={accountDraft.name}
                  onChange={(e) => setAccountDraft({ ...accountDraft, name: e.target.value })}
                  placeholder="통장명"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
                <select
                  value={accountDraft.group}
                  onChange={(e) =>
                    setAccountDraft({ ...accountDraft, group: e.target.value as AccountGroup })
                  }
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  {(accountGroupCodes.length > 0
                    ? accountGroupCodes.map((g) => g.codeName)
                    : ['공동 통장', '저축 · 투자']
                  ).map((label) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={accountDraft.memo}
                  onChange={(e) => setAccountDraft({ ...accountDraft, memo: e.target.value })}
                  placeholder="메모"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={accountDraft.sortOrder}
                    onChange={(e) =>
                      setAccountDraft({ ...accountDraft, sortOrder: Number(e.target.value) || 1 })
                    }
                    className="w-16 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] tabular-nums"
                  />
                  <select
                    value={accountDraft.active ? 'Y' : 'N'}
                    onChange={(e) =>
                      setAccountDraft({ ...accountDraft, active: e.target.value === 'Y' })
                    }
                    className="flex-1 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  >
                    <option value="Y">Y</option>
                    <option value="N">N</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAccountDraft(null)}
                  className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-enter-save="true"
                  disabled={saving}
                  onClick={() => void handleSaveAccount()}
                  className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. 기초잔액 (기본 읽기 전용 잠금으로 실수 수정 방지) */}
      {subTab === 'opening' && (
        <div className="space-y-3">
          {!openingUnlocked && (
            <div className="rounded-lg border border-[#e6e0d3] dark:border-[#3e424a] bg-[#f7f7f5] dark:bg-[#262626] px-4 py-3 flex items-center gap-2 text-xs text-[#5a5854] dark:text-[#b8b8b5]">
              <Lock className="w-4 h-4 shrink-0 opacity-75" />
              <span>
                기초잔액은 최초 개시 시점의 기준 금액으로, 실수 수정을 막기 위해 기본 잠금 상태입니다. 꼭 수정이 필요할 때만 오른쪽 <strong>[잠금 해제]</strong>를 눌러 주세요.
              </span>
            </div>
          )}

          <div className="rounded-lg border border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#202020] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f7f7f5] dark:bg-[#262626] border-b border-[#e8e8e5] dark:border-[#2f2f2f] flex flex-wrap justify-between items-center gap-2">
              <span className="font-semibold flex items-center gap-1.5">
                {openingUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 opacity-70" />}
                기초잔액 마스터 ({openingBalances.length}건)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (openingUnlocked) setOpeningDraft(null);
                    setOpeningUnlocked((v) => !v);
                  }}
                  className="px-2.5 py-1 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] font-medium flex items-center gap-1 cursor-pointer"
                >
                  {openingUnlocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {openingUnlocked ? '다시 잠그기' : '잠금 해제'}
                </button>
                {openingUnlocked && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpeningDraft({
                        code: codeMaster[0]?.code ?? 'A',
                        year: 2025,
                        month: 10,
                        amount: 0,
                        note: '',
                      })
                    }
                    className="px-2.5 py-1 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    기초잔액 추가
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse">
                <thead>
                  <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/50 border-b border-[#d1d1d6] dark:border-[#38383a] text-[#636366] dark:text-[#98989d] text-left">
                    <th className="px-3 py-2 font-medium">통장</th>
                    <th className="px-3 py-2 font-medium">기준 연월</th>
                    <th className="px-3 py-2 font-medium text-right">기초잔액 (원)</th>
                    <th className="px-3 py-2 font-medium text-center">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                  {openingBalances.map((o) => {
                    const acc = codeMaster.find((c) => c.code === o.code);
                    return (
                      <tr key={`${o.code}-${o.year}-${o.month}`}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-semibold mr-1.5">{o.code}</span>
                          {acc?.name ?? ''}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {o.year}-{pad2(o.month)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">
                          {formatNumber(o.amount)}
                        </td>
                        <td className="px-3 py-2 text-center space-x-2">
                          {openingUnlocked ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setOpeningDraft({ ...o, note: '' })}
                                className="text-[#37352f] dark:text-[#e6e6e4] underline underline-offset-2 font-medium cursor-pointer"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteOpening(o)}
                                className="text-[#c92a2a] dark:text-[#ff8787] cursor-pointer"
                              >
                                삭제
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-[#9b9a97]">잠김</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {openingBalances.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-[#8e8e93]">
                        등록된 기초잔액이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {openingUnlocked && openingDraft && (
            <div
              onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
              className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">기초잔액 저장</span>
                <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <select
                  value={openingDraft.code}
                  onChange={(e) => setOpeningDraft({ ...openingDraft, code: e.target.value })}
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  {codeMaster.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={openingDraft.year}
                  onChange={(e) =>
                    setOpeningDraft({ ...openingDraft, year: Number(e.target.value) || 2025 })
                  }
                  placeholder="연도"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={openingDraft.month}
                  onChange={(e) =>
                    setOpeningDraft({ ...openingDraft, month: Number(e.target.value) || 1 })
                  }
                  placeholder="월"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] tabular-nums"
                />
                <input
                  type="number"
                  value={openingDraft.amount}
                  onChange={(e) =>
                    setOpeningDraft({ ...openingDraft, amount: Number(e.target.value) || 0 })
                  }
                  placeholder="금액"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] text-right tabular-nums"
                />
                <input
                  type="text"
                  value={openingDraft.note}
                  onChange={(e) => setOpeningDraft({ ...openingDraft, note: e.target.value })}
                  placeholder="비고"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpeningDraft(null)}
                  className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-enter-save="true"
                  disabled={saving}
                  onClick={() => void handleSaveOpening()}
                  className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. 월정산 항목 마스터 */}
      {subTab === 'planItem' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#d1d1d6] dark:border-[#38383a] flex justify-between items-center">
              <span className="font-semibold">월정산 항목 마스터 ({planItems.length}건)</span>
              <button
                type="button"
                onClick={() =>
                  setPlanDraft({
                    itemCode: '',
                    ownerCode: ownerCodes[0]?.code ?? 'SANGMIN',
                    ownerName: '상민',
                    itemName: '',
                    signCode: 'OUT',
                    mobileGroupCode: mobileGroupCodes[1]?.code ?? 'CARD',
                    mobileVisible: true,
                    calcTypeCode: 'NONE',
                    startYm: '2026-01',
                    endYm: '',
                    memo: '',
                    active: true,
                    sortOrder: planItems.length + 1,
                  })
                }
                className="px-2.5 py-1 rounded bg-[#007aff] text-white font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                정산 항목 추가
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse">
                <thead>
                  <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/50 border-b border-[#d1d1d6] dark:border-[#38383a] text-[#636366] dark:text-[#98989d] text-left">
                    <th className="px-3 py-2 font-medium">코드</th>
                    <th className="px-3 py-2 font-medium">주체</th>
                    <th className="px-3 py-2 font-medium">항목명</th>
                    <th className="px-3 py-2 font-medium text-center">부호</th>
                    <th className="px-3 py-2 font-medium">모바일 구분</th>
                    <th className="px-3 py-2 font-medium text-center">모바일 노출</th>
                    <th className="px-3 py-2 font-medium">계산기 사용</th>
                    <th className="px-3 py-2 font-medium">유효기간</th>
                    <th className="px-3 py-2 font-medium text-center">사용</th>
                    <th className="px-3 py-2 font-medium text-center">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                  {planItems.map((p) => (
                    <tr key={p.itemCode} className={!p.active ? 'text-[#8e8e93]' : ''}>
                      <td className="px-3 py-2 font-mono font-semibold">{p.itemCode}</td>
                      <td className="px-3 py-2">{p.ownerName}</td>
                      <td className="px-3 py-2 font-medium">{p.itemName}</td>
                      <td className="px-3 py-2 text-center font-mono">
                        {resolveCodeName(codeDetails, 'SIGN_TYPE', p.signCode, p.signCode === 'IN' ? '+' : '-')}
                      </td>
                      <td className="px-3 py-2">
                        {resolveCodeName(codeDetails, 'MOBILE_GROUP', p.mobileGroupCode, p.mobileGroupCode)}
                      </td>
                      <td className="px-3 py-2 text-center">{p.mobileVisible ? 'Y' : 'N'}</td>
                      <td className="px-3 py-2">
                        {p.calcTypeCode === 'NONE'
                          ? '미사용'
                          : p.calcTypeCode === 'FIXED_POPUP'
                            ? '사용 (기본항목 연동)'
                            : '사용'}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {p.startYm} ~ {p.endYm || '계속'}
                      </td>
                      <td className="px-3 py-2 text-center">{p.active ? 'Y' : 'N'}</td>
                      <td className="px-3 py-2 text-center whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setPlanDraft({ ...p })}
                          className="text-[#37352f] dark:text-[#e6e6e4] underline underline-offset-2 font-medium cursor-pointer"
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePlanItem(p)}
                          className="text-[#c92a2a] dark:text-[#ff8787] cursor-pointer"
                        >
                          삭제
                        </button>
                      </td>
                    </tr>
                  ))}
                  {planItems.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-[#8e8e93]">
                        등록된 월정산 항목이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {planDraft && (
            <div
              onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
              className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">월정산 항목 저장</span>
                <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">항목 코드</span>
                  <input
                    type="text"
                    value={planDraft.itemCode}
                    onChange={(e) =>
                      setPlanDraft({ ...planDraft, itemCode: e.target.value.toUpperCase() })
                    }
                    placeholder="예: S07, E07"
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">정산 주체 (공통코드)</span>
                  <select
                    value={planDraft.ownerCode}
                    onChange={(e) => {
                      const found = ownerCodes.find((c) => c.code === e.target.value);
                      setPlanDraft({
                        ...planDraft,
                        ownerCode: e.target.value,
                        ownerName: found?.codeName === '은지' ? '은지' : '상민',
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  >
                    {(ownerCodes.length > 0
                      ? ownerCodes
                      : [
                          { code: 'SANGMIN', codeName: '상민' },
                          { code: 'EUNJI', codeName: '은지' },
                        ]
                    ).map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.codeName} ({o.code})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">항목명</span>
                  <input
                    type="text"
                    value={planDraft.itemName}
                    onChange={(e) => setPlanDraft({ ...planDraft, itemName: e.target.value })}
                    placeholder="예: 신용카드(현대)"
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">입출 부호</span>
                  <select
                    value={planDraft.signCode}
                    onChange={(e) =>
                      setPlanDraft({
                        ...planDraft,
                        signCode: e.target.value === 'IN' ? 'IN' : 'OUT',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  >
                    {(signCodes.length > 0
                      ? signCodes
                      : [
                          { code: 'IN', codeName: '입금(+)' },
                          { code: 'OUT', codeName: '공제(-)' },
                        ]
                    ).map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.codeName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">모바일 통계 구분</span>
                  <select
                    value={planDraft.mobileGroupCode}
                    onChange={(e) =>
                      setPlanDraft({ ...planDraft, mobileGroupCode: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  >
                    {mobileGroupCodes.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.codeName} ({g.code})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">계산기 사용</span>
                  <select
                    value={planDraft.calcTypeCode}
                    onChange={(e) => setPlanDraft({ ...planDraft, calcTypeCode: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                  >
                    {calcTypeCodes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code === 'NONE'
                          ? '미사용'
                          : c.code === 'FIXED_POPUP'
                            ? '사용 (기본항목 연동)'
                            : '사용'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">시작 연월</span>
                  <input
                    type="text"
                    value={planDraft.startYm}
                    onChange={(e) => setPlanDraft({ ...planDraft, startYm: e.target.value })}
                    placeholder="2026-01"
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">종료 연월 (선택)</span>
                  <input
                    type="text"
                    value={planDraft.endYm}
                    onChange={(e) => setPlanDraft({ ...planDraft, endYm: e.target.value })}
                    placeholder="빈칸=계속"
                    className="w-full px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#636366] dark:text-[#98989d]">모바일 노출 / 사용</span>
                  <div className="flex gap-1.5">
                    <select
                      value={planDraft.mobileVisible ? 'Y' : 'N'}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, mobileVisible: e.target.value === 'Y' })
                      }
                      className="flex-1 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                    >
                      <option value="Y">노출Y</option>
                      <option value="N">숨김N</option>
                    </select>
                    <select
                      value={planDraft.active ? 'Y' : 'N'}
                      onChange={(e) =>
                        setPlanDraft({ ...planDraft, active: e.target.value === 'Y' })
                      }
                      className="flex-1 px-2 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                    >
                      <option value="Y">사용Y</option>
                      <option value="N">종료N</option>
                    </select>
                  </div>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPlanDraft(null)}
                  className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-enter-save="true"
                  disabled={saving}
                  onClick={() => void handleSavePlanItem()}
                  className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. 고정지출 계산기 세부 항목 */}
      {subTab === 'fixedItem' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#d1d1d6] dark:border-[#38383a] bg-white dark:bg-[#1c1c1e] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f2f2f7] dark:bg-[#2c2c2e] border-b border-[#d1d1d6] dark:border-[#38383a] flex justify-between items-center">
              <span className="font-semibold">
                고정지출 계산기 세부 항목 ({fixedItems.length}건)
              </span>
              <button
                type="button"
                onClick={() =>
                  setFixedDraft({
                    planItemCode: calcLinkedPlanItems[0]?.itemCode ?? planItems[0]?.itemCode ?? '',
                    subItemName: '',
                    categoryCode: fixedCatCodes[0]?.code ?? 'ETC',
                    defaultAmount: 0,
                    memo: '',
                    active: true,
                    sortOrder: fixedItems.length + 1,
                  })
                }
                className="px-2.5 py-1 rounded bg-[#007aff] text-white font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                세부 항목 추가
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse">
                <thead>
                  <tr className="bg-[#f9f9fb] dark:bg-[#2c2c2e]/50 border-b border-[#d1d1d6] dark:border-[#38383a] text-[#636366] dark:text-[#98989d] text-left">
                    <th className="px-3 py-2 font-medium">연결 정산항목</th>
                    <th className="px-3 py-2 font-medium">세부 항목명</th>
                    <th className="px-3 py-2 font-medium">분류 (공통코드)</th>
                    <th className="px-3 py-2 font-medium text-right">기본 금액 (원)</th>
                    <th className="px-3 py-2 font-medium text-center">사용</th>
                    <th className="px-3 py-2 font-medium text-center">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                  {fixedItems.map((f) => {
                    const p = planItems.find((x) => x.itemCode === f.planItemCode);
                    return (
                      <tr key={f.id ?? f.subItemName} className={!f.active ? 'text-[#8e8e93]' : ''}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-semibold mr-1">{f.planItemCode}</span>
                          {p ? `${p.ownerName} ${p.itemName}` : ''}
                        </td>
                        <td className="px-3 py-2 font-medium">{f.subItemName}</td>
                        <td className="px-3 py-2">
                          {resolveCodeName(codeDetails, 'FIXED_CAT', f.categoryCode, f.categoryCode)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatNumber(f.defaultAmount)}
                        </td>
                        <td className="px-3 py-2 text-center">{f.active ? 'Y' : 'N'}</td>
                        <td className="px-3 py-2 text-center space-x-2">
                          <button
                            type="button"
                            onClick={() => setFixedDraft({ ...f })}
                            className="text-[#007aff] dark:text-[#409cff] font-medium cursor-pointer"
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFixedItem(f)}
                            className="text-[#ff3b30] dark:text-[#ff453a] cursor-pointer"
                          >
                            삭제
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {fixedItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#8e8e93]">
                        등록된 고정지출 세부 항목이 없습니다. 상단 [+ 세부 항목 추가]로 등록해 주세요.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {fixedDraft && (
            <div
              onKeyDown={(e) => handleEnterFocusNext(e, e.currentTarget)}
              className="rounded-lg border border-[#37352f] dark:border-[#e6e6e4] bg-white dark:bg-[#202020] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">고정지출 세부 항목 저장</span>
                <span className="text-[11px] text-[#9b9a97]">Enter 다음 칸 · Ctrl+Enter 저장</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <select
                  value={fixedDraft.planItemCode}
                  onChange={(e) => setFixedDraft({ ...fixedDraft, planItemCode: e.target.value })}
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  {planItems.map((p) => (
                    <option key={p.itemCode} value={p.itemCode}>
                      {p.itemCode} · {p.ownerName} {p.itemName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={fixedDraft.subItemName}
                  onChange={(e) => setFixedDraft({ ...fixedDraft, subItemName: e.target.value })}
                  placeholder="세부 항목명 (예: 관리비)"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                />
                <select
                  value={fixedDraft.categoryCode}
                  onChange={(e) => setFixedDraft({ ...fixedDraft, categoryCode: e.target.value })}
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  {fixedCatCodes.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.codeName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={fixedDraft.defaultAmount}
                  onChange={(e) =>
                    setFixedDraft({ ...fixedDraft, defaultAmount: Number(e.target.value) || 0 })
                  }
                  placeholder="기본 금액"
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e] text-right tabular-nums"
                />
                <select
                  value={fixedDraft.active ? 'Y' : 'N'}
                  onChange={(e) =>
                    setFixedDraft({ ...fixedDraft, active: e.target.value === 'Y' })
                  }
                  className="px-2.5 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] bg-[#f9f9fb] dark:bg-[#2c2c2e]"
                >
                  <option value="Y">사용(Y)</option>
                  <option value="N">미사용(N)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFixedDraft(null)}
                  className="px-3 py-1.5 rounded border border-[#d1d1d6] dark:border-[#38383a] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  data-enter-save="true"
                  disabled={saving}
                  onClick={() => void handleSaveFixedItem()}
                  className="px-4 py-1.5 rounded bg-[#37352f] dark:bg-[#e6e6e4] text-white dark:text-[#191919] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  저장
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
