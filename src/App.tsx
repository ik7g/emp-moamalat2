import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  FilePlus2,
  FileSpreadsheet,
  FolderArchive,
  LayoutGrid,
  LogOut,
  Menu,
  MonitorOff,
  PieChart,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { ArchiveBackupPage } from './components/ArchiveBackupPage.tsx';
import { AuditLogPage } from './components/AuditLogPage.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { ComprehensiveReportPage } from './components/ComprehensiveReportPage.tsx';
import { GeneralStatsPage } from './components/GeneralStatsPage.tsx';
import { IdentitySettingsPage } from './components/IdentitySettingsPage.tsx';
import { MyMonthlyReportPage } from './components/MyMonthlyReportPage.tsx';
import { MyStatsPage } from './components/MyStatsPage.tsx';
import { NewTransactionPage } from './components/NewTransactionPage.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PageBuilderDrawer } from './components/PageBuilderDrawer.tsx';
import { ConfigurablePageGrid } from './components/PageLayoutRenderer.tsx';
import { PerformanceReportPage } from './components/PerformanceReportPage.tsx';
import { PermissionsAdminPage } from './components/PermissionsAdminPage.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ThemeSelector } from './components/ThemeSelector.tsx';
import { UsersAdminPage } from './components/UsersAdminPage.tsx';
import {
  bootstrapSession,
  getCachedIdentity,
  logoutOtherDevices,
  logoutUser,
  recordAuditEntry,
  subscribeToLiveWorkspace,
} from './services/dataStore.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type AppUser,
  type IdentitySettings,
  type PageElementConfig,
  type PageId,
  type RolePermissionsConfig,
  type SystemCountersState,
  type TransactionRecord,
} from './types/models.ts';
import { getEffectivePageLayout } from './utils/pageLayout.ts';
import {
  INACTIVITY_TIMEOUT_MS,
  canAccessPage,
  getCurrentMonthKey,
  isSessionInactive,
} from './utils/security.ts';

const THEME_STORAGE_KEY = 'emp_moamalat_theme_pref_v2';

