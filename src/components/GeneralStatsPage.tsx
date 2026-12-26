import React, { useMemo } from 'react';
import type {
  AppUser,
  PageElementConfig,
  PageLayoutConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import { buildPerformanceSummary, getCurrentMonthKey } from '../utils/security.ts';
import { HorizontalRankingChart, VerticalBarChart } from './Charts.tsx';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface GeneralStatsPageProps {
  currentMonthTransactions: TransactionRecord[];
  user?: AppUser;
  counters?: SystemCountersState;
  layout?: PageLayoutConfig;
}

export const GeneralStatsPage: React.FC<GeneralStatsPageProps> = ({
  currentMonthTransactions,
  user,
  counters,
  layout,
}) => {
  const totalTransactions = useMemo(
    () => currentMonthTransactions.reduce((sum, t) => sum + t.count, 0),
    [currentMonthTransactions]
  );

  const summary = useMemo(
    () => buildPerformanceSummary(currentMonthTransactions),
    [currentMonthTransactions]
  );

  const topEmployee = summary[0] ?? null;

  const dailySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of currentMonthTransactions) {
      map.set(t.date, (map.get(t.date) ?? 0) + t.count);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
      .map(([date, value]) => ({
        label: date.slice(5),
        value,
      }));
  }, [currentMonthTransactions]);

  const employeeComparison = useMemo(
    () =>
      summary.slice(0, 12).map((row) => ({
        label: row.employeeName,
        value: row.totalTransactions,
        secondary: row.submissionCount,
      })),
    [summary]
  );

  const activeLayout = layout ?? getEffectivePageLayout('general-stats');

  const renderBuiltin = (el: PageElementConfig): React.ReactNode => {
    switch (el.builtinKey) {
      case 'header':
        return (
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {el.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {el.subtitle || 'مؤشرات فورية شاملة لجميع الموظفين خلال الشهر الحالي'} ({getCurrentMonthKey()})
            </p>
          </div>
        );

      case 'kpi-month-total':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
              {totalTransactions.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-month-entries':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {currentMonthTransactions.length.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-active-employees':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {summary.length.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-top-employee':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-2 font-display text-sm sm:text-base font-extrabold text-emerald-600 dark:text-emerald-400 truncate">
              {topEmployee ? `${topEmployee.employeeName} (${topEmployee.totalTransactions})` : '—'}
            </p>
          </div>
        );

      case 'chart-ranking':
        return (
          <HorizontalRankingChart
            title={el.title}
            subtitle={el.subtitle || 'ترتيب الموظفين حسب إجمالي المعاملات المسجلة'}
            data={employeeComparison}
          />
        );

      case 'chart-daily':
        return (
          <VerticalBarChart
            title={el.title}
            subtitle={el.subtitle || 'آخر 14 يوماً في الشهر الحالي'}
            data={dailySeries}
          />
        );

      case 'kpi-strip':
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">إجمالي معاملات الشهر</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
                {totalTransactions.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">عدد السجلات المرسلة</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {currentMonthTransactions.length.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">الموظفون النشطون</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {summary.length.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">الموظف الأكثر تقديماً</p>
              <p className="mt-2 font-display text-sm sm:text-base font-extrabold text-emerald-600 dark:text-emerald-400 truncate">
                {topEmployee ? `${topEmployee.employeeName} (${topEmployee.totalTransactions})` : '—'}
              </p>
            </div>
          </div>
        );

      case 'charts':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <HorizontalRankingChart
              title="مقارنة أداء الموظفين"
              subtitle="ترتيب الموظفين حسب إجمالي المعاملات المسجلة"
              data={employeeComparison}
            />
            <VerticalBarChart
              title="حركة المعاملات اليومية (إجمالي الجهة)"
              subtitle="آخر 14 يوماً في الشهر الحالي"
              data={dailySeries}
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
