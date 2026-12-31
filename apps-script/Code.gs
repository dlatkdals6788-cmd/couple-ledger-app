/**
 * PC 시트 [CLEAR] 버튼용 자동 정렬 스크립트 (Code.gs)
 *
 * - 기존 기능(3행부터 J열 정렬기준 오름차순 정렬)을 유지합니다.
 * - 아래쪽에 미리 채워진 빈 수식 행들은 위로 올라오지 않도록
 *   실제 거래가 입력된 마지막 행까지만 깔끔하게 정렬합니다.
 * - 별도의 앱 전용 ID 열(K/L열) 없이 기존 A~J열만 사용합니다.
 */
function autoSortByJ() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();
  var name = sheet ? sheet.getName() : '';
  if (name.slice(-4) !== '사용일지') {
    SpreadsheetApp.getUi().alert('YYYY사용일지 탭에서만 [CLEAR] 정렬을 사용할 수 있습니다.');
    return;
  }

  var jHeader = String(sheet.getRange(2, 10).getValue() || '').trim();
  if (jHeader !== '정렬기준') {
    SpreadsheetApp.getUi().alert('이 탭(' + name + ')에는 J열 [정렬기준] 컬럼이 없어 자동 정렬 대상이 아닙니다.');
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 3) return;

  // 필터가 켜져 있어 숨겨진 행이 있으면 정렬이 어긋날 수 있으므로 필터 범위를 보존해 초기화 후 정렬
  var filter = sheet.getFilter();
  var filterRange = filter ? filter.getRange() : null;
  if (filter) {
    filter.remove();
  }

  // B열(유형)과 G열(내역) 기준으로 실제 거래가 있는 마지막 행 찾기
  var dataCheck = sheet.getRange(3, 2, lastRow - 2, 6).getValues();
  var lastDataRow = 2;
  for (var i = dataCheck.length - 1; i >= 0; i--) {
    var bVal = String(dataCheck[i][0] || '').trim();
    var gVal = String(dataCheck[i][5] || '').trim();
    if (bVal !== '' || gVal !== '') {
      lastDataRow = i + 3;
      break;
    }
  }

  if (lastDataRow >= 3) {
    // 중간에 내용만 지워진 빈 행이 있다면 행 자체를 정리 (빈 행이 위로 올라가는 현상 방지)
    for (var r = lastDataRow; r >= 3; r--) {
      var rowCheck = dataCheck[r - 3];
      if (String(rowCheck[0] || '').trim() === '' && String(rowCheck[5] || '').trim() === '') {
        sheet.deleteRow(r);
        lastDataRow--;
      }
    }
  }

  if (lastDataRow >= 3) {
    // A~J열(10개 열)을 J열(정렬기준) 오름차순 정렬
    var colCount = Math.max(sheet.getLastColumn(), 10);
    var range = sheet.getRange(3, 1, lastDataRow - 2, colCount);
    range.sort({ column: 10, ascending: true });
  }

  if (filterRange) {
    filterRange.createFilter();
  }
}
