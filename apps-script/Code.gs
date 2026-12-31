/**
 * 우리집 공동 가계부 — Google Apps Script 웹앱 (4단계 사본 시트 연동용)
 *
 * [중요 보안 규칙]
 * - 반드시 원본이 아닌 '사본' 스프레드시트(가계부_사본_테스트)에서 먼저 테스트하세요.
 * - 접속 암호(LEDGER_PIN)는 코드에 적지 말고, Apps Script 프로젝트 설정 > 스크립트 속성에 저장하세요.
 */

const CODE_MASTER_SHEET = '코드마스터';
const SUPPORTED_YEARS = [2025, 2026, 2027];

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
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyPin_(body.pin || '');

    const action = body.action;
    if (action === 'batchSync') {
      const ops = Array.isArray(body.ops) ? body.ops : [];
      ops.forEach(function (op) {
        if (!op || !op.type) return;
        if (op.type === 'addEntries') {
          appendEntries_(op.entries || []);
        } else if (op.type === 'updateByGroupOrId') {
          deleteByGroupOrId_(op.entryId || '', op.transferGroupId || '');
          appendEntries_(op.entries || []);
        } else if (op.type === 'deleteByGroupOrId') {
          deleteByGroupOrId_(op.entryId || '', op.transferGroupId || '');
        }
      });
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'addEntries') {
      appendEntries_(body.entries || []);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'updateByGroupOrId') {
      deleteByGroupOrId_(body.entryId || '', body.transferGroupId || '');
      appendEntries_(body.entries || []);
      return jsonResponse_({ ok: true, entries: readAllEntries_() });
    }
    if (action === 'deleteByGroupOrId') {
      deleteByGroupOrId_(body.entryId || '', body.transferGroupId || '');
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

const DEFAULT_CODE_MASTER = [
  { code: 'A', name: '저금통장', group: '공동 통장', memo: '토스(TOGETHER)', active: true, sortOrder: 1 },
  { code: 'B', name: '여행통장', group: '공동 통장', memo: '토스(행복하자)', active: true, sortOrder: 2 },
  { code: 'C', name: '생활비현금', group: '공동 통장', memo: '카카오(생활비)', active: true, sortOrder: 3 },
  { code: 'D', name: '비상금', group: '공동 통장', memo: '토스(TOGETHER 보관)', active: true, sortOrder: 4 },
  { code: 'E', name: '적금', group: '저축 · 투자', memo: '적금 계좌', active: true, sortOrder: 5 },
  { code: 'F', name: '투자', group: '저축 · 투자', memo: '투자 계좌', active: true, sortOrder: 6 },
];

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
 * YYYY사용일지 탭 읽기 (2025 6열 / 2026~2027 9열 + 선택적 J열 행ID, K열 묶음ID 지원)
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
    if (rows.length <= 1) return;

    const isSixCol = rows[0].length <= 6 || String(rows[0][1]).trim() === '년월';
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0] && !r[5]) continue;

      const typeName = String(r[0] || '').trim();
      let month = 1;
      if (isSixCol) {
        const ymDigits = String(r[1] || '').replace(/\D/g, '');
        month = ymDigits.length >= 6 ? Number(ymDigits.slice(4, 6)) : Number(ymDigits) || 1;
      } else {
        month = Number(r[1]) || 1;
      }
      const day = Number(r[2]) || 1;
      const deposit = Number(r[3]) || 0;
      const withdraw = Number(r[4]) || 0;
      const desc = String(r[5] || '').trim();
      const memo = isSixCol ? '' : String(r[6] || '').trim();
      const explicitCode = isSixCol ? '' : String(r[7] || '').trim();
      const code = explicitCode || codeByName[typeName] || 'A';
      const sortKey =
        (!isSixCol && r[8] ? String(r[8]).trim() : '') ||
        String(month).padStart(2, '0') + String(day).padStart(2, '0') + code;

      all.push({
        id: String((!isSixCol && r[9]) || year + '-row-' + (i + 1)),
        year: year,
        month: month,
        day: day,
        code: code,
        deposit: deposit,
        withdraw: withdraw,
        desc: desc,
        memo: memo,
        sortKey: sortKey,
        transferGroupId: String((!isSixCol && r[10]) || ''),
      });
    }
  });
  return all;
}

