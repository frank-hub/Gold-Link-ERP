import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusTagProps {
  label: string;
  tone: Tone;
  showIcon?: boolean;
}

const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-[#ECFDF5] text-[#116B43] border-[#A7F3D0]',
  warning: 'bg-[#FEF7E6] text-[#9E6E08] border-[#F6D68B]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  info: 'bg-[#EAF7FA] text-[#0E6D87] border-[#B4E3EE]',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const StatusTag: React.FC<StatusTagProps> = ({ label, tone, showIcon = true }) => {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
      ? Clock
      : tone === 'danger'
      ? AlertTriangle
      : tone === 'info'
      ? CheckCircle2
      : XCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {showIcon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
};
