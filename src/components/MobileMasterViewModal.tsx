import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import type { SupabaseRepository } from '../repositories/SupabaseRepository';
import type { CodeMasterItem, OpeningBalanceItem } from '../types/ledger';
import {
  resolveCodeName,
  type CodeDetailItem,
  type FixedExpenseItem,
  type PlanItemMaster,
} from '../types/master';
import { formatKrw, pad2 } from '../utils/format';

interface MobileMasterViewModalProps {
  open: boolean;
  onClose: () => void;
  repository: SupabaseRepository | null;
  codeMaster: readonly CodeMasterItem[];
  openingBalances: readonly OpeningBalanceItem[];
}

type ViewTab = 'account' | 'opening' | 'planItem' | 'fixedItem';

/**
 * 모바일 전용 기준정보 읽기 전용 조회 창
 * - PC [기준정보 관리]의 4종 마스터(통장·자산, 기초잔액, 월정산 항목, 고정지출)를 조회만 가능하게 제공
 */
export function MobileMasterViewModal({
  open,
  onClose,
  repository,
  codeMaster,
  openingBalances,
}: MobileMasterViewModalProps) {
  const [tab, setTab] = useState<ViewTab>('account');
  const [codeDetails, setCodeDetails] = useState<CodeDetailItem[]>([]);
  const [planItems, setPlanItems] = useState<PlanItemMaster[]>([]);
  const [fixedItems, setFixedItems] = useState<FixedExpenseItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (!repository) {
      setCodeDetails([]);
      setPlanItems([]);
      setFixedItems([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    Promise.all([
      repository.getCodeDetails(),
      repository.getPlanItemMasters(),
      repository.getFixedExpenseItems(),
    ])
      .then(([details, plans, fixed]) => {
        if (cancelled) return;
        setCodeDetails(details);
        setPlanItems(plans);
        setFixedItems(fixed);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : '기준정보를 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, repository]);

  const accountNameByCode = useMemo(
    () => new Map(codeMaster.map((c) => [c.code, c.name])),
    [codeMaster],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f2f2f7] dark:bg-black flex items-stretch justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="기준정보 조회"
    >
      <div className="w-full h-full pt-[var(--ios-top-edge,0px)] bg-[#f2f2f7] dark:bg-[#141416] flex flex-col overflow-hidden">
        {/* 상단 헤더 */}
        <header className="bg-white dark:bg-[#1c1c1e] border-b border-[#d1d1d6] dark:border-[#2c2c2e] px-4 py-3.5 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-[#007aff] dark:text-[#0a84ff] w-14 text-left cursor-pointer"
          >
            닫기
          </button>
          <h2 className="text-base font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">기준정보 조회</h2>
          <span className="w-14 inline-flex items-center justify-end gap-1 text-[11px] font-medium text-[#8e8e93] dark:text-[#98989d]">
            <Lock className="w-3 h-3" />
            조회
          </span>
        </header>

        {/* 4탭 세그먼트 */}
        <div className="bg-white dark:bg-[#1c1c1e] px-3 py-2 border-b border-[#e5e5ea] dark:border-[#2c2c2e] shrink-0">
          <div className="grid grid-cols-4 bg-[#e5e5ea] dark:bg-[#2c2c2e] p-0.5 rounded-xl text-[11px] font-semibold">
            {(
              [
                ['account', '통장·자산'],
                ['opening', '기초잔액'],
                ['planItem', '월정산'],
                ['fixedItem', '고정지출'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`py-1.5 rounded-[10px] cursor-pointer transition whitespace-nowrap ${
                  tab === key
                    ? 'bg-white dark:bg-[#636366] text-[#1c1c1e] dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989d]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-y-auto p-4 pb-[max(36px,calc(24px+env(safe-area-inset-bottom)))] space-y-3 text-xs">
          {errorMsg && (
            <div className="rounded-xl bg-[#ff3b30]/10 border border-[#ff3b30]/30 px-3.5 py-2.5 text-[#ff3b30] dark:text-[#ff6961]">
              {errorMsg}
            </div>
          )}

          {tab === 'account' && (
            <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
              {codeMaster.length === 0 ? (
                <div className="py-10 text-center text-[#8e8e93]">등록된 통장이 없습니다.</div>
              ) : (
                codeMaster.map((item) => (
                  <div key={item.code} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#f2f2f7] dark:bg-[#2c2c2e] font-mono font-bold text-[#1c1c1e] dark:text-[#f2f2f7] flex items-center justify-center shrink-0">
                        {item.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                          {item.name}
                          {item.active === false && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#8e8e93]">
                              (미사용)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate">
                          {item.group}
                          {item.memo ? ` · ${item.memo}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'opening' && (
            <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
              {openingBalances.length === 0 ? (
                <div className="py-10 text-center text-[#8e8e93]">등록된 기초잔액이 없습니다.</div>
              ) : (
                openingBalances
                  .slice()
                  .sort((a, b) => a.year - b.year || a.month - b.month || a.code.localeCompare(b.code))
                  .map((op) => (
                    <div
                      key={`${op.year}-${op.month}-${op.code}`}
                      className="px-4 py-3 flex items-center justify-between gap-2 tabular-nums"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7]">
                          {op.code} · {accountNameByCode.get(op.code) ?? op.code}
                        </div>
                        <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d]">
                          기준 {op.year}.{pad2(op.month)}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-[#1c1c1e] dark:text-[#f2f2f7]">
                        {formatKrw(op.amount)}
                      </span>
                    </div>
                  ))
              )}
            </div>
          )}

          {tab === 'planItem' && (
            !repository ? (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] py-10 px-4 text-center text-[#8e8e93] leading-relaxed">
                월정산 항목 조회는 실제 Supabase DB 연결 상태에서 확인할 수 있습니다.
              </div>
            ) : loading ? (
              <div className="py-10 text-center text-[#8e8e93]">불러오는 중...</div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
                {planItems.length === 0 ? (
                  <div className="py-10 text-center text-[#8e8e93]">등록된 월정산 항목이 없습니다.</div>
                ) : (
                  planItems.map((p) => (
                    <div key={p.itemCode} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                          {p.ownerName} · {p.itemName}
                          {!p.active && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#8e8e93]">
                              (미사용)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate">
                          {resolveCodeName(codeDetails, 'MOBILE_GROUP', p.mobileGroupCode) || p.mobileGroupCode}
                          {' · '}
                          {p.signCode === 'IN' ? '입금(+)' : '공제(-)'}
                          {p.calcTypeCode !== 'NONE' ? ' · 계산기' : ''}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-[#8e8e93] shrink-0">
                        {p.startYm}~{p.endYm}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )
          )}

          {tab === 'fixedItem' && (
            !repository ? (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] py-10 px-4 text-center text-[#8e8e93] leading-relaxed">
                고정지출 기본 항목 조회는 실제 Supabase DB 연결 상태에서 확인할 수 있습니다.
              </div>
            ) : loading ? (
              <div className="py-10 text-center text-[#8e8e93]">불러오는 중...</div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-[#e5e5ea] dark:border-[#2c2c2e] divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e] overflow-hidden shadow-2xs">
                {fixedItems.length === 0 ? (
                  <div className="py-10 text-center text-[#8e8e93]">등록된 고정지출 항목이 없습니다.</div>
                ) : (
                  fixedItems.map((f, idx) => (
                    <div
                      key={f.id ?? `${f.planItemCode}-${f.subItemName}-${idx}`}
                      className="px-4 py-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1c1c1e] dark:text-[#f2f2f7] truncate">
                          {f.subItemName}
                          {!f.active && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#8e8e93]">
                              (미사용)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8e8e93] dark:text-[#98989d] truncate">
                          {resolveCodeName(codeDetails, 'FIXED_CAT', f.categoryCode) || f.categoryCode}
                          {f.memo ? ` · ${f.memo}` : ''}
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums text-[#1c1c1e] dark:text-[#f2f2f7] shrink-0">
                        {formatKrw(f.defaultAmount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )
          )}

          <p className="px-1 text-[11px] text-[#8e8e93] dark:text-[#98989d]">
            기준정보 추가·수정은 PC 화면의 [기준정보 관리] 메뉴에서만 가능합니다.
          </p>
        </div>
      </div>
    </div>
  );
}
