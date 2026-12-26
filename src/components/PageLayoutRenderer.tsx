import React from 'react';
import {
  AlertTriangle,
  BarChart2,
  CheckSquare,
  ExternalLink,
  FileText,
  Info,
  Sparkles,
} from 'lucide-react';
import type {
  AppUser,
  PageElementConfig,
  PageElementTone,
  PageLayoutConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import {
  computeDynamicMetric,
  getGridSpanClass,
  isSafeExternalUrl,
} from '../utils/pageLayout.ts';

interface CustomElementCardProps {
  element: PageElementConfig;
  transactions: TransactionRecord[];
  counters?: SystemCountersState;
  user?: AppUser;
}

const TONE_ACCENT_ICON: Record<PageElementTone, string> = {
  emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  indigo: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
  amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  cyan: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400',
  slate: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
  red: 'bg-red-500/12 text-red-600 dark:text-red-400',
};

const TONE_VALUE_TEXT: Record<PageElementTone, string> = {
  emerald: 'text-emerald-600 dark:text-emerald-400',
  indigo: 'text-indigo-600 dark:text-indigo-400',
  amber: 'text-amber-600 dark:text-amber-400',
  cyan: 'text-cyan-600 dark:text-cyan-400',
  slate: 'text-slate-900 dark:text-white',
  red: 'text-red-600 dark:text-red-400',
};

const TONE_NOTICE_BORDER: Record<PageElementTone, string> = {
  emerald: 'border-emerald-300/70 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30',
  indigo: 'border-indigo-300/70 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30',
  amber: 'border-amber-300/70 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30',
  cyan: 'border-cyan-300/70 dark:border-cyan-800/80 bg-cyan-50/70 dark:bg-cyan-950/30',
  slate: 'border-[var(--border-subtle)] bg-[var(--surface-bg)]',
  red: 'border-red-300/70 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/30',
};

export const CustomElementCard: React.FC<CustomElementCardProps> = ({
  element,
  transactions,
  counters,
  user,
}) => {
  const tone: PageElementTone = element.tone ?? 'emerald';

  if (element.kind === 'kpi') {
    const metric = computeDynamicMetric({
      metricKey: element.metricKey,
      transactions,
      counters,
      user,
    });
    return (
      <section className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {element.title}
          </p>
          <p className={`mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${TONE_VALUE_TEXT[tone]}`}>
            {metric.value}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {element.subtitle || metric.hint}
          </p>
        </div>
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${TONE_ACCENT_ICON[tone]}`}>
          <BarChart2 className="h-6 w-6" />
        </div>
      </section>
    );
  }

  if (element.kind === 'notice') {
    const NoticeIcon = tone === 'red' || tone === 'amber' ? AlertTriangle : Info;
    return (
      <section className={`rounded-2xl border p-5 flex items-start gap-3.5 h-full ${TONE_NOTICE_BORDER[tone]}`}>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_ACCENT_ICON[tone]}`}>
          <NoticeIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {element.title}
          </h3>
          {element.subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{element.subtitle}</p>
          )}
          {element.content && (
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {element.content}
            </p>
          )}
        </div>
      </section>
    );
  }

  if (element.kind === 'checklist') {
    const lines = (element.content || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return (
      <section className="enterprise-card rounded-2xl p-5 space-y-3 h-full">
        <div className="flex items-center gap-2.5">
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE_ACCENT_ICON[tone]}`}>
            <CheckSquare className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              {element.title}
            </h3>
            {element.subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{element.subtitle}</p>
            )}
          </div>
        </div>
        {lines.length > 0 && (
          <ul className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            {lines.map((line, idx) => (
              <li
                key={`${element.id}-step-${idx}`}
                className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-bold tabular-nums">
                  {(idx + 1).toLocaleString('ar-EG')}
                </span>
                <span className="leading-relaxed">{line}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (element.kind === 'link') {
    const safeHref = element.url && isSafeExternalUrl(element.url) ? element.url : undefined;
    return (
      <section className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_ACCENT_ICON[tone]}`}>
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {element.title}
            </h3>
            {element.subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {element.subtitle}
              </p>
            )}
          </div>
        </div>
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 px-4 text-xs font-bold"
          >
            <span>فتح الرابط</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : (
          <span className="text-xs text-slate-400 shrink-0">رابط غير مضبوط</span>
        )}
      </section>
    );
  }

  if (element.kind === 'signature') {
    return (
      <section className="enterprise-card rounded-2xl p-6 text-center h-full flex flex-col justify-center space-y-2.5">
        {element.subtitle && (
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 print:text-slate-800">
            {element.subtitle}
          </p>
        )}
        <p className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white print:text-slate-950">
          {element.title}
        </p>
        {element.content && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {element.content}
          </p>
        )}
        <div className="mx-auto w-36 border-b border-dashed border-slate-300 dark:border-slate-700 print:border-slate-400 pt-4" />
      </section>
    );
  }

  // Default: 'text'
  return (
    <section className="enterprise-card rounded-2xl p-5 space-y-2.5 h-full">
      <div className="flex items-center gap-2.5">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE_ACCENT_ICON[tone]}`}>
          <FileText className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {element.title}
          </h3>
          {element.subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{element.subtitle}</p>
          )}
        </div>
      </div>
      {element.content && (
        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line border-t border-[var(--border-subtle)] pt-3">
          {element.content}
        </p>
      )}
    </section>
  );
};

interface ConfigurablePageGridProps {
  layout: PageLayoutConfig;
  renderBuiltin: (element: PageElementConfig) => React.ReactNode;
  transactions: TransactionRecord[];
  counters?: SystemCountersState;
  user?: AppUser;
  className?: string;
}

export const ConfigurablePageGrid: React.FC<ConfigurablePageGridProps> = ({
  layout,
  renderBuiltin,
  transactions,
  counters,
  user,
  className = '',
}) => {
  const visibleElements = layout.elements.filter((el) => el.visible);

  if (visibleElements.length === 0) {
    return (
      <div className="enterprise-card rounded-2xl border-dashed p-10 text-center space-y-2">
        <p className="font-display text-base font-bold text-slate-800 dark:text-slate-200">
          جميع عناصر هذه الصفحة مخفية أو محذوفة حالياً
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          يمكن لمدير النظام إضافة عناصر جديدة أو استعادة الهيكل الافتراضي من زر «التحكم بالعناصر» بالأعلى.
        </p>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-12 gap-6 items-stretch ${className}`}>
      {visibleElements.map((el) => {
        const spanClass = getGridSpanClass(el);
        if (el.kind === 'builtin') {
          const rendered = renderBuiltin(el);
          if (rendered === null || rendered === undefined) return null;
          return (
            <div key={el.id} className={spanClass}>
              {rendered}
            </div>
          );
        }
        return (
          <div key={el.id} className={spanClass}>
            <CustomElementCard
              element={el}
              transactions={transactions}
              counters={counters}
              user={user}
            />
          </div>
        );
      })}
    </div>
  );
};
