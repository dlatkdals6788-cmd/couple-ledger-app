/**
 * 우리집 공동 가계부 — 모바일 앱 연동 전용 스크립트 (Webapp.gs)
 *
 * [설계 특징]
 * - 시트에 앱 전용 숨은 열(행ID, 묶음ID)을 전혀 추가하지 않습니다!
 *   기존 A~J열 구조 그대로 깔끔하게 읽고/쓰고/수정/삭제합니다.
 * - 이체(2줄)는 같은 날짜·같은 금액의 출금/입금 쌍을 자동 인식합니다.
 * - PC 입력 보호 안전장치: PC에서 아직 입력 중인 미완성 행(금액/날짜 미입력)이 있으면
 *   자동 정렬을 잠시 보류해 입력 중 줄이 움직이지 않게 보호합니다.
 *
 * [설치 위치]
 * - Google 시트 상단 메뉴 [확장 프로그램 → Apps Script]에서
 *   기존 Code.gs(autoSortByJ)는 그대로 두고, 새 파일 `Webapp`에 이 코드를 붙여넣으세요.
 */

const CODE_MASTER_SHEET = '코드마스터';
/** true: 앱 동기화 후 PC 입력 중인 줄이 없을 때만 J열 자동 정렬 / false: CLEAR 버튼으로만 수동 정렬 */
const AUTO_SORT_ON_SYNC = true;

function getSupportedYears_(ss) {
  const yearMap = {};
  ss.getSheets().forEach(function (sheet) {
    const m = sheet.getName().match(/^(\d{4})(?:사용일지)?$/);
    if (m) {
      yearMap[Number(m[1])] = true;
    }
  });
  return Object.keys(yearMap)
    .map(function (y) {
      return Number(y);
    })
    .sort(function (a, b) {
      return a - b;
    });
}

const DEFAULT_CODE_MASTER = [
  { code: 'A', name: '저금통장', group: '공동 통장', memo: '토스(TOGETHER)', active: true, sortOrder: 1 },
  { code: 'B', name: '여행통장', group: '공동 통장', memo: '토스(행복하자)', active: true, sortOrder: 2 },
  { code: 'C', name: '생활비현금', group: '공동 통장', memo: '카카오(생활비)', active: true, sortOrder: 3 },
  { code: 'D', name: '비상금', group: '공동 통장', memo: '토스(TOGETHER 보관)', active: true, sortOrder: 4 },
  { code: 'E', name: '적금', group: '저축 · 투자', memo: '적금 계좌', active: true, sortOrder: 5 },
  { code: 'F', name: '투자', group: '저축 · 투자', memo: '투자 계좌', active: true, sortOrder: 6 },
];

