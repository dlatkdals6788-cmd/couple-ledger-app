import type { TbPlanMonInfoRow } from '../repositories/SupabaseRepository';
import type { PlanCalcDetail, PlanItemMaster } from '../types/master';
import { isPlanItemActiveForYm } from './planUtils';

export interface DraftPlanRow {
  rowKey: string;
  ownerName: '상민' | '은지';
  itemCode: string | null;
  itemName: string;
  signCode: 'IN' | 'OUT';
  mobileGroupCode: string;
  calcTypeCode: string;
  amount: number;
  sortOrder: number;
}

export type DetailLite = Omit<PlanCalcDetail, 'id' | 'year' | 'month' | 'planItemCode'>;

export function buildDraftRowsForMonth(
  planMasters: readonly PlanItemMaster[],
  savedRows: readonly TbPlanMonInfoRow[],
  year: number,
  month: number,
): DraftPlanRow[] {
  const result: DraftPlanRow[] = [];
  const usedSavedKeys = new Set<string>();

  const findSaved = (master: PlanItemMaster): TbPlanMonInfoRow | undefined => {
    const byCode = savedRows.find((r) => r.item_cd && r.item_cd === master.itemCode);
    if (byCode) {
      usedSavedKeys.add(`${byCode.owner_nm}::${byCode.item_nm}`);
      return byCode;
    }
    const byName = savedRows.find(
      (r) => r.owner_nm === master.ownerName && r.item_nm.trim() === master.itemName.trim(),
    );
    if (byName) {
      usedSavedKeys.add(`${byName.owner_nm}::${byName.item_nm}`);
      return byName;
    }
    return undefined;
  };

  for (const owner of ['상민', '은지'] as const) {
    const masters = planMasters
      .filter((m) => m.ownerName === owner)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.itemCode.localeCompare(b.itemCode));

    for (const master of masters) {
      const saved = findSaved(master);
      const isVisible = isPlanItemActiveForYm(master, year, month) || Boolean(saved);
      if (!isVisible) continue;
      result.push({
        rowKey: master.itemCode,
        ownerName: owner,
        itemCode: master.itemCode,
        itemName: master.itemName,
        signCode: master.signCode,
        mobileGroupCode: master.mobileGroupCode,
        calcTypeCode: master.calcTypeCode || 'NONE',
        amount: saved ? Math.max(0, Math.round(Number(saved.plan_amt) || 0)) : 0,
        sortOrder: master.sortOrder,
      });
    }

    // 기준정보에 아직 연결되지 않은 기존 시트/레거시 월정산 행도 누락 없이 유지
    const legacyRows = savedRows
      .filter((r) => r.owner_nm === owner && !usedSavedKeys.has(`${r.owner_nm}::${r.item_nm}`))
      .sort((a, b) => a.sort_no - b.sort_no);

    for (const leg of legacyRows) {
      result.push({
        rowKey: `legacy::${owner}::${leg.item_nm}`,
        ownerName: owner,
        itemCode: leg.item_cd ?? null,
        itemName: leg.item_nm,
        signCode: leg.sign_cd === 'IN' ? 'IN' : 'OUT',
        mobileGroupCode: leg.sign_cd === 'IN' ? 'INCOME' : 'CARD',
        calcTypeCode: 'NONE',
        amount: Math.max(0, Math.round(Number(leg.plan_amt) || 0)),
        sortOrder: 900 + (Number(leg.sort_no) || 0),
      });
    }
  }

  return result;
}
