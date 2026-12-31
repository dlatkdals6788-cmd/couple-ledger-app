/**
 * 우리집 공동 가계부 — 모바일 앱 연동 전용 스크립트 (Webapp.gs)
 *
 * [설치 위치]
 * - Google 시트 상단 메뉴 [확장 프로그램 → Apps Script]에서
 *   기존 Code.gs(autoSortByJ)는 그대로 두고, 새 파일 `Webapp`에 이 코드를 붙여넣으세요.
 *
 * [지원 시트 구조 (자동 판별)]
 * 1) 실제 가계부 / 가계부의 사본:
 *    - 2행 헤더, 3행부터 데이터, A열 여백
 *    - B=유형, C=월, D=일, E=입금, F=출금, G=내역, H=비고, I=유형구분(수식), J=정렬기준(수식), K=행ID, L=묶음ID
 * 2) 테스트 전용 시트(가계부_사본_테스트):
 *    - 1행 헤더, 2행부터 데이터, A열부터 시작
 *
 * [보안 규칙]
 * - 접속 암호(LEDGER_PIN)는 코드에 적지 말고, Apps Script [프로젝트 설정 → 스크립트 속성]에 저장하세요.
 */

const CODE_MASTER_SHEET = '코드마스터';
const SUPPORTED_YEARS = [2025, 2026, 2027];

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
          deleteByGroupOrId_(op.entryId || '', op.transferGroupId || '', touchedYears);
          appendEntries_(op.entries || [], touchedYears);
        } else if (op.type === 'deleteByGroupOrId') {
          deleteByGroupOrId_(op.entryId || '', op.transferGroupId || '', touchedYears);
        }
      });
      sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'addEntries') {
      appendEntries_(body.entries || [], touchedYears);
      sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'updateByGroupOrId') {
      deleteByGroupOrId_(body.entryId || '', body.transferGroupId || '', touchedYears);
      appendEntries_(body.entries || [], touchedYears);
      sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'deleteByGroupOrId') {
      deleteByGroupOrId_(body.entryId || '', body.transferGroupId || '', touchedYears);
      sortTouchedSheets_(touchedYears);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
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
  if (configuredPin && String(providedPin || '') !== String(configuredPin)) {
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

/**
 * 사용일지 시트 레이아웃 자동 판별
 * - 실제 가계부: headerRow=2, startRow=3, colOffset=1 (A열 빈 여백, B열부터 유형)
 * - 테스트 시트: headerRow=1, startRow=2, colOffset=0 (A열부터 유형)
 */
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

/**
 * [코드마스터] 탭 읽기 (탭이 아직 없으면 기본 A~F 매핑 사용)
 */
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

/**
 * YYYY사용일지 탭 읽기 (2025 6열 / 2026~2027 9열 + 행ID/묶음ID 지원)
 */
function readAllEntries_() {
  const ss = getTargetSpreadsheet_();
  const codeMaster = readCodeMaster_();
  const codeByName = {};
  codeMaster.forEach(function (c) {
    codeByName[c.name] = c.code;
  });

  const all = [];
  SUPPORTED_YEARS.forEach(function (year) {
    const sheet = ss.getSheetByName(year + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;

    const layout = detectLayout_(rows);
    const o = layout.colOffset;
    const idIdx = layout.isSixCol ? o + 6 : o + 9;
    const groupIdx = layout.isSixCol ? o + 7 : o + 10;

    for (let i = layout.startRow - 1; i < rows.length; i++) {
      const r = rows[i];
      const typeName = String(r[o + 0] || '').trim();
      const desc = String(r[o + 5] || '').trim();
      if (!typeName && !desc) continue;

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
      // 코드마스터 매핑(통장명->코드)을 최우선 적용하여 2026 적금/투자(E/F)가 오분류되지 않게 처리
      const code = codeByName[typeName] || explicitCode || 'A';
      const sortKey =
        (!layout.isSixCol && r[o + 8] ? String(r[o + 8]).trim() : '') ||
        pad2_(month) + pad2_(day) + code;

      all.push({
        id: String((idIdx < r.length && r[idIdx]) || year + '-row-' + (i + 1)),
        year: year,
        month: month,
        day: day,
        code: code,
        deposit: deposit,
        withdraw: withdraw,
        desc: desc,
        memo: memo,
        sortKey: sortKey,
        transferGroupId: String((groupIdx < r.length && r[groupIdx]) || ''),
      });
    }
  });
  return all;
}

/**
 * YYYY 시트 월 정산 영역(B3~P15) 읽기 전용 조회
 * - 2025/2026/2027 연도마다 컬럼 개수가 달라도 '상민 남은돈', '은지 남은돈' 헤더 기준으로 자동 분리
 */
function readAllPcPlans_() {
  const ss = getTargetSpreadsheet_();
  const plans = [];

  SUPPORTED_YEARS.forEach(function (year) {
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
        plans.push({
          year: year,
          month: month,
          sangmin: sangmin,
          eunji: eunji,
        });
      }
    }
  });

  return plans;
}

/**
 * 실제 거래가 들어있는 마지막 행 번호(1-based) 찾기
 * - 미리 수식이 채워진 빈 행 아래가 아니라, 실제 데이터가 끝나는 바로 다음 행에 추가하기 위함
 */
function findLastDataRow_(sheet, rows, layout) {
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
    const startCol1 = o + 1; // 1-based: B열이면 2
    const targetStartRow = findLastDataRow_(sheet, rows, layout) + 1;
    const list = groupedByYear[yearKey];

    // 행ID/묶음ID 헤더가 없으면 자동 추가
    if (!layout.isSixCol) {
      const idCol1 = o + 10; // K열(11)
      const grpCol1 = o + 11; // L열(12)
      const headerCellId = sheet.getRange(layout.headerRow, idCol1);
      if (!String(headerCellId.getValue() || '').trim()) headerCellId.setValue('행ID');
      const headerCellGrp = sheet.getRange(layout.headerRow, grpCol1);
      if (!String(headerCellGrp.getValue() || '').trim()) headerCellGrp.setValue('묶음ID');
    }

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
      const idRows = list.map(function (entry) {
        return [entry.id || '', entry.transferGroupId || ''];
      });
      sheet.getRange(targetStartRow, startCol1 + 6, idRows.length, 2).setValues(idRows);
      return;
    }

    // 1) B~H(7개 열) 기록 + 월/일 두 자리 텍스트("01") 형식 유지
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

    // 2) I~J열은 기존 시트 수식(=SWITCH / =INDEX / =CONCATENATE)이 있으면 보존, 비어 있을 때만 값 채움
    const ijRange = sheet.getRange(targetStartRow, startCol1 + 7, list.length, 2);
    const existingFormulas = ijRange.getFormulas();
    const existingValues = ijRange.getValues();
    let needsFallbackWrite = false;
    const ijOutput = list.map(function (entry, idx) {
      const hasFormulaI = Boolean(existingFormulas[idx][0]);
      const hasFormulaJ = Boolean(existingFormulas[idx][1]);
      if (!hasFormulaI || !hasFormulaJ) needsFallbackWrite = true;
      return [
        hasFormulaI ? existingFormulas[idx][0] : entry.code,
        hasFormulaJ ? existingFormulas[idx][1] : entry.sortKey || '',
      ];
    });
    if (needsFallbackWrite) {
      ijOutput.forEach(function (pair, idx) {
        if (!existingFormulas[idx][0] && !existingValues[idx][0]) {
          sheet.getRange(targetStartRow + idx, startCol1 + 7).setValue(pair[0]);
        }
        if (!existingFormulas[idx][1] && !existingValues[idx][1]) {
          sheet.getRange(targetStartRow + idx, startCol1 + 8).setValue(pair[1]);
        }
      });
    }

    // 3) K~L열(행ID, 묶음ID) 기록
    const idRows = list.map(function (entry) {
      return [entry.id || '', entry.transferGroupId || ''];
    });
    sheet.getRange(targetStartRow, startCol1 + 9, list.length, 2).setValues(idRows);
  });
}