function doGet(e) {
  try {
    verifyPin_(e && e.parameter ? e.parameter.pin : '');
    const action = (e && e.parameter && e.parameter.action) || 'bootstrap';
    if (action === 'bootstrap') {
      return jsonResponse_({
        ok: true,
        codeMaster: readCodeMaster_(),
        entries: readAllEntries_(),
        pcMonthlyPlans: readAllPcPlans_(),
        openingBalances: readOpeningBalances_(),
      });
    }
    return jsonResponse_({ ok: false, error: '지원하지 않는 GET action입니다.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyPin_(body.pin || '');

    const action = body.action;
    const touchedYears = {};

    if (action === 'batchSync') {
      const ops = Array.isArray(body.ops) ? body.ops : [];
      ops.forEach(function (op) {
        if (!op || !op.type) return;
        if (op.type === 'addEntries') {
          appendEntries_(op.entries || [], touchedYears);
        } else if (op.type === 'updateByGroupOrId') {
          deleteMatchedRows_(op.entryId || '', op.transferGroupId || '', op.matchEntries || [], touchedYears);
          appendEntries_(op.entries || [], touchedYears);
        } else if (op.type === 'deleteByGroupOrId') {
          deleteMatchedRows_(op.entryId || '', op.transferGroupId || '', op.matchEntries || [], touchedYears);
        }
      });
      const sortDeferredYears = sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_(), sortDeferredYears: sortDeferredYears });
    }
    if (action === 'addEntries') {
      appendEntries_(body.entries || [], touchedYears);
      const sortDeferredYears = sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_(), sortDeferredYears: sortDeferredYears });
    }
    if (action === 'updateByGroupOrId') {
      deleteMatchedRows_(body.entryId || '', body.transferGroupId || '', body.matchEntries || [], touchedYears);
      appendEntries_(body.entries || [], touchedYears);
      const sortDeferredYears = sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_(), sortDeferredYears: sortDeferredYears });
    }
    if (action === 'deleteByGroupOrId') {
      deleteMatchedRows_(body.entryId || '', body.transferGroupId || '', body.matchEntries || [], touchedYears);
      const sortDeferredYears = sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_(), sortDeferredYears: sortDeferredYears });
    }
    return jsonResponse_({ ok: false, error: '지원하지 않는 POST action입니다.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function verifyPin_(providedPin) {
  const configuredPin = PropertiesService.getScriptProperties().getProperty('LEDGER_PIN');
  if (!configuredPin || String(configuredPin).trim() === '') {
    throw new Error('보안 설정(LEDGER_PIN)이 비어 있습니다. Apps Script 프로젝트 설정 > 스크립트 속성에 LEDGER_PIN을 등록해 주세요.');
  }
  if (String(providedPin || '') !== String(configuredPin)) {
    throw new Error('접속 암호(PIN)가 일치하지 않습니다.');
  }
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function getTargetSpreadsheet_() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (sheetId && String(sheetId).trim()) {
    return SpreadsheetApp.openById(String(sheetId).trim());
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('연결된 스프레드시트가 없습니다. 스크립트 속성에 SPREADSHEET_ID를 설정해 주세요.');
  }
  return active;
}

function pad2_(n) {
  return String(Number(n) || 1).padStart(2, '0');
}

function detectLayout_(rows) {
  const row1 = rows[0] || [];
  const row2 = rows[1] || [];
  if (String(row2[1] || '').trim() === '유형') {
    const isSixCol = String(row2[2] || '').trim() === '년월';
    return { headerRow: 2, startRow: 3, colOffset: 1, isSixCol: isSixCol };
  }
  const isSixCol = row1.length <= 6 || String(row1[1] || '').trim() === '년월';
  return { headerRow: 1, startRow: 2, colOffset: 0, isSixCol: isSixCol };
}

function readCodeMaster_() {
  const ss = getTargetSpreadsheet_();
  const sheet = ss.getSheetByName(CODE_MASTER_SHEET);
  if (!sheet) return DEFAULT_CODE_MASTER;
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    list.push({
      code: String(r[0]).trim(),
      name: String(r[1] || '').trim(),
      group: String(r[2] || '공동 통장').trim(),
      memo: String(r[3] || '').trim(),
      active: String(r[4] || 'Y').toUpperCase() !== 'N',
      sortOrder: Number(r[5]) || i,
    });
  }
  return list.length > 0 ? list : DEFAULT_CODE_MASTER;
}

