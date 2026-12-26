import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, KeyRound, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import {
  fetchAllUsers,
  issuePasswordResetForUser,
  updateUserAsAdmin,
} from '../services/dataStore.ts';
import type { AppUser, UserRole } from '../types/models.ts';
import { validateDualName } from '../utils/security.ts';

interface UsersAdminPageProps {
  currentUser: AppUser;
  hideHeader?: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدير عام',
  supervisor: 'مشرف',
  employee: 'موظف',
};

export const UsersAdminPage: React.FC<UsersAdminPageProps> = ({ currentUser, hideHeader = false }) => {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editDualName, setEditDualName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAllUsers(currentUser);
      setUsers(list);
    } catch (err) {
      setError((err as Error).message || 'تعذر تحميل قائمة المستخدمين.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, [currentUser.uid]);

  const handleSaveDualName = async (target: AppUser) => {
    setError(null);
    setNotice(null);
    const check = validateDualName(editDualName);
    if (!check.valid) {
      setError(check.error || 'الاسم الثنائي غير صالح.');
      return;
    }
    try {
      await updateUserAsAdmin(currentUser, target.uid, { dualName: check.sanitized });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, dualName: check.sanitized } : u))
      );
      setEditingUid(null);
      setNotice(`تم تحديث الاسم الثنائي للمستخدم إلى "${check.sanitized}".`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleChangeRole = async (target: AppUser, role: UserRole) => {
    setError(null);
    setNotice(null);
    try {
      await updateUserAsAdmin(currentUser, target.uid, { role });
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role } : u)));
      setNotice(`تم تغيير صلاحية ${target.dualName} إلى "${ROLE_LABELS[role]}".`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleToggleBan = async (target: AppUser) => {
    setError(null);
    setNotice(null);
    const nextBanned = !target.isBanned;
    try {
      await updateUserAsAdmin(currentUser, target.uid, { isBanned: nextBanned });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isBanned: nextBanned } : u))
      );
      setNotice(
        nextBanned
          ? `تم حظر حساب ${target.dualName} وإنهاء جلسته تلقائياً.`
          : `تم فك الحظر عن حساب ${target.dualName}.`
      );
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleIssueReset = async (target: AppUser) => {
    setError(null);
    setNotice(null);
    try {
      const msg = await issuePasswordResetForUser(currentUser, target);
      setNotice(msg);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        {!hideHeader ? (
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              إدارة المستخدمين والصلاحيات الحسابية
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              تعديل الاسم الثنائي، ترقية الأدوار الوظيفية، إعادة تعيين كلمة المرور، أو حظر الحسابات.
            </p>
          </div>
        ) : <div />}
        <button
          type="button"
          onClick={() => void loadUsers()}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="h-4 w-4 text-[var(--accent-text)]" />
          <span>تحديث القائمة</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs font-medium text-red-800 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="enterprise-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          جاري تحميل الحسابات...
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block enterprise-card overflow-hidden rounded-2xl">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-3.5">الاسم الثنائي</th>
                  <th className="px-5 py-3.5">البريد الإلكتروني</th>
                  <th className="px-5 py-3.5">الدور الوظيفي</th>
                  <th className="px-5 py-3.5">الحالة</th>
                  <th className="px-5 py-3.5">إجراءات الإدارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-[var(--surface-hover)] transition-colors">
                    <td className="px-5 py-3.5 font-bold text-slate-900 dark:text-white">
                      {editingUid === u.uid ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editDualName}
                            onChange={(e) => setEditDualName(e.target.value)}
                            className="enterprise-input bg-[var(--surface-muted)] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveDualName(u)}
                            className="btn-accent px-3 py-1.5 text-xs font-bold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUid(null)}
                            className="rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-[var(--surface-muted)] cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <span>{u.dualName}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUid(u.uid);
                              setEditDualName(u.dualName);
                            }}
                            className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                          >
                            تعديل
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono-tabular text-xs text-slate-600 dark:text-slate-400" dir="ltr">
                      {u.email}
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        aria-label={`دور ${u.dualName}`}
                        value={u.role}
                        disabled={u.uid === currentUser.uid}
                        onChange={(e) => void handleChangeRole(u, e.target.value as UserRole)}
                        className="enterprise-input bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-60"
                      >
                        <option value="admin">مدير عام</option>
                        <option value="supervisor">مشرف</option>
                        <option value="employee">موظف</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-xs font-bold">
                      {u.isBanned ? (
                        <span className="text-red-600 dark:text-red-400">محظور</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">نشط</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleIssueReset(u)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          <span>استعادة كلمة المرور</span>
                        </button>
                        {u.uid !== currentUser.uid && (
                          <button
                            type="button"
                            onClick={() => void handleToggleBan(u)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              u.isBanned
                                ? 'border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                            }`}
                          >
                            {u.isBanned ? (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>رفع الحظر</span>
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" />
                                <span>حظر</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {users.map((u) => (
              <article
                key={u.uid}
                className="enterprise-card rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{u.dualName}</span>
                  <span className={`text-xs font-bold ${u.isBanned ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {u.isBanned ? 'محظور' : 'نشط'}
                  </span>
                </div>
                <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400" dir="ltr">
                  {u.email}
                </p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <select
                    value={u.role}
                    disabled={u.uid === currentUser.uid}
                    onChange={(e) => void handleChangeRole(u, e.target.value as UserRole)}
                    className="enterprise-input bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    <option value="admin">مدير عام</option>
                    <option value="supervisor">مشرف</option>
                    <option value="employee">موظف</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleIssueReset(u)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-muted)]"
                    >
                      استعادة
                    </button>
                    {u.uid !== currentUser.uid && (
                      <button
                        type="button"
                        onClick={() => void handleToggleBan(u)}
                        className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-300"
                      >
                        {u.isBanned ? 'رفع الحظر' : 'حظر'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <div className="enterprise-card rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-3">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <ShieldCheck className="h-4 w-4" />
        </div>
        <span>
          التعيين التلقائي للمدير الأول مغلق برمجياً؛ جميع الحسابات المسجلة حديثاً تُنشأ بصلاحية موظف ولا تتغير إلا من هذه اللوحة.
        </span>
      </div>
    </div>
  );
};
