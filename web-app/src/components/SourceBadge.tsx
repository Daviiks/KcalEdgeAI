import React from 'react';
import { Cloud, Cpu, Database } from 'lucide-react';
import { ExecutionSource } from '../data/types';

export function getSourceMeta(source: ExecutionSource): {
  label: string;
  shortLabel: string;
  dotClass: string;
  pillClass: string;
} {
  switch (source) {
    case 'on-device-nano':
      return {
        label: 'On-Device • Gemini Nano 4',
        shortLabel: 'Nano 4 Edge',
        dotClass: 'bg-emerald-500',
        pillClass:
          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      };
    case 'cloud-gemini-flash':
      return {
        label: 'Cloud • Gemini 3.5 Flash-Lite',
        shortLabel: 'Cloud Gemini',
        dotClass: 'bg-indigo-500',
        pillClass:
          'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
      };
    case 'local-catalog-edge':
    default:
      return {
        label: 'Local Edge Catalog',
        shortLabel: 'Edge Catalog',
        dotClass: 'bg-slate-400',
        pillClass:
          'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25'
      };
  }
}

interface SourceBadgeProps {
  source: ExecutionSource;
  latencyMs?: number | null;
  compact?: boolean;
}

export const SourceBadge: React.FC<SourceBadgeProps> = ({
  source,
  latencyMs,
  compact = false
}) => {
  const meta = getSourceMeta(source);
  const Icon =
    source === 'cloud-gemini-flash'
      ? Cloud
      : source === 'on-device-nano'
        ? Cpu
        : Database;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.pillClass}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
      {latencyMs !== undefined && latencyMs !== null && latencyMs > 0 && (
        <span className="font-mono opacity-80">• {latencyMs}ms</span>
      )}
    </span>
  );
};
