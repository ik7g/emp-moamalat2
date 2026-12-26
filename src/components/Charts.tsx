import React from 'react';

export interface ChartDataPoint {
  label: string;
  value: number;
  secondary?: number;
}

export const VerticalBarChart: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDataPoint[];
  emptyText?: string;
}> = ({ title, subtitle, data, emptyText = 'لا توجد بيانات لعرضها حتى الآن.' }) => {
  const maxValue = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="enterprise-card rounded-2xl p-5 sm:p-6">
      <div className="mb-4">
        <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>

      {data.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-sm text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-[320px] items-end gap-3 h-52 pt-6 px-2">
            {data.map((point, idx) => {
              const pct = Math.max(6, Math.round((point.value / maxValue) * 100));
              return (
                <div
                  key={`${point.label}-${idx}`}
                  className="group flex flex-1 min-w-[36px] flex-col items-center gap-2 h-full justify-end"
                >
                  <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    {point.value.toLocaleString('ar-EG')}
                  </span>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-xl bg-[var(--accent-primary)] transition-all duration-300 group-hover:opacity-85"
                      style={{ height: `${pct}%` }}
                      title={`${point.label}: ${point.value}`}
                    />
                  </div>
                  <span className="max-w-[72px] truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const HorizontalRankingChart: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDataPoint[];
  emptyText?: string;
}> = ({ title, subtitle, data, emptyText = 'لا توجد بيانات لعرضها.' }) => {
  const maxValue = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="enterprise-card rounded-2xl p-5 sm:p-6">
      <div className="mb-4">
        <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>

      {data.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-sm text-slate-500 dark:text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3.5">
          {data.map((item, idx) => {
            const pct = Math.max(4, Math.round((item.value / maxValue) * 100));
            return (
              <div key={`${item.label}-${idx}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.label}
                  </span>
                  <span className="tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                    {item.value.toLocaleString('ar-EG')} معاملة
                    {typeof item.secondary === 'number'
                      ? ` · ${item.secondary.toLocaleString('ar-EG')} سجل`
                      : ''}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      idx === 0
                        ? 'bg-emerald-500 dark:bg-emerald-400'
                        : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