function deleteByGroupOrId_(entryId, transferGroupId, touchedYears) {
  const ss = getTargetSpreadsheet_();
  SUPPORTED_YEARS.forEach(function (year) {
    const sheet = ss.getSheetByName(year + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;

    const layout = detectLayout_(rows);
    const o = layout.colOffset;
    const idIdx = layout.isSixCol ? o + 6 : o + 9;
    const groupIdx = layout.isSixCol ? o + 7 : o + 10;

    for (let i = rows.length - 1; i >= layout.startRow - 1; i--) {
      const fallbackRowId = year + '-row-' + (i + 1);
      const rowId = String((idIdx < rows[i].length && rows[i][idIdx]) || fallbackRowId);
      const rowGroupId = String((groupIdx < rows[i].length && rows[i][groupIdx]) || '');
      const matchGroup = transferGroupId && rowGroupId === transferGroupId;
      const matchId = entryId && rowId === entryId;
      if (matchGroup || matchId) {
        sheet.deleteRow(i + 1);
        if (touchedYears) touchedYears[String(year)] = true;
      }
    }
  });
}

/**
 * 웹앱에서 추가·수정·삭제 후에도 해당 연도 사용일지를 J열(정렬기준) 순으로 자동 정렬
 */
function sortTouchedSheets_(touchedYears) {
  const keys = Object.keys(touchedYears || {});
  if (keys.length === 0) return;
  SpreadsheetApp.flush();
  const ss = getTargetSpreadsheet_();
  keys.forEach(function (yearKey) {
    const sheet = ss.getSheetByName(yearKey + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    if (rows.length < 2) return;
    const layout = detectLayout_(rows);
    if (layout.isSixCol) return;

    const lastDataRow = findLastDataRow_(sheet, rows, layout);
    if (lastDataRow >= layout.startRow) {
      const sortCol1 = layout.colOffset + 9; // J열(10) 또는 I열(9)
      const colCount = Math.max(sheet.getLastColumn(), layout.colOffset + 11);
      sheet
        .getRange(layout.startRow, 1, lastDataRow - (layout.startRow - 1), colCount)
        .sort({ column: sortCol1, ascending: true });
    }
  });
}
