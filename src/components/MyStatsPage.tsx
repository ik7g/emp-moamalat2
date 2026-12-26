import React, { useMemo } from 'react';
import type {
  AppUser,
  PageElementConfig,
  PageLayoutConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import { getCurrentMonthKey } from '../utils/security.ts';
import { HorizontalRankingChart, VerticalBarChart } from './Charts.tsx';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface MyStatsPageProps {
  user: AppUser;
  currentMonthTransactions: TransactionRecord[];
  counters?: SystemCountersState;
  layout?: PageLayoutConfig;
}

export const MyStatsPage: React.FC<MyStatsPageProps> = ({
  user,
  currentMonthTransactions,
  counters,
  layout,
}) => {
  const myRows = useMemo(
    () => currentMonthTransactions.filter((t) => t.userId === user.uid),
    [currentMonthTransactions, user.uid]
  );

  const totalTransactions = useMemo(
    () => myRows.reduce((sum, r) => sum + r.count, 0),
    [myRows]
  );

  const avgPerSubmission = useMemo(
    () => (myRows.length > 0 ? Math.round((totalTransactions / myRows.length) * 10) / 10 : 0),
    [myRows.length, totalTransactions]
  );

  const highestSingleDay = useMemo(() => {
    if (myRows.length === 0) return 0;
    return Math.max(...myRows.map((r) => r.count));
  }, [myRows]);

  const dailySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of myRows) {
      map.set(r.date, (map.get(r.date) ?? 0) + r.count);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
      .map(([date, value]) => ({
        label: date.slice(5),
        value,
      }));
  }, [myRows]);

  const weekdaySeries = useMemo(() => {
    const map = new Map<string, { value: number; entries: number }>();
    for (const r of myRows) {
      const prev = map.get(r.dayName) ?? { value: 0, entries: 0 };
      map.set(r.dayName, { value: prev.value + r.count, entries: prev.entries + 1 });
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].value - a[1].value)
      .map(([label, d]) => ({ label, value: d.value, secondary: d.entries }));
  }, [myRows]);

  const activeLayout = layout ?? getEffectivePageLayout('my-stats');

  const renderBuiltin = (el: PageElementConfig): React.ReactNode => {
    switch (el.builtinKey) {
      case 'header':
        return (
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {el.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {el.subtitle || `مؤشرات الأداء الخاصة بالموظف ${user.dualName} للشهر الحالي`} ({getCurrentMonthKey()})
            </p>
          </div>
        );

      case 'kpi-my-total':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
              {totalTransactions.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-my-entries':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {myRows.length.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-my-avg':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
              {avgPerSubmission.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-my-peak':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {highestSingleDay.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'chart-daily':
        return (
          <VerticalBarChart
            title={el.title}
            subtitle={el.subtitle || 'آخر 14 يوماً مسجلة في الشهر الحالي'}
            data={dailySeries}
          />
        );

      case 'chart-weekday':
        return (
          <HorizontalRankingChart
            title={el.title}
            subtitle={el.subtitle || 'إجمالي المعاملات وعدد السجلات لكل يوم'}
            data={weekdaySeries}
          />
        );

      case 'kpi-strip':
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">إجمالي المعاملات</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
                {totalTransactions.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">مرات التسجيل</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {myRows.length.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">متوسط السجل</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {avgPerSubmission.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">أعلى دفعة مسجلة</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {highestSingleDay.toLocaleString('ar-EG')}
              </p>
            </div>
          </div>
        );

      case 'charts':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <VerticalBarChart
              title="توزيع معاملاتي اليومي"
              subtitle="آخر 14 يوماً مسجلة في الشهر الحالي"
              data={dailySeries}
            />
            <HorizontalRankingChart
              title="توزيع الإنجاز حسب أيام الأسبوع"
              subtitle="إجمالي المعاملات وعدد السجلات لكل يوم"
              data={weekdaySeries}
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <ConfigurablePageGrid
      layout={activeLayout}
      renderBuiltin={renderBuiltin}
      transactions={currentMonthTransactions}
      counters={counters}
      user={user}
    />
  );
};
