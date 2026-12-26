import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Download,
  FolderArchive,
  HardDriveDownload,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  exportFullBackup,
  fetchArchivedTransactions,
  restoreFullBackup,
} from '../services/dataStore.ts';
import {
  connectGoogleDrive,
  downloadDriveBackup,
  hasActiveDriveToken,
  isGoogleDriveConfigured,
  listDriveBackups,
  uploadBackupToDrive,
  type DriveBackupFile,
} from '../services/googleDrive.ts';
import type {
  AppUser,
  RolePermissionsConfig,
  SystemBackupPayload,
  TransactionRecord,
} from '../types/models.ts';
import { formatArabicMonthLabel } from '../utils/security.ts';

interface ArchiveBackupPageProps {
  currentUser: AppUser;
  permissions: RolePermissionsConfig;
  hideHeader?: boolean;
}

export const ArchiveBackupPage: React.FC<ArchiveBackupPageProps> = ({
  currentUser,
  permissions,
  hideHeader = false,
}) => {
  // Archive pagination state
  const [selectedMonth, setSelectedMonth] = useState('');
  const [archiveRows, setArchiveRows] = useState<TransactionRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [lastCursor, setLastCursor] = useState<unknown>(undefined);

  // Backup / Restore state
  const [driveConnected, setDriveConnected] = useState(hasActiveDriveToken());
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Explicit Confirmation Modal before restoring data
  const [pendingRestore, setPendingRestore] = useState<{
    sourceLabel: string;
    payload: SystemBackupPayload;
  } | null>(null);

  const loadArchive = async (reset: boolean, monthOverride?: string) => {
    setLoadingArchive(true);
    setError(null);
    const activeMonth = monthOverride !== undefined ? monthOverride : selectedMonth;
    try {
      const res = await fetchArchivedTransactions({
        user: currentUser,
        permissions,
        monthKey: activeMonth || undefined,
        offset: reset ? 0 : archiveRows.length,
        cursor: reset ? undefined : (lastCursor as never),
      });
      setArchiveRows((prev) => (reset ? res.transactions : [...prev, ...res.transactions]));
      setHasMore(res.hasMore);
      setLastCursor(res.lastCursor);
    } catch (err) {
      setError((err as Error).message || 'تعذر تحميل الأرشيف.');
    } finally {
      setLoadingArchive(false);
    }
  };

  useEffect(() => {
    void loadArchive(true, '');
  }, [currentUser.uid]);

  const handleLocalDownloadBackup = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await exportFullBackup(currentUser);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `emp-moamalat-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`تم تنزيل النسخة الاحتياطية المحلية بنجاح (${payload.transactions.length} معاملة).`);
    } catch (err) {
      setError((err as Error).message || 'فشل تصدير النسخة الاحتياطية.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLocalUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SystemBackupPayload;
      if (!Array.isArray(parsed.transactions) || !parsed.counters) {
        throw new Error('ملف JSON المحدد لا يطابق بنية النسخة الاحتياطية للنظام.');
      }
      setPendingRestore({
        sourceLabel: `ملف محلي (${file.name})`,
        payload: parsed,
      });
    } catch (err) {
      setError((err as Error).message || 'تعذر قراءة ملف النسخة الاحتياطية.');
    }
  };

  const handleConnectDrive = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      await connectGoogleDrive();
      setDriveConnected(true);
      const files = await listDriveBackups();
      setDriveFiles(files);
      setNotice('تم ربط حساب Google Drive بنجاح.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleBackupToDrive = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await exportFullBackup(currentUser);
      const uploaded = await uploadBackupToDrive(payload);
      setDriveConnected(true);
      setDriveFiles((prev) => [uploaded, ...prev]);
      setNotice(`تم حفظ النسخة الاحتياطية "${uploaded.name}" داخل مجلد التطبيق في Google Drive.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const handlePrepareDriveRestore = async (file: DriveBackupFile) => {
    setBusyAction(true);
    setError(null);
    try {
      const payload = await downloadDriveBackup(file.id);
      setPendingRestore({
        sourceLabel: `Google Drive (${file.name})`,
        payload,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await restoreFullBackup(currentUser, pendingRestore.payload);
      setPendingRestore(null);
      setNotice(`تمت استعادة البيانات بنجاح (${res.count} معاملة).`);
      await loadArchive(true);
    } catch (err) {
      setError((err as Error).message || 'فشلت عملية الاستعادة.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            الأرشيف الشهري والنسخ الاحتياطي السحابي والمحلي
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            استعراض السجلات المؤرشفة بتحميل تدريجي (50 سجل لكل دفعة) وإدارة النسخ الاحتياطي.
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs font-medium text-red-800 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Backup & Restore Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Local Backup Card */}
        <section className="enterprise-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <HardDriveDownload className="h-5 w-5" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              النسخ الاحتياطي المحلي (JSON)
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            تنزيل نسخة احتياطية شاملة لقاعدة البيانات إلى جهازك أو استعادتها من ملف JSON محفوظ مسبقاً.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleLocalDownloadBackup()}
              className="btn-accent inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>تنزيل نسخة احتياطية (JSON)</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors">
              <Upload className="h-4 w-4 text-[var(--accent-text)]" />
              <span>استعادة من ملف JSON</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleLocalUploadFile(e)}
                className="hidden"
              />
            </label>
          </div>
        </section>

        {/* Google Drive Backup Card */}
        <section className="enterprise-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 shrink-0">
                <Cloud className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                النسخ الاحتياطي في Google Drive
              </h3>
            </div>
            {driveConnected && (
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                متصل
              </span>
            )}
          </div>

          {!isGoogleDriveConfigured() ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              لتفعيل النسخ الاحتياطي السحابي في حسابك على Google Drive، أضف قيمة معرف العميل في متغير البيئة{' '}
              <span className="font-mono-tabular font-bold">VITE_GOOGLE_CLIENT_ID</span> داخل ملف الإعدادات.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleConnectDrive()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{driveConnected ? 'تحديث قائمة Drive' : 'ربط حساب Google Drive'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBackupToDrive()}
                  className="btn-accent inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>حفظ نسخة في Drive الآن</span>
                </button>
              </div>

              {driveFiles.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                  {driveFiles.map((file) => (
                    <div key={file.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold truncate text-slate-800 dark:text-slate-200">{file.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(file.createdTime).toLocaleString('ar-EG')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handlePrepareDriveRestore(file)}
                        className="shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer"
                        style={{
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent-text)',
                          backgroundColor: 'var(--accent-soft)',
                        }}
                      >
                        استعادة
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Monthly Archive Section */}
      <section className="enterprise-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <FolderArchive className="h-4.5 w-4.5" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              أرشيف المعاملات الشهري
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              aria-label="تصفية الأرشيف حسب الشهر"
              value={selectedMonth}
              onChange={(e) => {
                const m = e.target.value;
                setSelectedMonth(m);
                void loadArchive(true, m);
              }}
              className="enterprise-input h-10 bg-[var(--surface-muted)] px-3.5 text-xs font-mono-tabular text-slate-800 dark:text-slate-100"
            />
            {selectedMonth && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth('');
                  void loadArchive(true, '');
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                عرض الكل
              </button>
            )}
          </div>
        </div>

        {archiveRows.length === 0 && !loadingArchive ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد سجلات مؤرشفة للفترة المحددة.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">رقم القيد</th>
                    <th className="px-4 py-3">الموظف</th>
                    <th className="px-4 py-3">العدد</th>
                    <th className="px-4 py-3">الشهر</th>
                    <th className="px-4 py-3">التاريخ</th>
                    <th className="px-4 py-3">الملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {archiveRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="px-4 py-3 font-mono-tabular font-bold text-slate-800 dark:text-slate-200">
                        #{r.registrationNumber}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{r.employeeName}</td>
                      <td className="px-4 py-3 tabular-nums font-extrabold text-[var(--accent-text)]">
                        {r.count.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{formatArabicMonthLabel(r.monthKey)}</td>
                      <td className="px-4 py-3 font-mono-tabular text-slate-600 dark:text-slate-400">{r.date}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{r.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2.5">
              {archiveRows.map((r) => (
                <div key={r.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono-tabular text-slate-800 dark:text-slate-200">قيد #{r.registrationNumber}</span>
                    <span className="text-[var(--accent-text)]">{r.count} معاملة</span>
                  </div>
                  <p className="font-bold text-slate-900 dark:text-white">{r.employeeName}</p>
                  <p className="text-slate-500 dark:text-slate-400">{r.dayName} · {r.date}</p>
                </div>
              ))}
            </div>

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingArchive}
                  onClick={() => void loadArchive(false)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  {loadingArchive ? 'جاري التحميل...' : 'تحميل 50 سجل إضافي'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Restore Confirmation Dialog */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="enterprise-card w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              تأكيد استعادة النسخة الاحتياطية
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              هل أنت متأكد من استعادة البيانات من <strong>{pendingRestore.sourceLabel}</strong>؟
              سيتم تحديث السجلات والإعدادات بعدد{' '}
              <strong className="tabular-nums">{pendingRestore.payload.transactions.length}</strong> معاملة.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmRestore()}
                className="btn-accent px-5 py-2 text-xs font-bold cursor-pointer"
              >
                {busyAction ? 'جاري الاستعادة...' : 'تأكيد الاستعادة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
