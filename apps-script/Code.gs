/**
 * PC 시트 [CLEAR] 버튼용 자동 정렬 스크립트 (Code.gs)
 *
 * - 기존 기능(3행부터 J열 정렬기준 오름차순 정렬)을 유지하면서
 *   모바일 앱 연동용 행ID(K열), 묶음ID(L열)까지 함께 묶어 정렬합니다.
 * - 아래쪽에 미리 채워진 빈 수식 행들은 위로 올라오지 않도록
 *   실제 거래가 입력된 마지막 행까지만 정렬합니다.
 */
function autoSortByJ() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow < 3) return;

  // B열(유형)과 G열(내역) 기준으로 실제 거래가 있는 마지막 행 찾기
  var dataCheck = sheet.getRange(3, 2, lastRow - 2, 6).getValues();
  var lastDataRow = 2;
  for (var i = dataCheck.length - 1; i >= 0; i--) {
    var bVal = String(dataCheck[i][0] || '').trim(); // B열(유형)
    var gVal = String(dataCheck[i][5] || '').trim(); // G열(내역)
    if (bVal !== '' || gVal !== '') {
      lastDataRow = i + 3;
      break;
    }
  }

  if (lastDataRow < 3) return;

  // 중간에 내용만 지워진 빈 행이 있다면 행 자체를 정리 (빈 행이 위로 정렬되는 현상 방지)
  for (var r = lastDataRow; r >= 3; r--) {
    var rowCheck = dataCheck[r - 3];
    if (String(rowCheck[0] || '').trim() === '' && String(rowCheck[5] || '').trim() === '') {
      sheet.deleteRow(r);
      lastDataRow--;
    }
  }

  if (lastDataRow >= 3) {
    // A열~L열(행ID, 묶음ID 포함 12개 열)을 J열(10번째 열, 정렬기준) 오름차순 정렬
    var colCount = Math.max(sheet.getLastColumn(), 12);
    var range = sheet.getRange(3, 1, lastDataRow - 2, colCount);
    range.sort({ column: 10, ascending: true });
  }
}