function parseRowEntry_(r, rowIdx, year, layout, codeByName) {
  const o = layout.colOffset;
  const typeName = String(r[o + 0] || '').trim();
  const desc = String(r[o + 5] || '').trim();
  if (!typeName && !desc) return null;

  let month = 1;
  if (layout.isSixCol) {
    const ymDigits = String(r[o + 1] || '').replace(/\D/g, '');
    month = ymDigits.length >= 6 ? Number(ymDigits.slice(4, 6)) : Number(ymDigits) || 1;
  } else {
    month = Number(r[o + 1]) || 1;
  }
  const day = Number(r[o + 2]) || 1;
  const deposit = Number(r[o + 3]) || 0;
  const withdraw = Number(r[o + 4]) || 0;
  const memo = layout.isSixCol ? '' : String(r[o + 6] || '').trim();
  const explicitCode = layout.isSixCol ? '' : String(r[o + 7] || '').trim();
  const code = codeByName[typeName] || explicitCode || 'A';
  const sortKey =
    (!layout.isSixCol && r[o + 8] ? String(r[o + 8]).trim() : '') ||
    pad2_(month) + pad2_(day) + code;

  return {
    id: year + '-row-' + (rowIdx + 1),
    year: year,
    month: month,
    day: day,
    code: code,
    deposit: deposit,
    withdraw: withdraw,
    desc: desc,
    memo: memo,
    sortKey: sortKey,
    transferGroupId: '',
  };
}

/**
 * 별도의 숨은 묶음ID 열 없이도 같은 날짜·같은 금액·같은 내역(또는 비고 '이체')의
 * 출금/입금 쌍을 자동 인식하여 앱에서 내부 이체(이중 집계 방지)로 묶어줍니다.
 */
function linkTransferPairs_(entries) {
  const used = {};
  let pairSeq = 1;
  for (let i = 0; i < entries.length; i++) {
    if (used[i]) continue;
    const a = entries[i];
    if (!(a.withdraw > 0 && a.deposit === 0)) continue;

    for (let j = 0; j < entries.length; j++) {
      if (i === j || used[j]) continue;
      const b = entries[j];
      if (b.year !== a.year || b.month !== a.month || b.day !== a.day) continue;
      if (b.code === a.code) continue;
      if (!(b.deposit === a.withdraw && b.withdraw === 0)) continue;

      const sameDesc = Boolean(a.desc && a.desc === b.desc);
      const bothMemoTransfer =
        a.memo.indexOf('이체') !== -1 && b.memo.indexOf('이체') !== -1;
      if (sameDesc || bothMemoTransfer) {
        const grp = 'tr-auto-' + pairSeq++;
        a.transferGroupId = grp;
        b.transferGroupId = grp;
        used[i] = true;
        used[j] = true;
        break;
      }
    }
  }
}

