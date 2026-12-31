import type {
  CodeMasterItem,
  JournalEntry,
  PcMonthlySettlementPlan,
} from '../types/ledger';
import { generateSortKey } from '../domain/sortKey';

/**
 * 읽기 전용 코드마스터 시드 (Google 시트 [코드마스터] 탭과 동일 구조)
 * 1~3단계에서는 읽기 전용 시드로 사용하며, 4단계에서 사본 시트와 동기화합니다.
 */
export const CODE_MASTER_SEED: readonly CodeMasterItem[] = Object.freeze([
  { code: 'A', name: '저금통장', group: '공동 통장', memo: '토스(TOGETHER)', active: true, sortOrder: 1 },
  { code: 'B', name: '여행통장', group: '공동 통장', memo: '토스(행복하자)', active: true, sortOrder: 2 },
  { code: 'C', name: '생활비현금', group: '공동 통장', memo: '카카오(생활비)', active: true, sortOrder: 3 },
  { code: 'D', name: '비상금', group: '공동 통장', memo: '토스(TOGETHER 보관)', active: true, sortOrder: 4 },
  { code: 'E', name: '적금', group: '저축 · 투자', memo: '적금 계좌', active: true, sortOrder: 5 },
  { code: 'F', name: '투자', group: '저축 · 투자', memo: '투자 계좌', active: true, sortOrder: 6 },
]);

function row(
  id: string,
  year: number,
  month: number,
  day: number,
  code: CodeMasterItem['code'],
  deposit: number,
  withdraw: number,
  desc: string,
  memo = '',
  transferGroupId = '',
): JournalEntry {
  return {
    id,
    year,
    month,
    day,
    code,
    deposit,
    withdraw,
    desc,
    memo,
    sortKey: generateSortKey(month, day, code),
    transferGroupId,
  };
}

/**
 * 100% 가짜(더미) 거래 원장 시드
 * - 실제 급여/잔액/카드 결제 금액/상호명/여행지는 일절 포함하지 않습니다.
 */
export function createSeedEntries(): JournalEntry[] {
  return [
    // 2025년 초기 구조 예시
    row('seed-2025-1', 2025, 12, 10, 'D', 1000000, 0, '샘플 비상금 파킹(2025)', '초기예시'),
    // 2026년 12월 이월 예시
    row('seed-2026-1', 2026, 12, 15, 'A', 2000000, 0, '전년 이월 잔액 예시', '샘플'),
    row('seed-2026-2', 2026, 12, 15, 'D', 9000000, 0, '비상금 파킹 이월 예시', '샘플'),
    row('seed-2026-3', 2026, 12, 20, 'B', 300000, 0, '여행통장 이월 예시', '샘플'),
    // 2027년 1월 가짜 예시
    row('seed-2027-01', 2027, 1, 5, 'A', 2500000, 0, '남은돈 입금 예시', '현금주의'),
    row('seed-2027-02', 2027, 1, 5, 'C', 0, 35000, '테스트 식료품', '장보기'),
    row('seed-2027-03', 2027, 1, 6, 'A', 0, 200000, '여행통장 월 이체(2인)', '이체', 'tr-seed-01'),
    row('seed-2027-04', 2027, 1, 6, 'B', 200000, 0, '저금통장에서 여행 이체', '이체', 'tr-seed-01'),
    row('seed-2027-05', 2027, 1, 6, 'A', 0, 400000, '정기 적금 이체 예시', '이체', 'tr-seed-02'),
    row('seed-2027-06', 2027, 1, 6, 'E', 400000, 0, '저금통장에서 적금 이체', '이체', 'tr-seed-02'),
    row('seed-2027-07', 2027, 1, 10, 'A', 0, 300000, '생활비현금 채우기 예시', '이체', 'tr-seed-03'),
    row('seed-2027-08', 2027, 1, 10, 'C', 300000, 0, '저금통장에서 생활비 보충', '이체', 'tr-seed-03'),
    row('seed-2027-09', 2027, 1, 12, 'C', 0, 45000, '테스트 마트 장보기', '식비 예시'),
    row('seed-2027-10', 2027, 1, 12, 'C', 0, 15000, '샘플 베이커리', '간식 예시'),
    row('seed-2027-11', 2027, 1, 16, 'B', 0, 80000, '샘플 나들이 식비', '여행 예시'),
    row('seed-2027-12', 2027, 1, 20, 'A', 0, 500000, '투자 계좌 이체 예시', '이체', 'tr-seed-04'),
    row('seed-2027-13', 2027, 1, 20, 'F', 500000, 0, '저금통장에서 투자 이체', '이체', 'tr-seed-04'),
    row('seed-2027-14', 2027, 1, 25, 'C', 0, 32000, '테스트 생활용품', '장보기'),
    row('seed-2027-15', 2027, 1, 25, 'A', 12000, 0, '샘플 통장 이자'),
    // 2027년 2월 가짜 예시
    row('seed-2027-16', 2027, 2, 5, 'A', 2400000, 0, '2월 남은돈 입금 예시', '현금주의'),
    row('seed-2027-17', 2027, 2, 10, 'C', 0, 55000, '테스트 마트 2월'),
  ];
}

/**
 * PC 시트 B3~N16 월 정산 계산(읽기 전용 조회) 더미 데이터
 */
export function createSeedPcMonthlyPlans(): PcMonthlySettlementPlan[] {
  return [
    {
      year: 2027,
      month: 1,
      sangmin: [
        { label: '월급', amount: 3000000 },
        { label: '신용카드(현대)', amount: -500000 },
        { label: '대출', amount: -700000 },
        { label: '적금', amount: -400000 },
        { label: '여행통장 보내자', amount: -100000 },
      ],
      eunji: [
        { label: '월급', amount: 2800000 },
        { label: '고정지출', amount: -300000 },
        { label: '신용카드(삼성)', amount: -900000 },
        { label: '용돈', amount: -300000 },
        { label: '여행통장 보내자', amount: -100000 },
      ],
    },
    {
      year: 2027,
      month: 2,
      sangmin: [
        { label: '월급', amount: 3000000 },
        { label: '신용카드(현대)', amount: -550000 },
        { label: '대출', amount: -700000 },
        { label: '적금', amount: -400000 },
        { label: '여행통장 보내자', amount: -100000 },
      ],
      eunji: [
        { label: '월급', amount: 2800000 },
        { label: '고정지출', amount: -300000 },
        { label: '신용카드(삼성)', amount: -950000 },
        { label: '용돈', amount: -300000 },
        { label: '여행통장 보내자', amount: -100000 },
      ],
    },
  ];
}
