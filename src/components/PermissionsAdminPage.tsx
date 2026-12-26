import React, { useState } from 'react';
import { CheckCircle2, Save, ShieldAlert } from 'lucide-react';
import { saveRolePermissions } from '../services/dataStore.ts';
import type { AppUser, PageId, RolePermissionsConfig } from '../types/models.ts';

interface PermissionsAdminPageProps {
  user: AppUser;
  permissions: RolePermissionsConfig;
  hideHeader?: boolean;
  onPermissionsUpdated: (permissions: RolePermissionsConfig) => void;
}

const SUPERVISOR_TOGGLEABLE_PAGES: Array<{ id: PageId; label: string }> = [
  { id: 'new-transaction', label: 'إدخال معاملة جديدة' },
  { id: 'my-report', label: 'التقرير الشهري الشخصي' },
  { id: 'my-stats', label: 'الإحصاءات الشخصية' },
  { id: 'all-report', label: 'التقرير الشامل لجميع الموظفين' },
  { id: 'performance-report', label: 'التقرير المبسط (مؤشر الأداء)' },
  { id: 'general-stats', label: 'الإحصاءات العامة للجهة' },
];

const EMPLOYEE_TOGGLEABLE_PAGES: Array<{ id: PageId; label: string }> = [
  { id: 'new-transaction', label: 'إدخال معاملة جديدة' },
  { id: 'my-report', label: 'التقرير الشهري للموظف' },
  { id: 'my-stats', label: 'الإحصاءات الشخصية' },
];

export const PermissionsAdminPage: React.FC<PermissionsAdminPageProps> = ({
  user,
  permissions,
  hideHeader = false,
  onPermissionsUpdated,
}) => {
  const [supervisorPages, setSupervisorPages] = useState<PageId[]>(permissions.supervisorPages);
  const [supervisorCanViewAll, setSupervisorCanViewAll] = useState<boolean>(
    permissions.supervisorCanViewAll
  );
  const [employeePages, setEmployeePages] = useState<PageId[]>(permissions.employeePages);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const toggleSupervisorPage = (page: PageId) => {
    setSupervisorPages((prev) =>
      prev.includes(page) ? prev.filter((p) => p !== page) : [...prev, page]
    );
  };

  const toggleEmployeePage = (page: PageId) => {
    setEmployeePages((prev) =>
      prev.includes(page) ? prev.filter((p) => p !== page) : [...prev, page]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await saveRolePermissions(user, {
        supervisorPages,
        supervisorCanViewAll,
        employeePages,
        updatedAt: new Date().toISOString(),
      });
      onPermissionsUpdated(updated);
      setSavedMsg('تم حفظ مصفوفة الصلاحيات الديناميكية وتطبيقها فوراً.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            إدارة الصلاحيات الديناميكية
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            تحديد الصفحات المرئية لكل دور وظيفي وصلاحية الاطلاع على سجلات جميع الموظفين.
          </p>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {savedMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Supervisor Matrix */}
          <section className="enterprise-card rounded-2xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                صلاحيات المشرف (Supervisor)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                يُمنع المشرف برمجياً من الوصول إلى إدارة المستخدمين أو الصلاحيات أو الهوية أو سجل الحركات.
              </p>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors">
              <input
                type="checkbox"
                checked={supervisorCanViewAll}
                onChange={(e) => setSupervisorCanViewAll(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                السماح للمشرف بمشاهدة سجلات وتقارير جميع الموظفين
              </span>
            </label>

            <div className="space-y-2">
              {SUPERVISOR_TOGGLEABLE_PAGES.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-4 py-3 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                >
                  <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                    {p.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={supervisorPages.includes(p.id)}
                    onChange={() => toggleSupervisorPage(p.id)}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Employee Matrix */}
          <section className="enterprise-card rounded-2xl p-6 space-y-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                صلاحيات الموظف (Employee)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                بيانات الموظف معزولة تماماً (لا يرى معاملات غيره ولا يستطيع التعديل أو الحذف بعد الإرسال).
              </p>
            </div>

            <div className="space-y-2">
              {EMPLOYEE_TOGGLEABLE_PAGES.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-4 py-3 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                >
                  <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                    {p.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={employeePages.includes(p.id)}
                    onChange={() => toggleEmployeePage(p.id)}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>
              ))}
            </div>

            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                حماية العزل الصارم: لا يمكن منح الموظف صلاحية الاطلاع على تقارير الإدارة أو تعديل السجلات حتى لو تغيرت إعدادات الواجهة.
              </span>
            </div>
          </section>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-accent inline-flex items-center gap-2 px-6 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ مصفوفة الصلاحيات'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