/**
 * YYYY 시트 B3~N15 PC 월 정산 영역 읽기 전용 조회
 * - 행3: 헤더 (B3=월, C3~G3=상민 항목, H3=상민 남은돈, I3~M3=은지 항목, N3=은지 남은돈)
 * - 행4~15: 1월~12월 (월급은 +, 나머지 지출/이체는 - 부호로 정규화)
 */
function readAllPcPlans_() {
  const ss = getTargetSpreadsheet_();
  const plans = [];

  SUPPORTED_YEARS.forEach(function (year) {
    const sheet = ss.getSheetByName(String(year));
    if (!sheet) return;
    const block = sheet.getRange('B3:N15').getValues();
    if (!block || block.length < 2) return;

    const headers = block[0].map(function (h) {
      return String(h || '').trim();
    });

    for (let rIdx = 1; rIdx < block.length; rIdx++) {
      const row = block[rIdx];
      const month = Number(String(row[0] || '').replace(/\D/g, ''));
      if (!month || month < 1 || month > 12) continue;

      const sangmin = [];
      const eunji = [];
      let hasAnyValue = false;

      // 상민 영역: index 1(C:월급) ~ 5(G:여행통장), index 6(H)은 남은돈 계산열이므로 제외
      for (let c = 1; c <= 5; c++) {
        const label = headers[c];
        const rawVal = Number(row[c]) || 0;
        if (rawVal !== 0) hasAnyValue = true;
        if (!label) continue;
        const signed = c === 1 ? Math.abs(rawVal) : -Math.abs(rawVal);
        sangmin.push({ label: label.replace(/^상민\s+/, ''), amount: signed });
      }

      // 은지 영역: index 7(I:월급) ~ 11(M:여행통장), index 12(N)은 남은돈 계산열이므로 제외
      for (let c = 7; c <= 11; c++) {
        const label = headers[c];
        const rawVal = Number(row[c]) || 0;
        if (rawVal !== 0) hasAnyValue = true;
        if (!label) continue;
        const signed = c === 7 ? Math.abs(rawVal) : -Math.abs(rawVal);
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

function appendEntries_(entries) {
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
    const typeName = nameByCode[entry.code] || entry.code;
    groupedByYear[key].push([
      typeName,
      entry.month,
      entry.day,
      entry.deposit || 0,
      entry.withdraw || 0,
      entry.desc || '',
      entry.memo || '',
      entry.code,
      entry.sortKey || '',
      entry.id || '',
      entry.transferGroupId || '',
    ]);
  });

  Object.keys(groupedByYear).forEach(function (yearKey) {
    const sheet = ss.getSheetByName(yearKey + '사용일지');
    if (!sheet) {
      throw new Error(yearKey + '사용일지 탭을 찾을 수 없습니다.');
    }
    const rowsToAdd = groupedByYear[yearKey];
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAdd.length, 11).setValues(rowsToAdd);
  });
}

function deleteByGroupOrId_(entryId, transferGroupId) {
  const ss = getTargetSpreadsheet_();
  SUPPORTED_YEARS.forEach(function (year) {
    const sheet = ss.getSheetByName(year + '사용일지');
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      const rowId = String(rows[i][9] || '');
      const rowGroupId = String(rows[i][10] || '');
      const matchGroup = transferGroupId && rowGroupId === transferGroupId;
      const matchId = entryId && rowId === entryId;
      if (matchGroup || matchId) {
        sheet.deleteRow(i + 1);
      }
    }
  });
}
