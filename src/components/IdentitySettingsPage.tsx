import React, { useState } from 'react';
import { CheckCircle2, ImagePlus, LayoutGrid, Plus, Save, Trash2 } from 'lucide-react';
import { saveIdentitySettings } from '../services/dataStore.ts';
import type { AppUser, IdentitySettings, LeadershipOfficial } from '../types/models.ts';

interface IdentitySettingsPageProps {
  user: AppUser;
  identity: IdentitySettings;
  hideHeader?: boolean;
  onOpenPageBuilder?: () => void;
  onIdentityUpdated: (identity: IdentitySettings) => void;
}

async function compressLogoImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
    el.src = dataUrl;
  });

  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Use WebP or PNG fallback for crisp logo transparency & compact size
  const compressed = canvas.toDataURL('image/webp', 0.85);
  if (compressed.startsWith('data:image/webp') && compressed.length < 300_000) {
    return compressed;
  }
  return canvas.toDataURL('image/png');
}

export const IdentitySettingsPage: React.FC<IdentitySettingsPageProps> = ({
  user,
  identity,
  hideHeader = false,
  onOpenPageBuilder,
  onIdentityUpdated,
}) => {
  const [entityName, setEntityName] = useState(identity.entityName);
  const [systemTitle, setSystemTitle] = useState(identity.systemTitle);
  const [designerName, setDesignerName] = useState(identity.designerOrSupervisorName);
  const [logoDataUrl, setLogoDataUrl] = useState(identity.logoDataUrl);
  const [officials, setOfficials] = useState<LeadershipOfficial[]>(identity.officials);
  const [trackNavigationAudit, setTrackNavigationAudit] = useState(identity.trackNavigationAudit);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressLogoImage(file);
      setLogoDataUrl(compressed);
    } catch (err) {
      setError((err as Error).message || 'تعذر معالجة الشعار.');
    }
  };

  const handleAddOfficial = () => {
    setOfficials((prev) => [
      ...prev,
      { id: `off-${Date.now()}`, name: '', title: '' },
    ]);
  };

  const handleOfficialChange = (id: string, field: 'name' | 'title', value: string) => {
    setOfficials((prev) =>
      prev.map((o) => (o.id === id ? { ...o, [field]: value } : o))
    );
  };

  const handleRemoveOfficial = (id: string) => {
    setOfficials((prev) => prev.filter((o) => o.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const cleanOfficials = officials.filter((o) => o.name.trim() || o.title.trim());
      const next = await saveIdentitySettings(user, {
        ...identity,
        entityName,
        systemTitle,
        designerOrSupervisorName: designerName,
        logoDataUrl,
        officials: cleanOfficials,
        trackNavigationAudit,
      });
      onIdentityUpdated(next);
      setSavedMsg('تم حفظ إعدادات الهوية والشعار وأسماء الإدارة وتحديثها في جميع الصفحات والتقارير.');
    } catch (err) {
      setError((err as Error).message || 'تعذر حفظ الإعدادات.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              إعدادات الهوية والشعار وأسماء الإدارة
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              تُطبق إعدادات الشعار واسم الجهة فوراً في النظام، بينما تظهر أسماء المسؤولين ومشرف النظام داخل صفحات وترويسات التقارير فقط.
            </p>
          </div>
          {onOpenPageBuilder && user.role === 'admin' && (
            <button
              type="button"
              onClick={onOpenPageBuilder}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer self-start sm:self-auto"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>محرر هياكل الصفحات</span>
            </button>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="enterprise-card space-y-6 rounded-2xl p-6 sm:p-7"
      >
        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs font-medium text-red-800 dark:text-red-200">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {/* Logo Upload with Auto-Compression */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 border-b border-[var(--border-subtle)] pb-6">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-white overflow-hidden shrink-0 shadow-xs">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="معاينة الشعار" className="h-full w-full object-contain p-1.5" />
            ) : (
              <ImagePlus className="h-7 w-7 text-slate-400" />
            )}
          </div>
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              شعار الجهة (يُضغط تلقائياً ويُستخدم كأيقونة للتطبيق)
            </h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="btn-accent inline-flex cursor-pointer items-center px-4 py-2 text-xs font-bold">
                <span>رفع شعار جديد</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleLogoUpload(e)}
                  className="hidden"
                />
              </label>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl('')}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  إزالة الشعار
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Basic Titles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="id-entity" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم الجهة / الإدارة
            </label>
            <input
              id="id-entity"
              type="text"
              required
              value={entityName}
              onChange={(e) => setEntityName(e.target.value)}
              className="enterprise-input w-full bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="id-system" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم النظام الرسمي
            </label>
            <input
              id="id-system"
              type="text"
              required
              value={systemTitle}
              onChange={(e) => setSystemTitle(e.target.value)}
              className="enterprise-input w-full bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="id-designer" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم مصمم / مشرف النظام
            </label>
            <input
              id="id-designer"
              type="text"
              value={designerName}
              onChange={(e) => setDesignerName(e.target.value)}
              className="enterprise-input w-full bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Leadership Officials */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                أسماء المدراء والمسؤولين ومناصبهم
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تظهر تلقائياً في خانات الاعتماد والتوقيع داخل التقارير والتقارير المطبوعة فقط
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddOfficial}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة مسؤول</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {officials.map((off) => (
              <div key={off.id} className="grid grid-cols-1 sm:grid-cols-11 gap-2.5 items-center">
                <input
                  type="text"
                  value={off.name}
                  onChange={(e) => handleOfficialChange(off.id, 'name', e.target.value)}
                  placeholder="الاسم الكامل للمسؤول"
                  className="enterprise-input sm:col-span-5 bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={off.title}
                  onChange={(e) => handleOfficialChange(off.id, 'title', e.target.value)}
                  placeholder="المنصب الإداري"
                  className="enterprise-input sm:col-span-5 bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveOfficial(off.id)}
                  aria-label="حذف المسؤول"
                  className="sm:col-span-1 flex h-10 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Log Quota Optimization Toggle */}
        <div className="border-t border-[var(--border-subtle)] pt-5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={trackNavigationAudit}
              onChange={(e) => setTrackNavigationAudit(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
            />
            <div>
              <span className="block text-sm font-bold text-slate-900 dark:text-white">
                تفعيل تسجيل التنقل بين الصفحات في سجل الحركات
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                يُوصى بإبقائه متوقفاً لترشيد استهلاك عمليات الكتابة في قاعدة البيانات، مع استمرار تسجيل الحركات الجوهرية تلقائياً (إضافة، تعديل، حذف، دخول، صلاحيات، نسخ احتياطي).
              </span>
            </div>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="btn-accent inline-flex items-center gap-2 px-6 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات الهوية'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
