import type { NoteStatus } from '@/types';

export interface StatusMeta {
  value: NoteStatus;
  label: string;
  shortLabel: string;
  dotClass: string;
  pillClass: string;
  activeButtonClass: string;
  borderAccentClass: string;
}

export const STATUS_META_LIST: readonly StatusMeta[] = [
  {
    value: 'highlight',
    label: '重点',
    shortLabel: '重点',
    dotClass: 'bg-amber-400',
    pillClass:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
    activeButtonClass:
      'bg-amber-500 text-white border-amber-600 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400',
    borderAccentClass: 'border-l-amber-400',
  },
  {
    value: 'question',
    label: '疑问',
    shortLabel: '疑问',
    dotClass: 'bg-orange-500',
    pillClass:
      'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-500/40',
    activeButtonClass:
      'bg-orange-500 text-white border-orange-600 dark:bg-orange-500 dark:text-slate-950 dark:border-orange-400',
    borderAccentClass: 'border-l-orange-500',
  },
  {
    value: 'deep_dive',
    label: '待深挖',
    shortLabel: '深挖',
    dotClass: 'bg-blue-500',
    pillClass:
      'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/20 dark:text-blue-200 dark:border-blue-500/40',
    activeButtonClass:
      'bg-blue-600 text-white border-blue-700 dark:bg-blue-500 dark:text-slate-950 dark:border-blue-400',
    borderAccentClass: 'border-l-blue-500',
  },
  {
    value: 'resolved',
    label: '已掌握',
    shortLabel: '掌握',
    dotClass: 'bg-emerald-500',
    pillClass:
      'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/40',
    activeButtonClass:
      'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400',
    borderAccentClass: 'border-l-emerald-500',
  },
] as const;

export const STATUS_META_MAP: Readonly<Record<NoteStatus, StatusMeta>> = {
  highlight: STATUS_META_LIST[0]!,
  question: STATUS_META_LIST[1]!,
  deep_dive: STATUS_META_LIST[2]!,
  resolved: STATUS_META_LIST[3]!,
};