interface NavItemDef {
  id: PageId;
  label: string;
  shortLabel: string;
  section: 'employee' | 'reports' | 'admin';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItemDef[] = [
  {
    id: 'new-transaction',
    label: 'إدخال معاملة جديدة',
    shortLabel: 'إدخال معاملة',
    section: 'employee',
    icon: FilePlus2,
  },
  {
    id: 'my-report',
    label: 'تقريري الشهري',
    shortLabel: 'تقريري',
    section: 'employee',
    icon: ClipboardList,
  },
  {
    id: 'my-stats',
    label: 'إحصائيتي الشخصية',
    shortLabel: 'إحصائيتي',
    section: 'employee',
    icon: PieChart,
  },
  {
    id: 'all-report',
    label: 'التقرير الشامل',
    shortLabel: 'التقرير الشامل',
    section: 'reports',
    icon: FileSpreadsheet,
  },
  {
    id: 'performance-report',
    label: 'التقرير المبسط (الأداء)',
    shortLabel: 'مؤشر الأداء',
    section: 'reports',
    icon: Award,
  },
  {
    id: 'general-stats',
    label: 'الإحصاءات العامة',
    shortLabel: 'الإحصاءات العامة',
    section: 'reports',
    icon: BarChart3,
  },
  {
    id: 'users-admin',
    label: 'إدارة المستخدمين',
    shortLabel: 'المستخدمون',
    section: 'admin',
    icon: Users,
  },
  {
    id: 'permissions-admin',
    label: 'إدارة الصلاحيات',
    shortLabel: 'الصلاحيات',
    section: 'admin',
    icon: Shield,
  },
  {
    id: 'identity-settings',
    label: 'الهوية والشعار والإدارة',
    shortLabel: 'الهوية والشعار',
    section: 'admin',
    icon: Building2,
  },
  {
    id: 'audit-log',
    label: 'سجل الحركات التفصيلي',
    shortLabel: 'سجل الحركات',
    section: 'admin',
    icon: Activity,
  },
  {
    id: 'archive-backup',
    label: 'الأرشيف والنسخ الاحتياطي',
    shortLabel: 'الأرشيف والنسخ',
    section: 'admin',
    icon: FolderArchive,
  },
];

const ROLE_ARABIC: Record<AppUser['role'], string> = {
  admin: 'مدير عام',
  supervisor: 'مشرف',
  employee: 'موظف',
};

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { darkMode?: boolean };
        return Boolean(parsed.darkMode);
      }
    } catch {
      // ignore
    }
    return false;
  });

  const [booting, setBooting] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [pendingDualNameUser, setPendingDualNameUser] = useState<{ uid: string; email: string } | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [identity, setIdentity] = useState<IdentitySettings>(() => getCachedIdentity());
  const [permissions, setPermissions] = useState<RolePermissionsConfig>(DEFAULT_ROLE_PERMISSIONS);
  const [counters, setCounters] = useState<SystemCountersState>({
    lastRegistrationNumber: 0,
    updatedAt: new Date().toISOString(),
  });
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageId>('new-transaction');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Top Header Dropdowns (Desktop)
  const [openMenuGroup, setOpenMenuGroup] = useState<'reports' | 'admin' | null>(null);
  const topNavRef = useRef<HTMLElement | null>(null);

  // Admin Page Structure Editor
  const [pageBuilderOpen, setPageBuilderOpen] = useState(false);

  // Cross-device logout & Inactivity timer state
  const [showOtherDevicesModal, setShowOtherDevicesModal] = useState(false);
  const [revokingDevices, setRevokingDevices] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Sync HTML Emerald Executive theme + optional dark mode class
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-indigo', 'theme-midnight', 'dark');
    root.classList.add('theme-emerald');

    if (darkMode) {
      root.classList.add('dark');
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ darkMode }));
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Sync document title & dynamic favicon/apple-touch-icon when logo updates
  useEffect(() => {
    document.title = identity.systemTitle || 'نظام تسجيل ومتابعة معاملات الموظفين';
    if (identity.logoDataUrl) {
      const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
      if (iconLink) iconLink.href = identity.logoDataUrl;
      if (appleLink) appleLink.href = identity.logoDataUrl;
    }
  }, [identity.systemTitle, identity.logoDataUrl]);

  // Close top header dropdowns on outside click or Escape
  useEffect(() => {
    if (!openMenuGroup) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (topNavRef.current && !topNavRef.current.contains(e.target as Node)) {
        setOpenMenuGroup(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuGroup(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuGroup]);

  // Initial bootstrap
  useEffect(() => {
    let active = true;
    bootstrapSession()
      .then((res) => {
        if (!active) return;
        setHasAdmin(res.hasAdmin);
        setIdentity(res.identity);
        setPermissions(res.permissions);
        setCounters(res.counters);
        setUser(res.user);
        setPendingDualNameUser(res.pendingDualNameUser ?? null);
      })
      .catch((err) => {
        if (!active) return;
        setAuthNotice((err as Error).message || null);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Force sign-out handler with notice
  const forceSignOutWithNotice = useCallback((uid: string | undefined, message: string) => {
    void logoutUser(uid).finally(() => {
      setUser(null);
      setTransactions([]);
      setPageBuilderOpen(false);
      setShowOtherDevicesModal(false);
      setIdleSecondsLeft(null);
      setAuthNotice(message);
    });
  }, []);

  // Live workspace subscription
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToLiveWorkspace({
      user,
      permissions,
      onTransactions: (txs) => {
        setWorkspaceError(null);
        setTransactions(txs);
      },
      onCounters: setCounters,
      onIdentity: setIdentity,
      onPermissions: setPermissions,
      onUserUpdated: (updated) => {
        setUser((prev) => (prev && prev.uid === updated.uid ? updated : prev));
      },
      onBanned: () => {
        forceSignOutWithNotice(
          user.uid,
          'تم حظر حسابك من قِبل مدير النظام وتم إنهاء الجلسة تلقائياً.'
        );
      },
      onSessionRevoked: () => {
        forceSignOutWithNotice(
          user.uid,
          'تم تسجيل الخروج من هذا الجهاز عبر ميزة «تسجيل الخروج من الأجهزة الأخرى».'
        );
      },
      onError: (err) => {
        setWorkspaceError(err.message || 'تعذر مزامنة السجلات مع قاعدة البيانات.');
      },
    });
    return unsub;
  }, [user?.uid, user?.role, permissions.supervisorCanViewAll, forceSignOutWithNotice]);

  // 10-Minute Inactivity Auto-Logout Watcher
  useEffect(() => {
    if (!user) {
      setIdleSecondsLeft(null);
      return;
    }

    lastActivityRef.current = Date.now();
    let lastTouchStamp = 0;

    const markActive = () => {
      const now = Date.now();
      if (now - lastTouchStamp > 1000) {
        lastTouchStamp = now;
        lastActivityRef.current = now;
        setIdleSecondsLeft((prev) => (prev !== null ? null : prev));
      }
    };

    const activityEvents = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ] as const;

    for (const evt of activityEvents) {
      window.addEventListener(evt, markActive, { passive: true });
    }

    const checkIdle = () => {
      const now = Date.now();
      if (isSessionInactive(lastActivityRef.current, now, INACTIVITY_TIMEOUT_MS)) {
        forceSignOutWithNotice(
          user.uid,
          'تم تسجيل الخروج تلقائياً لعدم وجود نشاط لمدة 10 دقائق حفاظاً على أمان الحساب.'
        );
        return;
      }
      const remainingMs = INACTIVITY_TIMEOUT_MS - (now - lastActivityRef.current);
      if (remainingMs <= 60_000) {
        setIdleSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setIdleSecondsLeft(null);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(checkIdle, 5000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, markActive);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [user?.uid, forceSignOutWithNotice]);

  const accessibleNavItems = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => canAccessPage(user.role, item.id, permissions));
  }, [user, permissions]);

  useEffect(() => {
    if (!user || accessibleNavItems.length === 0) return;
    if (!accessibleNavItems.some((i) => i.id === activePage)) {
      setActivePage(accessibleNavItems[0].id);
    }
  }, [user, accessibleNavItems, activePage]);

  const myCurrentTransactions = useMemo(
    () => (user ? transactions.filter((t) => t.userId === user.uid) : []),
    [transactions, user]
  );

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    setMobileDrawerOpen(false);
    setOpenMenuGroup(null);
    if (user && identity.trackNavigationAudit) {
      const item = NAV_ITEMS.find((n) => n.id === page);
      const pageLabel = page === 'audit-log' ? 'سجل الحركات (Logs)' : (item?.label ?? page);
      const targetPageKey = page === 'audit-log' ? 'logs' : page;
      void recordAuditEntry(
        user,
        'تنقل وبحث',
        `قام المستخدم (${user.dualName}) بالانتقال إلى صفحة ${pageLabel} (${page})`,
        false,
        identity.trackNavigationAudit,
        {
          actionTitle: `الانتقال إلى صفحة ${pageLabel}`,
          metadata: {
            targetPage: targetPageKey,
            pageTitle: pageLabel,
          },
        }
      );
    }
  };

  const handleToggleDarkMode = () => {
    setDarkMode((prev) => !prev);
  };

  const handleLogout = async () => {
    await logoutUser(user?.uid);
    setUser(null);
    setTransactions([]);
    setPageBuilderOpen(false);
    setAuthNotice(null);
  };

  const handleConfirmLogoutOtherDevices = async () => {
    if (!user) return;
    setRevokingDevices(true);
    setWorkspaceError(null);
    try {
      const msg = await logoutOtherDevices(user);
      setShowOtherDevicesModal(false);
      setSessionNotice(msg);
      window.setTimeout(() => setSessionNotice(null), 6000);
    } catch (err) {
      setShowOtherDevicesModal(false);
      setWorkspaceError((err as Error).message || 'تعذر تسجيل الخروج من الأجهزة الأخرى.');
    } finally {
      setRevokingDevices(false);
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--app-bg)] text-slate-700 dark:text-slate-200">
        <div className="enterprise-card rounded-2xl px-8 py-6 text-center space-y-2">
          <p className="font-display text-lg font-bold">جاري تهيئة النظام...</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">نظام تسجيل ومتابعة معاملات الموظفين</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator />
        <AuthScreen
          hasAdmin={hasAdmin}
          identity={identity}
          darkMode={darkMode}
          onToggleDarkMode={handleToggleDarkMode}
          pendingDualNameUser={pendingDualNameUser}
          externalNotice={authNotice}
          onAuthenticated={(signedInUser) => {
            setUser(signedInUser);
            setHasAdmin(true);
            setPendingDualNameUser(null);
            setAuthNotice(null);
          }}
        />
      </>
    );
  }

  const mobileBottomItems = accessibleNavItems.slice(0, 4);
  const userInitial = user.dualName.trim().slice(0, 1) || 'م';

  const employeeNavItems = accessibleNavItems.filter((i) => i.section === 'employee');
  const reportsNavItems = accessibleNavItems.filter((i) => i.section === 'reports');
  const adminNavItems = accessibleNavItems.filter((i) => i.section === 'admin');

  const activeReportItem = reportsNavItems.find((i) => i.id === activePage);
  const activeAdminItem = adminNavItems.find((i) => i.id === activePage);

  const renderAdminWrappedPage = (
    pageId: PageId,
    mainNode: React.ReactNode
  ) => (
    <ConfigurablePageGrid
      layout={getEffectivePageLayout(pageId, identity.pageLayouts)}
      transactions={transactions}
      counters={counters}
      user={user}
      renderBuiltin={(el: PageElementConfig) => {
        if (el.builtinKey === 'header') {
          return (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {el.title}
                </h2>
                {el.subtitle && (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {el.subtitle}
                  </p>
                )}
              </div>
              {pageId === 'identity-settings' && user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setPageBuilderOpen(true)}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span>محرر هياكل الصفحات</span>
                </button>
              )}
            </div>
          );
        }
        if (el.builtinKey === 'main-content') {
          return mainNode;
        }
        return null;
      }}
    />
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--app-bg)] text-slate-900 dark:text-slate-100">
      <OfflineIndicator />

      {/* Top App Header: Brand & User Name (Right) | Navigation Menu (Center) | Action Buttons (Left) */}
      <header className="no-print sticky top-0 z-30 min-h-16 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] backdrop-blur-md px-3 sm:px-5 lg:px-6 py-2 flex items-center justify-between gap-3 shadow-2xs">
        {/* Right Side: Mobile Menu Trigger + Logo + System Title + User Identity */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="فتح القائمة"
            className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] shrink-0 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>

          {identity.logoDataUrl ? (
            <img
              src={identity.logoDataUrl}
              alt={identity.entityName}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-xl object-contain border border-[var(--border-subtle)] bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white shadow-xs shrink-0">
              <Building2 className="h-4 w-4" />
            </div>
          )}

          <div className="min-w-0 max-w-[180px] sm:max-w-[230px] xl:max-w-[270px]">
            <h1 className="font-display text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {identity.systemTitle}
            </h1>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
              <span className="font-bold text-[var(--accent-text)]">{user.dualName}</span> · {ROLE_ARABIC[user.role]}
            </p>
          </div>
        </div>

        {/* Center Navigation Menu (Desktop lg+ — Moved cleanly from Right Sidebar to Top Bar) */}
        <nav
          ref={topNavRef}
          aria-label="القائمة الرئيسية"
          className="hidden lg:flex items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-muted)]/85 p-1 shadow-2xs"
        >
          {employeeNavItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-bg)] hover:text-[var(--accent-text)]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-slate-400 dark:text-slate-400'}`} />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}

          {reportsNavItems.length > 0 && (
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenuGroup === 'reports'}
                onClick={() => setOpenMenuGroup((prev) => (prev === 'reports' ? null : 'reports'))}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeReportItem
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-bg)] hover:text-[var(--accent-text)]'
                }`}
              >
                <BarChart3 className={`h-3.5 w-3.5 shrink-0 ${activeReportItem ? 'text-white' : 'text-slate-400'}`} />
                <span>
                  {activeReportItem ? `التقارير: ${activeReportItem.shortLabel}` : 'التقارير والإحصاءات'}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openMenuGroup === 'reports' ? 'rotate-180' : ''}`} />
              </button>

              {openMenuGroup === 'reports' && (
                <div
                  role="menu"
                  className="enterprise-card absolute right-0 top-full mt-2 w-60 rounded-2xl p-1.5 shadow-xl z-50 space-y-0.5"
                >
                  {reportsNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-right transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-primary)] text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminNavItems.length > 0 && (
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenuGroup === 'admin'}
                onClick={() => setOpenMenuGroup((prev) => (prev === 'admin' ? null : 'admin'))}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeAdminItem
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-bg)] hover:text-[var(--accent-text)]'
                }`}
              >
                <Shield className={`h-3.5 w-3.5 shrink-0 ${activeAdminItem ? 'text-white' : 'text-slate-400'}`} />
                <span>
                  {activeAdminItem ? `الإدارة: ${activeAdminItem.shortLabel}` : 'الإدارة'}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openMenuGroup === 'admin' ? 'rotate-180' : ''}`} />
              </button>

              {openMenuGroup === 'admin' && (
                <div
                  role="menu"
                  className="enterprise-card absolute right-0 top-full mt-2 w-64 rounded-2xl p-1.5 shadow-xl z-50 space-y-0.5"
                >
                  {adminNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-right transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-primary)] text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Left Side: Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => setPageBuilderOpen(true)}
              aria-label="التحكم في عناصر الصفحات"
              title="التحكم في كل العناصر في كل صفحة بشكل منفصل (للمدير فقط)"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-2.5 sm:px-3 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-xs"
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span className="hidden xl:inline">التحكم بالعناصر</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowOtherDevicesModal(true)}
            aria-label="تسجيل الخروج من الأجهزة الأخرى"
            title="تسجيل الخروج من جميع الأجهزة الأخرى"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-2.5 sm:px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-xs"
          >
            <MonitorOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="hidden xl:inline">الأجهزة الأخرى</span>
          </button>

          <PWAInstallButton />

          <ThemeSelector
            darkMode={darkMode}
            onToggleDarkMode={handleToggleDarkMode}
          />

          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-2.5 sm:px-3 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-xs"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Collapsible Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-76 max-w-[86vw] h-full bg-[var(--surface-bg)] border-l border-[var(--border-subtle)] p-4 overflow-y-auto flex flex-col justify-between shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] font-display text-sm font-extrabold">
                    {userInitial}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold truncate">{user.dualName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{ROLE_ARABIC[user.role]}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="space-y-1.5">
                {accessibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-xs font-semibold transition-all ${
                        active
                          ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Width Content Viewport (No Desktop Sidebar) */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-[1600px] w-full mx-auto space-y-5">
          {idleSecondsLeft !== null && (
            <div
              role="alert"
              className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-100"
            >
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  بسبب عدم وجود نشاط، سيتم تسجيل الخروج تلقائياً خلال{' '}
                  <strong className="tabular-nums">{idleSecondsLeft.toLocaleString('ar-EG')}</strong> ثانية.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  lastActivityRef.current = Date.now();
                  setIdleSecondsLeft(null);
                }}
                className="btn-accent px-3.5 py-1.5 text-xs font-bold cursor-pointer"
              >
                البقاء متصلاً
              </button>
            </div>
          )}

          {sessionNotice && (
            <div
              role="status"
              className="no-print flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{sessionNotice}</span>
            </div>
          )}

          {workspaceError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs sm:text-sm font-medium text-red-800 dark:text-red-200"
            >
              تعذر تحديث البيانات لحظياً: {workspaceError}
            </div>
          )}

          {activePage === 'new-transaction' && (
            <NewTransactionPage
              user={user}
              counters={counters}
              recentMyTransactions={myCurrentTransactions}
              allVisibleTransactions={transactions}
              layout={getEffectivePageLayout('new-transaction', identity.pageLayouts)}
              onCreated={(created) => {
                if (created.monthKey === getCurrentMonthKey()) {
                  setTransactions((prev) => {
                    if (prev.some((t) => t.id === created.id)) return prev;
                    return [created, ...prev].sort(
                      (a, b) => b.registrationNumber - a.registrationNumber
                    );
                  });
                }
              }}
            />
          )}
          {activePage === 'my-report' && (
            <MyMonthlyReportPage
              user={user}
              permissions={permissions}
              currentMonthTransactions={transactions}
              counters={counters}
              layout={getEffectivePageLayout('my-report', identity.pageLayouts)}
            />
          )}
          {activePage === 'my-stats' && (
            <MyStatsPage
              user={user}
              currentMonthTransactions={transactions}
              counters={counters}
              layout={getEffectivePageLayout('my-stats', identity.pageLayouts)}
            />
          )}
          {activePage === 'all-report' && (
            <ComprehensiveReportPage
              user={user}
              identity={identity}
              permissions={permissions}
              currentMonthTransactions={transactions}
              counters={counters}
              layout={getEffectivePageLayout('all-report', identity.pageLayouts)}
              onOpenPageBuilder={() => setPageBuilderOpen(true)}
              onIdentityUpdated={setIdentity}
            />
          )}
          {activePage === 'performance-report' && (
            <PerformanceReportPage
              user={user}
              identity={identity}
              permissions={permissions}
              currentMonthTransactions={transactions}
              counters={counters}
              layout={getEffectivePageLayout('performance-report', identity.pageLayouts)}
              onOpenPageBuilder={() => setPageBuilderOpen(true)}
              onIdentityUpdated={setIdentity}
            />
          )}
          {activePage === 'general-stats' && (
            <GeneralStatsPage
              currentMonthTransactions={transactions}
              user={user}
              counters={counters}
              layout={getEffectivePageLayout('general-stats', identity.pageLayouts)}
            />
          )}
          {activePage === 'users-admin' &&
            renderAdminWrappedPage(
              'users-admin',
              <UsersAdminPage currentUser={user} hideHeader />
            )}
          {activePage === 'permissions-admin' &&
            renderAdminWrappedPage(
              'permissions-admin',
              <PermissionsAdminPage
                user={user}
                permissions={permissions}
                hideHeader
                onPermissionsUpdated={setPermissions}
              />
            )}
          {activePage === 'identity-settings' &&
            renderAdminWrappedPage(
              'identity-settings',
              <IdentitySettingsPage
                user={user}
                identity={identity}
                hideHeader
                onOpenPageBuilder={() => setPageBuilderOpen(true)}
                onIdentityUpdated={setIdentity}
              />
            )}
          {activePage === 'audit-log' &&
            renderAdminWrappedPage(
              'audit-log',
              <AuditLogPage
                currentUser={user}
                trackNavigationAudit={identity.trackNavigationAudit}
                hideHeader
              />
            )}
          {activePage === 'archive-backup' &&
            renderAdminWrappedPage(
              'archive-backup',
              <ArchiveBackupPage
                currentUser={user}
                permissions={permissions}
                hideHeader
              />
            )}
        </main>
      </div>

      {/* Confirm Logout Other Devices Modal */}
      {showOtherDevicesModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد تسجيل الخروج من الأجهزة الأخرى"
        >
          <div className="enterprise-card w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
                <MonitorOff className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                تسجيل الخروج من الأجهزة الأخرى
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              سيتم إنهاء جميع الجلسات المفتوحة لحسابك على أي أجهزة أو متصفحات أخرى فوراً، مع بقاء جلستك الحالية على هذا الجهاز نشطة.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={revokingDevices}
                onClick={() => setShowOtherDevicesModal(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={revokingDevices}
                onClick={() => void handleConfirmLogoutOtherDevices()}
                className="btn-accent px-5 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {revokingDevices ? 'جاري التنفيذ...' : 'تأكيد إنهاء الأجهزة الأخرى'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin-Only Page Structure Editor Drawer */}
      {user.role === 'admin' && (
        <PageBuilderDrawer
          open={pageBuilderOpen}
          user={user}
          activePage={activePage}
          identity={identity}
          onClose={() => setPageBuilderOpen(false)}
          onIdentityUpdated={setIdentity}
        />
      )}

      {/* Mobile Fixed Bottom Navigation (<= 64px height) */}
      <nav
        aria-label="التنقل السريع للجوال"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe border-t border-[var(--border-subtle)] bg-[var(--header-bg)] backdrop-blur-md grid grid-cols-4 items-center"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-full px-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'text-[var(--accent-text)]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