function readAllEntries_() {
  const ss = getTargetSpreadsheet_();
  const codeMaster = readCodeMaster_();
  const codeByName = {};
  codeMaster.forEach(function (c) {
    codeByName[c.name] = c.code;
  });

  const all = [];
  getSupportedYears_(ss).forEach(function (year) {
    const sheet = ss.getSheetByName(year + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;

    const layout = detectLayout_(rows);
    for (let i = layout.startRow - 1; i < rows.length; i++) {
      const item = parseRowEntry_(rows[i], i, year, layout, codeByName);
      if (item) all.push(item);
    }
  });

  linkTransferPairs_(all);
  return all;
}

function readAllPcPlans_() {
  const ss = getTargetSpreadsheet_();
  const plans = [];

  getSupportedYears_(ss).forEach(function (year) {
    const sheet = ss.getSheetByName(String(year));
    if (!sheet) return;
    const block = sheet.getRange('B3:P15').getValues();
    if (!block || block.length < 2) return;

    const headers = block[0].map(function (h) {
      return String(h || '').trim();
    });

    const sangminRemIdx = headers.findIndex(function (h) {
      return h.indexOf('상민') !== -1 && h.indexOf('남은돈') !== -1;
    });
    const eunjiRemIdx = headers.findIndex(function (h) {
      return h.indexOf('은지') !== -1 && h.indexOf('남은돈') !== -1;
    });
    if (sangminRemIdx < 2 || eunjiRemIdx <= sangminRemIdx + 1) return;

    for (let rIdx = 1; rIdx < block.length; rIdx++) {
      const row = block[rIdx];
      const month = Number(String(row[0] || '').replace(/\D/g, ''));
      if (!month || month < 1 || month > 12) continue;

      const sangmin = [];
      const eunji = [];
      let hasAnyValue = false;

      for (let c = 1; c < sangminRemIdx; c++) {
        const label = headers[c];
        const rawVal = Number(row[c]) || 0;
        if (rawVal !== 0) hasAnyValue = true;
        if (!label) continue;
        const signed = c === 1 ? Math.abs(rawVal) : -Math.abs(rawVal);
        sangmin.push({ label: label.replace(/^상민\s+/, ''), amount: signed });
      }

      for (let c = sangminRemIdx + 1; c < eunjiRemIdx; c++) {
        const label = headers[c];
        const rawVal = Number(row[c]) || 0;
        if (rawVal !== 0) hasAnyValue = true;
        if (!label) continue;
        const signed = c === sangminRemIdx + 1 ? Math.abs(rawVal) : -Math.abs(rawVal);
        eunji.push({ label: label.replace(/^은지\s+/, ''), amount: signed });
      }

      if (hasAnyValue) {
        plans.push({ year: year, month: month, sangmin: sangmin, eunji: eunji });
      }
    }
  });

  return plans;
}

/**
 * 2025(및 2026 이월행) 시트에 수식 없이 직접 입력된 통장 기초 이월 잔액을 동적으로 읽어옵니다.
 * - 예: 2025!P13(10월 저금통장), 2025!S15(12월 여행통장), 2025!V15(12월 생활비현금) 등
 */
function readOpeningBalances_() {
  const ss = getTargetSpreadsheet_();
  const codeMaster = readCodeMaster_();
  const codeByName = {};
  codeMaster.forEach(function (c) {
    codeByName[c.name] = c.code;
  });

  const openings = [];
  const seenCodes = {};

  const sheet2025 = ss.getSheetByName('2025');
  if (sheet2025) {
    const range = sheet2025.getRange('B3:AF15');
    const values = range.getValues();
    const formulas = range.getFormulas();
    const headers = (values[0] || []).map(function (h) {
      return String(h || '').trim();
    });

    for (let c = 1; c < headers.length; c++) {
      const h = headers[c];
      if (!h || h.indexOf('잔액') === -1) continue;
      const accountName = h.replace(/\s*잔액$/, '').trim();
      const code = codeByName[accountName];
      if (!code) continue;

      for (let r = 1; r < values.length; r++) {
        const month = Number(String(values[r][0] || '').replace(/\D/g, ''));
        if (!month || month < 1 || month > 12) continue;

        const formula = String(formulas[r][c] || '').trim();
        const val = Number(values[r][c]) || 0;
        if (!formula && val !== 0) {
          const rowIn = c >= 2 ? Number(values[r][c - 2]) || 0 : 0;
          const rowOut = c >= 1 ? Number(values[r][c - 1]) || 0 : 0;
          const openingAmount = val - (rowIn - rowOut);
          openings.push({ year: 2025, month: month, code: code, amount: openingAmount });
          seenCodes[code] = true;
          break;
        }
      }
    }
  }

  const sheet2026 = ss.getSheetByName('2026');
  if (sheet2026) {
    const range26 = sheet2026.getRange('B19:T20');
    const vals26 = range26.getValues();
    const fms26 = range26.getFormulas();
    const headers26 = (vals26[0] || []).map(function (h) {
      return String(h || '').trim();
    });
    for (let c = 1; c < headers26.length; c++) {
      const h = headers26[c];
      if (!h || h.indexOf('잔액') === -1) continue;
      const accountName = h.replace(/\s*잔액$/, '').trim();
      const code = codeByName[accountName];
      if (!code || seenCodes[code]) continue;

      const formula = String((fms26[1] && fms26[1][c]) || '').trim();
      const val = Number((vals26[1] && vals26[1][c]) || 0) || 0;
      if (!formula && val !== 0) {
        openings.push({ year: 2026, month: 1, code: code, amount: val });
      }
    }
  }

  return openings;
}

function findLastDataRow_(rows, layout) {
  const o = layout.colOffset;
  let lastDataRow = layout.startRow - 1;
  for (let i = layout.startRow - 1; i < rows.length; i++) {
    const r = rows[i];
    const bVal = String(r[o + 0] || '').trim();
    const gVal = String(r[o + 5] || '').trim();
    if (bVal !== '' || gVal !== '') {
      lastDataRow = i + 1;
    }
  }
  return lastDataRow;
}

/**
 * PC에서 아직 입력 중인 미완성 행(유형·내역은 적었는데 날짜나 금액이 비어 있는 줄)이 있는지 확인
 */
function hasIncompletePcRow_(rows, layout, lastDataRow) {
  const o = layout.colOffset;
  for (let i = layout.startRow - 1; i < lastDataRow; i++) {
    const r = rows[i];
    const bVal = String(r[o + 0] || '').trim();
    const gVal = String(r[o + 5] || '').trim();
    if (bVal === '' && gVal === '') continue;

    const monthVal = String(r[o + 1] || '').trim();
    const dayVal = String(r[o + 2] || '').trim();
    const depVal = Number(r[o + 3]) || 0;
    const wdrVal = Number(r[o + 4]) || 0;
    if (!monthVal || !dayVal || (depVal === 0 && wdrVal === 0)) {
      return true;
    }
  }
  return false;
}

function appendEntries_(entries, touchedYears) {
  if (!entries || entries.length === 0) return;
  const ss = getTargetSpreadsheet_();
  const codeMaster = readCodeMaster_();
  const nameByCode = {};
  codeMaster.forEach(function (c) {
    nameByCode[c.code] = c.name;
  });

  const groupedByYear = {};
  entries.forEach(function (entry) {
    const key = String(entry.year);
    if (!groupedByYear[key]) groupedByYear[key] = [];
    groupedByYear[key].push(entry);
    if (touchedYears) touchedYears[key] = true;
  });

  Object.keys(groupedByYear).forEach(function (yearKey) {
    const sheet = ss.getSheetByName(yearKey + '사용일지');
    if (!sheet) {
      throw new Error(yearKey + '사용일지 탭을 찾을 수 없습니다.');
    }

    const rows = sheet.getDataRange().getValues();
    const layout = detectLayout_(rows);
    const o = layout.colOffset;
    const startCol1 = o + 1;
    const targetStartRow = findLastDataRow_(rows, layout) + 1;
    const list = groupedByYear[yearKey];

    if (layout.isSixCol) {
      const mainRows = list.map(function (entry) {
        return [
          nameByCode[entry.code] || entry.code,
          pad2_(entry.month),
          pad2_(entry.day),
          entry.deposit ? entry.deposit : '',
          entry.withdraw ? entry.withdraw : '',
          entry.desc || '',
        ];
      });
      sheet.getRange(targetStartRow, startCol1, mainRows.length, 6).setValues(mainRows);
      return;
    }

    // B~H(7개 열)만 깔끔하게 기록하고, 시트의 기존 I~J 수식은 그대로 유지
    const mainRows = list.map(function (entry) {
      return [
        nameByCode[entry.code] || entry.code,
        pad2_(entry.month),
        pad2_(entry.day),
        entry.deposit ? entry.deposit : '',
        entry.withdraw ? entry.withdraw : '',
        entry.desc || '',
        entry.memo || '',
      ];
    });
    sheet.getRange(targetStartRow, startCol1 + 1, list.length, 2).setNumberFormat('@');
    sheet.getRange(targetStartRow, startCol1, list.length, 7).setValues(mainRows);

    // 871행 이후 등 수식이 비어 있는 행일 때만 코드/정렬기준 값 채움
    const ijRange = sheet.getRange(targetStartRow, startCol1 + 7, list.length, 2);
    const existingFormulas = ijRange.getFormulas();
    const existingValues = ijRange.getValues();
    list.forEach(function (entry, idx) {
      if (!existingFormulas[idx][0] && !existingValues[idx][0]) {
        sheet.getRange(targetStartRow + idx, startCol1 + 7).setValue(entry.code);
      }
      if (!existingFormulas[idx][1] && !existingValues[idx][1]) {
        sheet.getRange(targetStartRow + idx, startCol1 + 8).setValue(entry.sortKey || '');
      }
    });
  });
}

function isSameEntryRow_(parsed, target) {
  return (
    parsed &&
    parsed.month === Number(target.month) &&
    parsed.day === Number(target.day) &&
    parsed.code === String(target.code) &&
    parsed.deposit === (Number(target.deposit) || 0) &&
    parsed.withdraw === (Number(target.withdraw) || 0) &&
    parsed.desc === String(target.desc || '').trim() &&
    parsed.memo === String(target.memo || '').trim()
  );
}

/**
 * 시트 내용(날짜·통장·금액·내역·비고)으로 대상 행을 찾아 삭제 (ID 열 불필요)
 */
function deleteMatchedRows_(entryId, _transferGroupId, matchEntries, touchedYears) {
  const ss = getTargetSpreadsheet_();
  const codeMaster = readCodeMaster_();
  const codeByName = {};
  codeMaster.forEach(function (c) {
    codeByName[c.name] = c.code;
  });

  if (matchEntries && matchEntries.length > 0) {
    matchEntries.forEach(function (target) {
      const sheet = ss.getSheetByName(target.year + '사용일지');
      if (!sheet) return;
      const rows = sheet.getDataRange().getValues();
      if (rows.length < 2) return;
      const layout = detectLayout_(rows);

      for (let i = rows.length - 1; i >= layout.startRow - 1; i--) {
        const parsed = parseRowEntry_(rows[i], i, Number(target.year), layout, codeByName);
        if (isSameEntryRow_(parsed, target)) {
          sheet.deleteRow(i + 1);
          if (touchedYears) touchedYears[String(target.year)] = true;
          break;
        }
      }
    });
    return;
  }

  if (!entryId) return;
  getSupportedYears_(ss).forEach(function (year) {
    const sheet = ss.getSheetByName(year + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;
    const layout = detectLayout_(rows);

    for (let i = rows.length - 1; i >= layout.startRow - 1; i--) {
      if (year + '-row-' + (i + 1) === entryId) {
        sheet.deleteRow(i + 1);
        if (touchedYears) touchedYears[String(year)] = true;
        break;
      }
    }
  });
}

function sortTouchedSheets_(touchedYears) {
  const deferredYears = [];
  if (!AUTO_SORT_ON_SYNC) return deferredYears;
  const keys = Object.keys(touchedYears || {});
  if (keys.length === 0) return deferredYears;

  SpreadsheetApp.flush();
  const ss = getTargetSpreadsheet_();
  keys.forEach(function (yearKey) {
    const sheet = ss.getSheetByName(yearKey + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;
    const layout = detectLayout_(rows);
    if (layout.isSixCol) return;

    const lastDataRow = findLastDataRow_(rows, layout);
    if (lastDataRow < layout.startRow) return;

    // PC에서 미완성 행을 입력 중이라면 정렬을 보류해 작업 충돌 방지
    if (hasIncompletePcRow_(rows, layout, lastDataRow)) {
      deferredYears.push(Number(yearKey) || yearKey);
      return;
    }

    const filter = sheet.getFilter();
    const filterRange = filter ? filter.getRange() : null;
    if (filter) {
      filter.remove();
    }

    const sortCol1 = layout.colOffset + 9; // J열(10)
    const colCount = Math.max(sheet.getLastColumn(), layout.colOffset + 9);
    sheet
      .getRange(layout.startRow, 1, lastDataRow - (layout.startRow - 1), colCount)
      .sort({ column: sortCol1, ascending: true });

    if (filterRange) {
      filterRange.createFilter();
    }
  });
  return deferredYears;
}
