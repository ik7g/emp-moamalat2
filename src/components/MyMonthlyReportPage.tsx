import React, { useMemo, useState } from 'react';
import { CalendarDays, Search } from 'lucide-react';
import { fetchArchivedTransactions } from '../services/dataStore.ts';
import type {
  AppUser,
  PageElementConfig,
  PageLayoutConfig,
  RolePermissionsConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import { formatArabicMonthLabel, getCurrentMonthKey } from '../utils/security.ts';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface MyMonthlyReportPageProps {
  user: AppUser;
  permissions: RolePermissionsConfig;
  currentMonthTransactions: TransactionRecord[];
  counters?: SystemCountersState;
  layout?: PageLayoutConfig;
}

export const MyMonthlyReportPage: React.FC<MyMonthlyReportPageProps> = ({
  user,
  permissions,
  currentMonthTransactions,
  counters,
  layout,
}) => {
  const currentMonthKey = getCurrentMonthKey();
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [archivedRows, setArchivedRows] = useState<TransactionRecord[] | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Strict data isolation: only this user's records
  const myLiveRows = useMemo(
    () => currentMonthTransactions.filter((t) => t.userId === user.uid),
    [currentMonthTransactions, user.uid]
  );

  const handleMonthChange = async (month: string) => {
    setSelectedMonth(month);
    if (month === currentMonthKey) {
      setArchivedRows(null);
      return;
    }
    setLoadingMonth(true);
    try {
      const res = await fetchArchivedTransactions({
        user,
        permissions,
        monthKey: month,
      });
      setArchivedRows(res.transactions.filter((t) => t.userId === user.uid));
    } finally {
      setLoadingMonth(false);
    }
  };

  const activeRows = selectedMonth === currentMonthKey ? myLiveRows : (archivedRows ?? []);
  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter(
      (r) =>
        String(r.registrationNumber).includes(q) ||
        r.dayName.includes(q) ||
        r.date.includes(q) ||
        r.notes.toLowerCase().includes(q)
    );
  }, [activeRows, searchTerm]);

  const totalCount = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.count, 0),
    [filteredRows]
  );

  const activeLayout = layout ?? getEffectivePageLayout('my-report');

  const renderBuiltin = (el: PageElementConfig): React.ReactNode => {
    switch (el.builtinKey) {
      case 'header':
        return (
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {el.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                سجل معاملات <span className="font-semibold text-slate-800 dark:text-slate-200">{user.dualName}</span> · {formatArabicMonthLabel(selectedMonth)}
              </p>
            </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="month"
              aria-label="تصفية حسب الشهر"
              value={selectedMonth}
              onChange={(e) => void handleMonthChange(e.target.value || currentMonthKey)}
              className="enterprise-input h-10 bg-[var(--surface-bg)] pr-9 pl-3 text-xs font-mono-tabular text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="relative flex-1 sm:w-60">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث برقم القيد أو الملاحظات..."
              className="enterprise-input h-10 w-full bg-[var(--surface-bg)] pr-9 pl-3 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>
          </div>
        );

      case 'kpi-my-total':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
              {totalCount.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-my-entries':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {filteredRows.length.toLocaleString('ar-EG')}
            </p>
          </div>
        );

      case 'kpi-readonly-status':
        return (
          <div className="enterprise-card rounded-2xl p-5 h-full">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
            <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-300">
              {el.subtitle || 'للقراءة فقط (محمي بعد الإرسال)'}
            </p>
          </div>
        );

      case 'kpi-strip':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">إجمالي المعاملات المسجلة</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
                {totalCount.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">عدد مرات التسجيل</p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {filteredRows.length.toLocaleString('ar-EG')}
              </p>
            </div>
            <div className="enterprise-card rounded-2xl p-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">حالة التعديل والحذف</p>
              <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-300">
                للقراءة فقط (محمي بعد الإرسال)
              </p>
            </div>
          </div>
        );

      case 'records-table':
        return loadingMonth ? (
        <div className="enterprise-card rounded-2xl p-8 text-center text-sm text-slate-500">
          جاري تحميل بيانات الشهر المحدد...
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="enterprise-card rounded-2xl border-dashed p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد معاملات مسجلة في هذا الشهر.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-hidden enterprise-card rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-5 py-3.5">رقم القيد</th>
                    <th className="px-5 py-3.5">عدد المعاملات</th>
                    <th className="px-5 py-3.5">اليوم</th>
                    <th className="px-5 py-3.5">التاريخ</th>
                    <th className="px-5 py-3.5">الملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="px-5 py-3.5 font-mono-tabular font-bold text-slate-900 dark:text-white">
                        #{row.registrationNumber}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums font-extrabold text-[var(--accent-text)]">
                        {row.count.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 dark:text-slate-300">{row.dayName}</td>
                      <td className="px-5 py-3.5 font-mono-tabular text-slate-600 dark:text-slate-400">
                        {row.date}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300 max-w-md">
                        {row.notes || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="md:hidden space-y-3">
            {filteredRows.map((row) => (
              <article
                key={row.id}
                className="enterprise-card rounded-2xl p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                    قيد #{row.registrationNumber}
                  </span>
                  <span className="tabular-nums text-sm font-extrabold text-[var(--accent-text)]">
                    {row.count.toLocaleString('ar-EG')} معاملة
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {row.dayName} · <span className="font-mono-tabular">{row.date}</span>
                </div>
                {row.notes && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 border-t border-[var(--border-subtle)] pt-2">
                    {row.notes}
                  </p>
                )}
              </article>
            ))}
          </div>
        </>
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
