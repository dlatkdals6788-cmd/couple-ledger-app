import type { ReactNode } from 'react';

interface PcWorkspaceHeaderProps {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
}

/**
 * PC 워크스페이스 공통 상단 헤더 (전 화면 동일 높이 96px 고정)
 * - 1줄: 좌측 제목
 * - 2줄: 좌측 연월/기간 컨트롤(선택) · 우측 요약 KPI(선택)
 */
export function PcWorkspaceHeader({
  title,
  left,
  right,
  className = '',
}: PcWorkspaceHeaderProps) {
  return (
    <header
      className={`h-[96px] px-6 py-3.5 border-b border-[#e8e8e5] dark:border-[#2f2f2f] bg-white dark:bg-[#191919] flex flex-col justify-between shrink-0 ${className}`}
    >
      <h1 className="text-xl font-bold tracking-tight text-[#37352f] dark:text-[#e6e6e4] leading-7 truncate">
        {title}
      </h1>
      <div className="flex items-center justify-between gap-4 min-h-[34px]">
        <div className="flex items-center gap-2 min-w-0">{left ?? <span />}</div>
        <div className="flex items-center gap-4 text-xs tabular-nums shrink-0">{right}</div>
      </div>
    </header>
  );
}

interface PcHeaderKpiProps {
  label: string;
  value: string;
  tone?: 'in' | 'out' | 'neutral' | 'positive' | 'negative';
}

export function PcHeaderKpi({ label, value, tone = 'neutral' }: PcHeaderKpiProps) {
  const colorClass =
    tone === 'in'
      ? 'text-[#1c7ed6] dark:text-[#74c0fc]'
      : tone === 'out' || tone === 'negative'
        ? 'text-[#c92a2a] dark:text-[#ff8787]'
        : tone === 'positive'
          ? 'text-[#2b6f47] dark:text-[#57c283]'
          : 'text-[#37352f] dark:text-white';

  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <span className="text-[#787774] dark:text-[#9b9a97]">{label}</span>
      <span className={`font-bold ${colorClass}`}>{value}</span>
    </div>
  );
}
