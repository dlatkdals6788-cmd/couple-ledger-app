import type { CodeMasterItem, JournalEntry } from '../types/ledger';
import { generateSortKey } from './sortKey';

const CSV_9_HEADER = ['유형', '월', '일', '입금', '출금', '내역', '비고', '유형구분', '정렬기준'] as const;

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseAmount(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number.parseInt(digits, 10) : 0;
}

/**
 * 2026·2027사용일지 9개 컬럼 구조로 CSV 내보내기
 */
export function exportEntriesToCsv(
  entries: readonly JournalEntry[],
  codeMaster: readonly CodeMasterItem[],
  year?: number,
): string {
  const nameByCode = new Map(codeMaster.map((c) => [c.code, c.name]));
  const filtered = year === undefined ? entries : entries.filter((e) => e.year === year);
  const lines = [CSV_9_HEADER.join(',')];

  for (const e of filtered) {
    const typeName = nameByCode.get(e.code) ?? e.code;
    lines.push(
      [
        typeName,
        e.month,
        e.day,
        e.deposit,
        e.withdraw,
        e.desc,
        e.memo,
        e.code,
        e.sortKey,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

/**
 * 2025사용일지(6컬럼: 유형, 년월, 일, 입금, 출금, 내역)와
 * 2026/2027사용일지(9컬럼: 유형, 월, 일, 입금, 출금, 내역, 비고, 유형구분, 정렬기준) 모두 파싱 지원
 */
export function importEntriesFromCsv(
  csvText: string,
  codeMaster: readonly CodeMasterItem[],
  defaultYear: number,
): JournalEntry[] {
  const codeByName = new Map(codeMaster.map((c) => [c.name, c.code]));
  const validCodes = new Set(codeMaster.map((c) => c.code));
  const rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length <= 1) return [];
  const header = parseCsvRow(rawLines[0]);
  const isSixCol2025 = header.length <= 6 || header[1] === '년월';

  const result: JournalEntry[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const cols = parseCsvRow(rawLines[i]);
    if (cols.length < 6) continue;

    const typeName = cols[0] ?? '';
    let year = defaultYear;
    let month = 1;
    const rawMonthOrYm = cols[1] ?? '';

    if (isSixCol2025 && /^\d{4}[-.]?\d{2}$/.test(rawMonthOrYm)) {
      const digits = rawMonthOrYm.replace(/\D/g, '');
      year = Number.parseInt(digits.slice(0, 4), 10);
      month = Number.parseInt(digits.slice(4, 6), 10);
    } else {
      month = Number.parseInt(rawMonthOrYm.replace(/\D/g, ''), 10) || 1;
    }

    const day = Number.parseInt((cols[2] ?? '').replace(/\D/g, ''), 10) || 1;
    const deposit = parseAmount(cols[3] ?? '0');
    const withdraw = parseAmount(cols[4] ?? '0');
    const desc = cols[5] ?? '';
    const memo = isSixCol2025 ? '' : (cols[6] ?? '');
    const explicitCode = isSixCol2025 ? '' : (cols[7] ?? '');
    const resolvedCode =
      (explicitCode && validCodes.has(explicitCode) ? explicitCode : codeByName.get(typeName)) ?? 'A';
    const sortKey = (!isSixCol2025 && cols[8]) ? cols[8] : generateSortKey(month, day, resolvedCode);

    result.push({
      id: `csv-${year}-${i}`,
      year,
      month,
      day,
      code: resolvedCode,
      deposit,
      withdraw,
      desc,
      memo,
      sortKey,
      transferGroupId: '',
    });
  }
  return result;
}
