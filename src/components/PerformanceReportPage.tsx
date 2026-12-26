import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  FileSpreadsheet,
  LayoutGrid,
  Plus,
  Printer,
  Settings2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { fetchArchivedTransactions, saveIdentitySettings } from '../services/dataStore.ts';
import type {
  AppUser,
  IdentitySettings,
  LeadershipOfficial,
  PageElementConfig,
  PageLayoutConfig,
  RolePermissionsConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import {
  buildPerformanceSummary,
  buildSafeCsvContent,
  formatArabicMonthLabel,
  getCurrentMonthKey,
} from '../utils/security.ts';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface PerformanceReportPageProps {
  user: AppUser;
  identity: IdentitySettings;
  permissions: RolePermissionsConfig;
  currentMonthTransactions: TransactionRecord[];
  counters?: SystemCountersState;
  layout?: PageLayoutConfig;
  onOpenPageBuilder?: () => void;
  onIdentityUpdated: (identity: IdentitySettings) => void;
}

export const PerformanceReportPage: React.FC<PerformanceReportPageProps> = ({
  user,
  identity,
  permissions,
  currentMonthTransactions,
  counters,
  layout,
  onOpenPageBuilder,
  onIdentityUpdated,
}) => {
  const currentMonthKey = getCurrentMonthKey();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [archivedRows, setArchivedRows] = useState<TransactionRecord[] | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [tplTitle, setTplTitle] = useState(identity.reportTemplate.performanceTitle);
  const [tplSubtitle, setTplSubtitle] = useState(identity.reportTemplate.performanceSubtitle);
  const [tplFooter, setTplFooter] = useState(identity.reportTemplate.footerNote);
  const [tplShowSignatures, setTplShowSignatures] = useState(identity.reportTemplate.showSignatureBlock);
  const [tplDesignerName, setTplDesignerName] = useState(identity.designerOrSupervisorName);
  const [tplOfficials, setTplOfficials] = useState<LeadershipOfficial[]>(identity.officials);
  const [savingTpl, setSavingTpl] = useState(false);

  const isAdmin = user.role === 'admin';

  useEffect(() => {
    if (!showTemplateModal) return;
    setTplTitle(identity.reportTemplate.performanceTitle);
    setTplSubtitle(identity.reportTemplate.performanceSubtitle);
    setTplFooter(identity.reportTemplate.footerNote);
    setTplShowSignatures(identity.reportTemplate.showSignatureBlock);
    setTplDesignerName(identity.designerOrSupervisorName);
    setTplOfficials(identity.officials.map((o) => ({ ...o })));
  }, [showTemplateModal, identity]);

  const handleMonthChange = async (month: string) => {
    setSelectedMonth(month);
    if (month === currentMonthKey) {
      setArchivedRows(null);
      return;
    }
    setLoadingMonth(true);
    try {
      const res = await fetchArchivedTransactions({ user, permissions, monthKey: month });
      setArchivedRows(res.transactions);
    } finally {
      setLoadingMonth(false);
    }
  };

  const activeRows = selectedMonth === currentMonthKey ? currentMonthTransactions : (archivedRows ?? []);
  const summary = useMemo(() => buildPerformanceSummary(activeRows), [activeRows]);

  const handleExportExcel = () => {
    const headers = ['م', 'اسم الموظف', 'ملاحظة التميز', 'إجمالي عدد المعاملات المسجلة', 'عدد مرات التسجيل'];
    const rows = summary.map((r) => [
      r.rank,
      r.employeeName,
      r.isTopPerformer ? '(الموظف الأكثر تقديماً)' : '',
      r.totalTransactions,
      r.submissionCount,
    ]);
    const csv = buildSafeCsvContent(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `التقرير-المبسط-للأداء-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOfficials = tplOfficials.filter((o) => o.name.trim() || o.title.trim());
    const updated: IdentitySettings = {
      ...identity,
      designerOrSupervisorName: isAdmin ? tplDesignerName : identity.designerOrSupervisorName,
      officials: isAdmin ? cleanOfficials : identity.officials,
      reportTemplate: {
        ...identity.reportTemplate,
        performanceTitle: tplTitle,
        performanceSubtitle: tplSubtitle,
        footerNote: tplFooter,
        showSignatureBlock: tplShowSignatures,
      },
    };
    if (!isAdmin) {
      onIdentityUpdated(updated);
      setShowTemplateModal(false);
      return;
    }
    setSavingTpl(true);
    try {
      const saved = await saveIdentitySettings(user, updated);
      onIdentityUpdated(saved);
      setShowTemplateModal(false);
    } finally {
      setSavingTpl(false);
    }
  };

  const handleQuickDeleteOfficial = async (id: string) => {
    if (!isAdmin) return;
    const saved = await saveIdentitySettings(user, {
      ...identity,
      officials: identity.officials.filter((o) => o.id !== id),
    });
    onIdentityUpdated(saved);
  };

  const handleQuickDeleteSupervisor = async () => {
    if (!isAdmin) return;
    const saved = await saveIdentitySettings(user, {
      ...identity,
      designerOrSupervisorName: '',
    });
    onIdentityUpdated(saved);
  };

  return (
    <div className="space-y-6 print-container">
      {/* Print-Only Header */}
      <div className="hidden print-only border-b-2 border-slate-800 pb-4 mb-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {identity.logoDataUrl && (
              <img src={identity.logoDataUrl} alt="الشعار" className="h-14 w-14 object-contain" />
            )}
            <div>
              <p className="text-sm font-bold text-slate-800">{identity.entityName}</p>
              <h1 className="text-xl font-extrabold text-slate-950">
                {identity.reportTemplate.performanceTitle}
              </h1>
              <p className="text-xs text-slate-600">{identity.reportTemplate.performanceSubtitle}</p>
            </div>
          </div>
          <div className="text-left text-xs text-slate-600">
            <p>الفترة: {formatArabicMonthLabel(selectedMonth)}</p>
            <p className="tabular-nums">عدد الموظفين: {summary.length.toLocaleString('ar-EG')}</p>
          </div>
        </div>
      </div>

      {/* Header, Table & Signatures via Dynamic Layout */}
      <ConfigurablePageGrid
        layout={layout ?? getEffectivePageLayout('performance-report')}
        transactions={currentMonthTransactions}
        counters={counters}
        user={user}
        renderBuiltin={(el: PageElementConfig): React.ReactNode => {
          switch (el.builtinKey) {
            case 'header':
              return (
                <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      {identity.reportTemplate.performanceTitle || el.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      {identity.reportTemplate.performanceSubtitle} · {formatArabicMonthLabel(selectedMonth)}
                    </p>
                  </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="month"
              aria-label="تصفية الشهر"
              value={selectedMonth}
              onChange={(e) => void handleMonthChange(e.target.value || currentMonthKey)}
              className="enterprise-input h-10 bg-[var(--surface-bg)] pr-9 pl-3 text-xs font-mono-tabular text-slate-800 dark:text-slate-200"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-all cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
            <span>{isAdmin ? 'تعديل القالب والأسماء' : 'تعديل القالب'}</span>
          </button>

          {isAdmin && onOpenPageBuilder && (
            <button
              type="button"
              onClick={onOpenPageBuilder}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-all cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>إدارة عناصر التقرير</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-all cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>تصدير Excel</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة / PDF</span>
          </button>
                  </div>
                </div>
              );

            case 'summary-table':
              return loadingMonth ? (
        <div className="enterprise-card rounded-2xl p-8 text-center text-sm text-slate-500">
          جاري تحميل تقرير الأداء...
        </div>
      ) : summary.length === 0 ? (
        <div className="enterprise-card rounded-2xl border-dashed p-10 text-center text-sm text-slate-500">
          لا توجد معاملات مسجلة لحساب الأداء في هذه الفترة.
        </div>
      ) : (
        <>
          {/* Desktop & Print Table */}
          <div className="hidden md:block print:block overflow-hidden enterprise-card rounded-2xl">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-3.5 w-16">م</th>
                  <th className="px-5 py-3.5">اسم الموظف</th>
                  <th className="px-5 py-3.5">إجمالي عدد المعاملات المسجلة</th>
                  <th className="px-5 py-3.5">عدد مرات التسجيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {summary.map((row) => (
                  <tr
                    key={row.userId}
                    className={
                      row.isTopPerformer
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                        : 'hover:bg-[var(--surface-hover)] transition-colors'
                    }
                  >
                    <td className="px-5 py-3.5 font-mono-tabular font-bold text-slate-700 dark:text-slate-300">
                      {row.rank}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {row.employeeName}
                        </span>
                        {row.isTopPerformer && (
                          <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-900/60 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                            <Award className="h-3.5 w-3.5" />
                            (الموظف الأكثر تقديماً)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 tabular-nums font-extrabold text-[var(--accent-text)]">
                      {row.totalTransactions.toLocaleString('ar-EG')}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                      {row.submissionCount.toLocaleString('ar-EG')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden print:hidden space-y-3">
            {summary.map((row) => (
              <article
                key={row.userId}
                className={`enterprise-card rounded-2xl p-4 space-y-2 ${
                  row.isTopPerformer
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-slate-500">
                    الترتيب #{row.rank}
                  </span>
                  {row.isTopPerformer && (
                    <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                      <Award className="h-3 w-3" />
                      (الموظف الأكثر تقديماً)
                    </span>
                  )}
                </div>
                <p className="text-base font-bold text-slate-900 dark:text-white">{row.employeeName}</p>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border-subtle)]">
                  <span className="text-slate-600 dark:text-slate-300">
                    إجمالي المعاملات:{' '}
                    <strong className="tabular-nums text-[var(--accent-text)]">
                      {row.totalTransactions.toLocaleString('ar-EG')}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    مرات التسجيل:{' '}
                    <strong className="tabular-nums">{row.submissionCount.toLocaleString('ar-EG')}</strong>
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      );

            case 'signatures': {
              const hasAnyName =
                identity.officials.length > 0 || Boolean(identity.designerOrSupervisorName);
              if (!identity.reportTemplate.showSignatureBlock && !isAdmin) return null;
              if (!hasAnyName && !isAdmin) return null;

              return (
                <section
                  className={`enterprise-card rounded-2xl p-6 print-container print:border-t print:border-slate-300 print:pt-6 ${
                    !identity.reportTemplate.showSignatureBlock ? 'no-print opacity-75 border-dashed' : ''
                  }`}
                >
                  {isAdmin && (
                    <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[var(--border-subtle)]">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {el.title}
                        {!identity.reportTemplate.showSignatureBlock && ' (مخفي عند الطباعة)'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowTemplateModal(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>إضافة / تعديل الأسماء</span>
                        </button>
                        {onOpenPageBuilder && (
                          <button
                            type="button"
                            onClick={onOpenPageBuilder}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>إضافة عنصر للتقرير</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {hasAnyName ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 text-center">
                      {identity.officials.map((off) => (
                        <div key={off.id} className="relative group space-y-3 rounded-xl p-2">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleQuickDeleteOfficial(off.id)}
                              aria-label={`حذف ${off.name || off.title} من التقرير`}
                              title="حذف هذا الاسم من التقرير"
                              className="no-print absolute top-1 left-1 rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 print:text-slate-800">
                            {off.title}
                          </p>
                          <p className="font-display text-sm font-bold text-slate-900 dark:text-white print:text-slate-950">
                            {off.name}
                          </p>
                          <div className="mx-auto w-36 border-b border-dashed border-slate-300 dark:border-slate-700 print:border-slate-400 pt-4" />
                        </div>
                      ))}
                      {identity.designerOrSupervisorName && (
                        <div className="relative group space-y-3 rounded-xl p-2">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleQuickDeleteSupervisor()}
                              aria-label="حذف اسم مشرف النظام من التقرير"
                              title="حذف اسم مشرف النظام من التقرير"
                              className="no-print absolute top-1 left-1 rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 print:text-slate-800">
                            مشرف النظام
                          </p>
                          <p className="font-display text-sm font-bold text-slate-900 dark:text-white print:text-slate-950">
                            {identity.designerOrSupervisorName}
                          </p>
                          <div className="mx-auto w-36 border-b border-dashed border-slate-300 dark:border-slate-700 print:border-slate-400 pt-4" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="no-print text-center text-xs text-slate-500 dark:text-slate-400 py-3">
                      لا توجد أسماء مضافة في خانات التوقيع حالياً — اضغط «إضافة / تعديل الأسماء» لإضافة اسم جديد.
                    </p>
                  )}

                  {identity.reportTemplate.footerNote && (
                    <p className="mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400 print:text-slate-500">
                      {identity.reportTemplate.footerNote}
                    </p>
                  )}
                </section>
              );
            }

            default:
              return null;
          }
        }}
      />

      {/* Template & Signatories Modal */}
      {showTemplateModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveTemplate}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isAdmin ? 'تعديل قالب التقرير المبسط والأسماء' : 'تعديل قالب التقرير المبسط'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                aria-label="إغلاق النافذة"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">عنوان التقرير</label>
              <input
                type="text"
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">العنوان الفرعي</label>
              <input
                type="text"
                value={tplSubtitle}
                onChange={(e) => setTplSubtitle(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">ملاحظة تذييل الطباعة</label>
              <input
                type="text"
                value={tplFooter}
                onChange={(e) => setTplFooter(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm"
              />
            </div>

            {isAdmin && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      الأسماء وخانات الاعتماد والتوقيع في التقارير
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      أضف أي اسم جديد أو عدّل أو احذف أي اسم ليظهر فوراً في التقرير والطباعة
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTplOfficials((prev) => [
                        ...prev,
                        { id: `off-${Date.now()}`, name: '', title: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة اسم</span>
                  </button>
                </div>

                {/* System Supervisor Name */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    مشرف / مصمم النظام
                  </div>
                  <input
                    type="text"
                    value={tplDesignerName}
                    onChange={(e) => setTplDesignerName(e.target.value)}
                    placeholder="اتركه فارغاً لحذفه من التقارير"
                    className="enterprise-input sm:col-span-6 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setTplDesignerName('')}
                    aria-label="حذف اسم مشرف النظام"
                    title="حذف الاسم"
                    className="sm:col-span-1 flex h-9 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Officials List */}
                <div className="space-y-2">
                  {tplOfficials.map((off) => (
                    <div key={off.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={off.name}
                        onChange={(e) =>
                          setTplOfficials((prev) =>
                            prev.map((item) =>
                              item.id === off.id ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        placeholder="الاسم الكامل"
                        className="enterprise-input sm:col-span-6 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={off.title}
                        onChange={(e) =>
                          setTplOfficials((prev) =>
                            prev.map((item) =>
                              item.id === off.id ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder="المنصب / الصفة"
                        className="enterprise-input sm:col-span-5 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setTplOfficials((prev) => prev.filter((item) => item.id !== off.id))
                        }
                        aria-label={`حذف ${off.name || 'الاسم'}`}
                        title="حذف الاسم"
                        className="sm:col-span-1 flex h-9 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={tplShowSignatures}
                  onChange={(e) => setTplShowSignatures(e.target.checked)}
                />
                <span>إظهار خانات التوقيع الرسمي في التقرير والطباعة</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingTpl}
                className="btn-accent px-5 py-2 text-xs font-bold cursor-pointer"
              >
                {savingTpl ? 'جاري الحفظ...' : 'حفظ القالب والأسماء'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
