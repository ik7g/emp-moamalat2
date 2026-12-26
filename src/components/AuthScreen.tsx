import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  completeDualNameSetup,
  confirmLocalPasswordReset,
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  signInWithGooglePopup,
} from '../services/dataStore.ts';
import { isFirebaseConfigured } from '../lib/firebase.ts';
import type { AppUser, IdentitySettings } from '../types/models.ts';
import { validateDualName, validateEmail, validatePassword } from '../utils/security.ts';
import { ThemeSelector } from './ThemeSelector.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthScreenProps {
  hasAdmin: boolean;
  identity: IdentitySettings;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  pendingDualNameUser: { uid: string; email: string } | null;
  onAuthenticated: (user: AppUser) => void;
  externalNotice?: string | null;
}

type AuthTab = 'login' | 'register' | 'reset';

const RATE_LIMIT_STORAGE_KEY = 'emp_moamalat_login_cooldown_v1';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  hasAdmin,
  identity,
  darkMode,
  onToggleDarkMode,
  pendingDualNameUser,
  onAuthenticated,
  externalNotice,
}) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dualName, setDualName] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showLocalConfirmReset, setShowLocalConfirmReset] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(externalNotice ?? null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [googlePending, setGooglePending] = useState<{ uid: string; email: string } | null>(
    pendingDualNameUser
  );
  const [modalDualName, setModalDualName] = useState('');

  useEffect(() => {
    setGooglePending(pendingDualNameUser);
  }, [pendingDualNameUser]);

  useEffect(() => {
    if (externalNotice) setError(externalNotice);
  }, [externalNotice]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
      if (raw) {
        const until = Number(raw);
        if (until > Date.now()) {
          setCooldownSeconds(Math.ceil((until - Date.now()) / 1000));
        } else {
          localStorage.removeItem(RATE_LIMIT_STORAGE_KEY);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          localStorage.removeItem(RATE_LIMIT_STORAGE_KEY);
          setFailedAttempts(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const triggerFailureCooldown = (serverRetrySeconds?: number) => {
    if (serverRetrySeconds && serverRetrySeconds > 0) {
      const until = Date.now() + serverRetrySeconds * 1000;
      localStorage.setItem(RATE_LIMIT_STORAGE_KEY, String(until));
      setCooldownSeconds(serverRetrySeconds);
      return;
    }
    const next = failedAttempts + 1;
    setFailedAttempts(next);
    if (next >= 5) {
      const until = Date.now() + 60_000;
      localStorage.setItem(RATE_LIMIT_STORAGE_KEY, String(until));
      setCooldownSeconds(60);
      setError('تم إيقاف تسجيل الدخول مؤقتاً لمدة 60 ثانية بعد 5 محاولات فاشلة متتالية.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSeconds > 0) return;
    setError(null);
    setSuccessMsg(null);

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error || 'البريد الإلكتروني غير صحيح.');
      return;
    }
    if (!password) {
      setError('يرجى إدخال كلمة المرور.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithEmail({ email: emailCheck.sanitized, password });
      setFailedAttempts(0);
      localStorage.removeItem(RATE_LIMIT_STORAGE_KEY);
      onAuthenticated(res.user);
    } catch (err) {
      const eObj = err as Error & { retryAfterSeconds?: number };
      setError(eObj.message || 'تعذر تسجيل الدخول.');
      triggerFailureCooldown(eObj.retryAfterSeconds);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const nameCheck = validateDualName(dualName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'الاسم الثنائي غير صحيح.');
      return;
    }
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error || 'البريد الإلكتروني غير صحيح.');
      return;
    }
    const passCheck = validatePassword(password);
    if (!passCheck.valid) {
      setError(passCheck.error || 'كلمة المرور ضعيفة.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerWithEmail({
        email: emailCheck.sanitized,
        password,
        dualName: nameCheck.sanitized,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message || 'تعذر إنشاء الحساب.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (cooldownSeconds > 0) return;
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await signInWithGooglePopup();
      if (res.status === 'needs_dual_name') {
        setGooglePending({ uid: res.uid, email: res.email });
      } else {
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError((err as Error).message || 'تعذر تسجيل الدخول عبر Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteDualName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googlePending) return;
    setError(null);
    const check = validateDualName(modalDualName);
    if (!check.valid) {
      setError(check.error || 'الاسم الثنائي مطلوب.');
      return;
    }
    setLoading(true);
    try {
      const user = await completeDualNameSetup({
        uid: googlePending.uid,
        email: googlePending.email,
        dualName: check.sanitized,
      });
      setGooglePending(null);
      onAuthenticated(user);
    } catch (err) {
      setError((err as Error).message || 'تعذر حفظ الاسم الثنائي.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      if (showLocalConfirmReset && !isFirebaseConfigured()) {
        const msg = await confirmLocalPasswordReset({
          email,
          code: resetCode,
          newPassword,
        });
        setSuccessMsg(msg);
        setShowLocalConfirmReset(false);
        setTab('login');
      } else {
        const msg = await requestPasswordReset(email);
        setSuccessMsg(msg);
        if (!isFirebaseConfigured()) {
          setShowLocalConfirmReset(true);
        }
      }
    } catch (err) {
      setError((err as Error).message || 'تعذر معالجة استعادة كلمة المرور.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[var(--app-bg)] text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] px-4 sm:px-8 h-16 backdrop-blur-md shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          {identity.logoDataUrl ? (
            <img
              src={identity.logoDataUrl}
              alt="شعار الجهة"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl object-contain border border-[var(--border-subtle)] bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white shadow-xs shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
          )}
          <span className="font-display text-sm sm:text-base font-extrabold truncate">
            <span className="sm:hidden">معاملات الموظفين</span>
            <span className="hidden sm:inline">{identity.systemTitle}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <ThemeSelector
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Executive Brand & Overview Panel */}
          <section className="lg:col-span-5 enterprise-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-4 mb-6">
                {identity.logoDataUrl ? (
                  <img
                    src={identity.logoDataUrl}
                    alt={identity.entityName}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-2xl object-contain border border-[var(--border-subtle)] bg-white p-1.5 shadow-xs"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                    <ShieldCheck className="h-8 w-8" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-[var(--accent-text)]">
                    {identity.entityName}
                  </p>
                  <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 leading-snug">
                    {identity.systemTitle}
                  </h1>
                </div>
              </div>

              <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
                منصة إدارية متكاملة لتسجيل معاملات الموظفين اليومية بأرقام قيد تسلسلية فورية، مع تقارير شهرية لحظية ومؤشرات أداء وعزل صارم للصلاحيات.
              </p>

              <div className="mt-7 space-y-4 border-t border-[var(--border-subtle)] pt-6 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                    <Lock className="h-4 w-4" />
                  </div>
                  <span className="leading-6">
                    حماية كاملة للبيانات وتعقيم المدخلات ومنع تعديل أو حذف المعاملات بعد إرسالها من قِبل الموظف.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400">
                    <UserCheck className="h-4 w-4" />
                  </div>
                  <span className="leading-6">
                    التسجيل الإجباري بالاسم الثنائي (كلمتين على الأقل) لاعتماد الهوية الرسمية في كافة التقارير.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <span className="leading-6">
                    تحديث لحظي ذكي وتصدير احترافي للتقارير بصيغة Excel و PDF مع دعم العمل كتطبيق جوال.
                  </span>
                </div>
              </div>
            </div>

            {!hasAdmin && (
              <div className="mt-6 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                <strong className="text-[var(--accent-text)]">تهيئة النظام لأول مرة:</strong> لم يتم تسجيل مدير عام للنظام بعد. أول حساب يتم إنشاؤه سيحصل تلقائياً على صلاحية <strong>المدير العام</strong> ثم يُقفل التعيين التلقائي نهائياً.
              </div>
            )}
          </section>

          {/* Auth Form Card */}
          <section className="lg:col-span-7 enterprise-card rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
            {/* Segmented Control Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1.5 mb-6">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  tab === 'login'
                    ? 'bg-[var(--surface-bg)] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  tab === 'register'
                    ? 'bg-[var(--surface-bg)] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                إنشاء حساب جديد
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('reset');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                  tab === 'reset'
                    ? 'bg-[var(--surface-bg)] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                استعادة كلمة المرور
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs sm:text-sm text-red-800 dark:text-red-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {cooldownSeconds > 0 && (
              <div className="mb-5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200 tabular-nums">
                مؤقت الحماية نشط: يرجى الانتظار {cooldownSeconds} ثانية قبل إعادة المحاولة.
              </div>
            )}

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@organization.com"
                      className="enterprise-input w-full bg-[var(--surface-bg)] pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="enterprise-input w-full bg-[var(--surface-bg)] pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || cooldownSeconds > 0}
                  className="btn-accent w-full py-3 text-sm font-bold disabled:opacity-50 min-h-[46px] cursor-pointer"
                >
                  {loading ? 'جاري التحقق والدخول...' : 'دخول إلى النظام'}
                </button>
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label htmlFor="reg-dualname" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    الاسم الثنائي (إجباري — كلمتين على الأقل)
                  </label>
                  <div className="relative">
                    <UserPlus className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-dualname"
                      type="text"
                      required
                      value={dualName}
                      onChange={(e) => setDualName(e.target.value)}
                      placeholder="مثال: أحمد محمد"
                      className="enterprise-input w-full bg-[var(--surface-bg)] pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="employee@organization.com"
                      className="enterprise-input w-full bg-[var(--surface-bg)] pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    كلمة المرور (8 أحرف على الأقل تشمل حروفاً وأرقاماً)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="reg-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="enterprise-input w-full bg-[var(--surface-bg)] pr-10 pl-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-accent w-full py-3 text-sm font-bold disabled:opacity-50 min-h-[46px] cursor-pointer"
                >
                  {loading
                    ? 'جاري إنشاء الحساب...'
                    : !hasAdmin
                      ? 'إنشاء حساب المدير الأول'
                      : 'إنشاء حساب جديد'}
                </button>
              </form>
            )}

            {tab === 'reset' && (
              <form onSubmit={handlePasswordReset} className="space-y-4">
                <div>
                  <label htmlFor="reset-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    البريد الإلكتروني المسجل
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="employee@organization.com"
                    className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                {showLocalConfirmReset && !isFirebaseConfigured() && (
                  <>
                    <div>
                      <label htmlFor="reset-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        رمز الاستعادة (من مدير النظام)
                      </label>
                      <input
                        id="reset-code"
                        type="text"
                        required
                        dir="ltr"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="reset-new-pass" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        كلمة المرور الجديدة (8 أحرف تشمل حروفاً وأرقاماً)
                      </label>
                      <input
                        id="reset-new-pass"
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-accent w-full py-3 text-sm font-bold disabled:opacity-50 min-h-[46px] cursor-pointer"
                >
                  {loading
                    ? 'جاري التنفيذ...'
                    : showLocalConfirmReset
                      ? 'تأكيد تغيير كلمة المرور'
                      : 'إرسال طلب استعادة كلمة المرور'}
                </button>
              </form>
            )}

            {/* Google Sign-In Section */}
            <div className="mt-6 pt-5 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={loading || cooldownSeconds > 0}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] py-3 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-all min-h-[46px] cursor-pointer shadow-2xs"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>تسجيل الدخول بحساب Google</span>
              </button>
              {!isFirebaseConfigured() && (
                <p className="mt-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
                  وضع المعاينة المحلي مفعل. لتفعيل مصادقة مشروع <span className="font-mono-tabular">emp-moamalat</span> أضف <span className="font-mono-tabular">VITE_FIREBASE_API_KEY</span>.
                </p>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Mandatory Dual Name Modal for First-Time Google Sign-In */}
      {googlePending && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dualname-modal-title"
        >
          <form
            onSubmit={handleCompleteDualName}
            className="enterprise-card w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h2 id="dualname-modal-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
              إدخال الاسم الثنائي الإجباري
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              مرحباً بك (<span dir="ltr" className="font-mono-tabular">{googlePending.email}</span>). لإتمام دخولك للنظام، يرجى إدخال اسمك الثنائي الرسمي ليُعتمد في جميع المعاملات والتقارير.
            </p>
            <div>
              <label htmlFor="modal-dualname" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                الاسم الثنائي (كلمتين على الأقل)
              </label>
              <input
                id="modal-dualname"
                type="text"
                required
                autoFocus
                value={modalDualName}
                onChange={(e) => setModalDualName(e.target.value)}
                placeholder="مثال: خالد عبدالله"
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-accent w-full py-2.5 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'جاري الحفظ...' : 'حفظ الاسم والدخول للنظام'}
            </button>
          </form>
        </div>
      )}

    </div>
  );
};
