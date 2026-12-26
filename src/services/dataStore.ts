import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseServices, isFirebaseConfigured } from '../lib/firebase.ts';
import {
  DEFAULT_IDENTITY_SETTINGS,
  DEFAULT_ROLE_PERMISSIONS,
  type AppUser,
  type AuditActionType,
  type AuditLogEntry,
  type ClientNetworkInfo,
  type IdentitySettings,
  type RolePermissionsConfig,
  type SystemBackupPayload,
  type SystemConfigState,
  type SystemCountersState,
  type TransactionRecord,
  type UserRole,
} from '../types/models.ts';
import {
  getCurrentMonthKey,
  isSessionRevokedByOtherDevice,
  sanitizeText,
  validateDualName,
  validateEmail,
  validatePassword,
  validateTransactionInput,
} from '../utils/security.ts';
import { sanitizePageLayouts } from '../utils/pageLayout.ts';
import { getOrCreateDeviceId, parseUserAgentSummary } from '../utils/auditLog.ts';

const IDENTITY_CACHE_KEY = 'emp_moamalat_identity_cache_v1';
const SESSION_EPOCH_KEY_PREFIX = 'emp_moamalat_session_epoch_';

// In-memory bearer token for Express local mode (never stored in localStorage)
let localSessionToken: string | null = null;
let cachedNetInfo: ClientNetworkInfo | null = null;
let revokingOwnSessions = false;

function getStoredSessionEpochMs(uid: string): number | null {
  try {
    const raw = localStorage.getItem(`${SESSION_EPOCH_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function setStoredSessionEpochMs(uid: string, epochIsoOrMs: string | number | undefined): void {
  try {
    const ms =
      typeof epochIsoOrMs === 'number'
        ? epochIsoOrMs
        : epochIsoOrMs
          ? Date.parse(epochIsoOrMs)
          : Date.now();
    if (Number.isFinite(ms)) {
      localStorage.setItem(`${SESSION_EPOCH_KEY_PREFIX}${uid}`, String(ms));
    }
  } catch {
    // ignore storage errors
  }
}

function clearStoredSessionEpoch(uid: string): void {
  try {
    localStorage.removeItem(`${SESSION_EPOCH_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function getCachedIdentity(): IdentitySettings {
  try {
    const raw = localStorage.getItem(IDENTITY_CACHE_KEY);
    if (!raw) return DEFAULT_IDENTITY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<IdentitySettings>;
    return {
      ...DEFAULT_IDENTITY_SETTINGS,
      ...parsed,
      reportTemplate: {
        ...DEFAULT_IDENTITY_SETTINGS.reportTemplate,
        ...(parsed.reportTemplate ?? {}),
      },
      pageLayouts: sanitizePageLayouts(parsed.pageLayouts),
    };
  } catch {
    return DEFAULT_IDENTITY_SETTINGS;
  }
}

export function setCachedIdentity(identity: IdentitySettings): void {
  try {
    localStorage.setItem(IDENTITY_CACHE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore quota errors on localStorage cache
  }
}

async function getClientNetworkInfo(): Promise<ClientNetworkInfo> {
  const deviceId = getOrCreateDeviceId();
  if (cachedNetInfo) {
    return {
      ...cachedNetInfo,
      deviceId: cachedNetInfo.deviceId || deviceId,
    };
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const res = await fetch('/api/client-info', {
      headers: {
        ...(tz ? { 'X-Client-Timezone': tz } : {}),
        'X-Device-Id': deviceId,
      },
    });
    if (res.ok) {
      const json = (await res.json()) as ClientNetworkInfo;
      const baseBrowser = json.deviceBrowser || 'متصفح ويب';
      cachedNetInfo = {
        ...json,
        deviceId: json.deviceId || deviceId,
        deviceBrowser: baseBrowser.includes('معرف الجهاز:')
          ? baseBrowser
          : `${baseBrowser} | معرف الجهاز: ${deviceId}`,
      };
      return cachedNetInfo;
    }
  } catch {
    // Ignore
  }
  const browserSummary =
    typeof navigator !== 'undefined' ? parseUserAgentSummary(navigator.userAgent) : 'متصفح ويب';
  return {
    deviceBrowser: `${browserSummary} | معرف الجهاز: ${deviceId}`,
    deviceId,
    ipv4: 'غير متوفر',
    ipv6: 'غير متوفر',
    location: 'غير محدد',
  };
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  headers.set('X-Device-Id', getOrCreateDeviceId());
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (localSessionToken) {
    headers.set('Authorization', `Bearer ${localSessionToken}`);
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (tz) {
    headers.set('X-Client-Timezone', tz);
  }
  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string; retryAfterSeconds?: number };
  if (!res.ok) {
    const err = new Error(data.error || 'حدث خطأ أثناء الاتصال بالخادم.') as Error & {
      code?: string;
      status?: number;
      retryAfterSeconds?: number;
    };
    err.code = data.code;
    err.status = res.status;
    err.retryAfterSeconds = data.retryAfterSeconds;
    throw err;
  }
  return data;
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapFirestoreUser(id: string, d: DocumentData): AppUser {
  return {
    uid: String(d.uid || id),
    email: String(d.email || ''),
    dualName: String(d.dualName || ''),
    role: (['admin', 'supervisor', 'employee'].includes(d.role) ? d.role : 'employee') as UserRole,
    isBanned: Boolean(d.isBanned),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
    lastLoginAt: d.lastLoginAt ? tsToIso(d.lastLoginAt) : undefined,
  };
}

function mapFirestoreTransaction(id: string, d: DocumentData): TransactionRecord {
  return {
    id,
    registrationNumber: Number(d.registrationNumber || 0),
    userId: String(d.userId || ''),
    employeeName: String(d.employeeName || ''),
    count: Number(d.count || 0),
    date: String(d.date || ''),
    monthKey: String(d.monthKey || ''),
    dayName: String(d.dayName || ''),
    notes: String(d.notes || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

// ============================================================================
// Auth & Session Operations
// ============================================================================

export interface BootstrapState {
  mode: 'firebase' | 'local';
  hasAdmin: boolean;
  identity: IdentitySettings;
  permissions: RolePermissionsConfig;
  counters: SystemCountersState;
  user: AppUser | null;
  pendingDualNameUser?: { uid: string; email: string } | null;
}

export async function bootstrapSession(): Promise<BootstrapState> {
  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{
      hasAdmin: boolean;
      identity: IdentitySettings;
      permissions: RolePermissionsConfig;
      counters: SystemCountersState;
      user: AppUser | null;
    }>('/api/store/bootstrap');
    setCachedIdentity(res.identity);
    return {
      mode: 'local',
      ...res,
      pendingDualNameUser: null,
    };
  }

  const fb = getFirebaseServices()!;
  const currentFbUser = await new Promise<FirebaseUser | null>((resolve) => {
    const timer = setTimeout(() => resolve(fb.auth.currentUser), 4000);
    const unsub = onAuthStateChanged(fb.auth, (u) => {
      clearTimeout(timer);
      unsub();
      resolve(u);
    });
  });

  // Never perform unauthenticated Firestore reads before sign-in (saves quota & respects rules)
  if (!currentFbUser) {
    return {
      mode: 'firebase',
      hasAdmin: true,
      identity: getCachedIdentity(),
      permissions: DEFAULT_ROLE_PERMISSIONS,
      counters: { lastRegistrationNumber: 0, updatedAt: new Date().toISOString() },
      user: null,
      pendingDualNameUser: null,
    };
  }

  const withTimeout = <T,>(promise: Promise<T>, ms = 5000): Promise<T | null> =>
    Promise.race([
      promise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
    ]);

  const [configSnap, identitySnap, permissionsSnap, countersSnap, userSnap] = await Promise.all([
    withTimeout(getDoc(doc(fb.db, 'system', 'config')).catch(() => null)),
    withTimeout(getDoc(doc(fb.db, 'system', 'identity')).catch(() => null)),
    withTimeout(getDoc(doc(fb.db, 'system', 'permissions')).catch(() => null)),
    withTimeout(getDoc(doc(fb.db, 'system', 'counters')).catch(() => null)),
    withTimeout(getDoc(doc(fb.db, 'users', currentFbUser.uid)).catch(() => null)),
  ]);

  const hasAdmin = Boolean(configSnap?.exists() && configSnap.data()?.hasAdmin);
  const identity: IdentitySettings = identitySnap?.exists()
    ? {
        ...DEFAULT_IDENTITY_SETTINGS,
        ...(identitySnap.data() as Partial<IdentitySettings>),
        pageLayouts: sanitizePageLayouts((identitySnap.data() as Partial<IdentitySettings>)?.pageLayouts),
      }
    : getCachedIdentity();
  setCachedIdentity(identity);

  const permissions: RolePermissionsConfig = permissionsSnap?.exists()
    ? { ...DEFAULT_ROLE_PERMISSIONS, ...(permissionsSnap.data() as Partial<RolePermissionsConfig>) }
    : DEFAULT_ROLE_PERMISSIONS;

  const counters: SystemCountersState = countersSnap?.exists()
    ? {
        lastRegistrationNumber: Number(countersSnap.data()?.lastRegistrationNumber || 0),
        updatedAt: tsToIso(countersSnap.data()?.updatedAt),
      }
    : { lastRegistrationNumber: 0, updatedAt: new Date().toISOString() };

  if (!userSnap || !userSnap.exists()) {
    return {
      mode: 'firebase',
      hasAdmin,
      identity,
      permissions,
      counters,
      user: null,
      pendingDualNameUser: {
        uid: currentFbUser.uid,
        email: currentFbUser.email || '',
      },
    };
  }

  const appUser = mapFirestoreUser(userSnap.id, userSnap.data());
  if (appUser.isBanned) {
    await signOut(fb.auth);
    throw new Error('تم حظر هذا الحساب من قِبل الإدارة. تم إنهاء الجلسة تلقائياً.');
  }

  const storedEpoch = getStoredSessionEpochMs(appUser.uid);
  if (storedEpoch !== null && isSessionRevokedByOtherDevice(appUser.lastLoginAt, storedEpoch)) {
    clearStoredSessionEpoch(appUser.uid);
    await signOut(fb.auth);
    throw new Error('تم إنهاء هذه الجلسة عبر ميزة «تسجيل الخروج من الأجهزة الأخرى».');
  }
  if (storedEpoch === null) {
    setStoredSessionEpochMs(appUser.uid, appUser.lastLoginAt ?? Date.now());
  }

  return {
    mode: 'firebase',
    hasAdmin,
    identity,
    permissions,
    counters,
    user: appUser,
    pendingDualNameUser: null,
  };
}

export async function registerWithEmail(params: {
  email: string;
  password: string;
  dualName: string;
}): Promise<{ user: AppUser; hasAdmin: boolean }> {
  const emailCheck = validateEmail(params.email);
  if (!emailCheck.valid) throw new Error(emailCheck.error);
  const nameCheck = validateDualName(params.dualName);
  if (!nameCheck.valid) throw new Error(nameCheck.error);
  const passCheck = validatePassword(params.password);
  if (!passCheck.valid) throw new Error(passCheck.error);

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ user: AppUser; token: string; hasAdmin: boolean }>(
      '/api/store/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({
          email: emailCheck.sanitized,
          password: params.password,
          dualName: nameCheck.sanitized,
        }),
      }
    );
    localSessionToken = res.token;
    return { user: res.user, hasAdmin: res.hasAdmin };
  }

  const fb = getFirebaseServices()!;
  const cred = await createUserWithEmailAndPassword(fb.auth, emailCheck.sanitized, params.password);
  const uid = cred.user.uid;

  const assignedRole = await runTransaction(fb.db, async (tx) => {
    const configRef = doc(fb.db, 'system', 'config');
    const configSnap = await tx.get(configRef);
    let role: UserRole = 'employee';
    if (!configSnap.exists() || !configSnap.data()?.hasAdmin) {
      role = 'admin';
      tx.set(configRef, {
        hasAdmin: true,
        firstAdminUid: uid,
        updatedAt: serverTimestamp(),
      });
    }
    const userRef = doc(fb.db, 'users', uid);
    tx.set(userRef, {
      uid,
      email: emailCheck.sanitized,
      dualName: nameCheck.sanitized,
      role,
      isBanned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });
    return role;
  });

  const now = new Date().toISOString();
  const appUser: AppUser = {
    uid,
    email: emailCheck.sanitized,
    dualName: nameCheck.sanitized,
    role: assignedRole,
    isBanned: false,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await recordAuditEntry(
    appUser,
    'إنشاء حساب',
    assignedRole === 'admin'
      ? `تم تسجيل أول حساب مدير عام للنظام: ${appUser.dualName}`
      : `تم إنشاء حساب موظف جديد: ${appUser.dualName}`,
    true
  );

  setStoredSessionEpochMs(appUser.uid, now);
  return { user: appUser, hasAdmin: true };
}

export async function loginWithEmail(params: {
  email: string;
  password: string;
}): Promise<{ user: AppUser }> {
  const emailCheck = validateEmail(params.email);
  if (!emailCheck.valid) throw new Error(emailCheck.error);

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ user: AppUser; token: string }>('/api/store/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: emailCheck.sanitized, password: params.password }),
    });
    localSessionToken = res.token;
    return { user: res.user };
  }

  const fb = getFirebaseServices()!;
  const cred = await signInWithEmailAndPassword(fb.auth, emailCheck.sanitized, params.password);
  const userSnap = await getDoc(doc(fb.db, 'users', cred.user.uid));
  if (!userSnap.exists()) {
    throw new Error('لم يتم العثور على ملف الموظف. يرجى إكمال بيانات الاسم الثنائي.');
  }
  const appUser = mapFirestoreUser(userSnap.id, userSnap.data());
  if (appUser.isBanned) {
    await signOut(fb.auth);
    throw new Error('تم حظر هذا الحساب من قِبل مدير النظام.');
  }

  setStoredSessionEpochMs(appUser.uid, appUser.lastLoginAt ?? Date.now());
  await recordAuditEntry(appUser, 'تسجيل دخول', `قام ${appUser.dualName} بتسجيل الدخول للنظام`, true);
  return { user: appUser };
}

export async function signInWithGooglePopup(): Promise<
  | { status: 'authenticated'; user: AppUser }
  | { status: 'needs_dual_name'; uid: string; email: string }
> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'تسجيل الدخول عبر Google يتطلب ضبط متغيرات Firebase لمشروع emp-moamalat أولاً. يمكنك استخدام البريد الإلكتروني وكلمة المرور مباشرة في وضع المعاينة الحالي.'
    );
  }

  const fb = getFirebaseServices()!;
  const result = await signInWithPopup(fb.auth, fb.googleProvider);
  const fbUser = result.user;
  const userSnap = await getDoc(doc(fb.db, 'users', fbUser.uid));

  if (!userSnap.exists()) {
    return {
      status: 'needs_dual_name',
      uid: fbUser.uid,
      email: fbUser.email || '',
    };
  }

  const appUser = mapFirestoreUser(userSnap.id, userSnap.data());
  if (appUser.isBanned) {
    await signOut(fb.auth);
    throw new Error('تم حظر هذا الحساب من قِبل مدير النظام.');
  }

  setStoredSessionEpochMs(appUser.uid, appUser.lastLoginAt ?? Date.now());
  await recordAuditEntry(appUser, 'تسجيل دخول', `قام ${appUser.dualName} بتسجيل الدخول عبر Google`, true);
  return { status: 'authenticated', user: appUser };
}

export async function completeDualNameSetup(params: {
  uid: string;
  email: string;
  dualName: string;
}): Promise<AppUser> {
  const nameCheck = validateDualName(params.dualName);
  if (!nameCheck.valid) throw new Error(nameCheck.error);

  const fb = getFirebaseServices();
  if (!fb) throw new Error('Firebase غير مهيأ.');

  const assignedRole = await runTransaction(fb.db, async (tx) => {
    const configRef = doc(fb.db, 'system', 'config');
    const configSnap = await tx.get(configRef);
    let role: UserRole = 'employee';
    if (!configSnap.exists() || !configSnap.data()?.hasAdmin) {
      role = 'admin';
      tx.set(configRef, {
        hasAdmin: true,
        firstAdminUid: params.uid,
        updatedAt: serverTimestamp(),
      });
    }
    const userRef = doc(fb.db, 'users', params.uid);
    tx.set(userRef, {
      uid: params.uid,
      email: params.email,
      dualName: nameCheck.sanitized,
      role,
      isBanned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });
    return role;
  });

  const now = new Date().toISOString();
  const appUser: AppUser = {
    uid: params.uid,
    email: params.email,
    dualName: nameCheck.sanitized,
    role: assignedRole,
    isBanned: false,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await recordAuditEntry(
    appUser,
    'إنشاء حساب',
    `أكمل ${appUser.dualName} التسجيل بالاسم الثنائي (${assignedRole})`,
    true
  );
  setStoredSessionEpochMs(appUser.uid, now);
  return appUser;
}

export async function requestPasswordReset(email: string): Promise<string> {
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) throw new Error(emailCheck.error);

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ message: string }>('/api/store/auth/reset-request', {
      method: 'POST',
      body: JSON.stringify({ email: emailCheck.sanitized }),
    });
    return res.message;
  }

  const fb = getFirebaseServices()!;
  await sendPasswordResetEmail(fb.auth, emailCheck.sanitized);
  return 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح.';
}

export async function confirmLocalPasswordReset(params: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<string> {
  const res = await apiFetch<{ message: string }>('/api/store/auth/reset-confirm', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.message;
}

export async function logoutUser(uid?: string): Promise<void> {
  if (uid) clearStoredSessionEpoch(uid);
  if (!isFirebaseConfigured()) {
    localSessionToken = null;
    await apiFetch('/api/store/auth/logout', { method: 'POST' }).catch(() => undefined);
    return;
  }
  const fb = getFirebaseServices();
  if (fb) {
    await signOut(fb.auth);
  }
}

export async function logoutOtherDevices(user: AppUser): Promise<string> {
  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ ok: boolean; token: string; message: string }>(
      '/api/store/auth/logout-other-devices',
      { method: 'POST' }
    );
    localSessionToken = res.token;
    return res.message;
  }

  const fb = getFirebaseServices()!;
  revokingOwnSessions = true;
  try {
    const userRef = doc(fb.db, 'users', user.uid);
    await updateDoc(userRef, {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const freshSnap = await getDoc(userRef);
    const freshEpoch = freshSnap.exists()
      ? tsToIso(freshSnap.data()?.lastLoginAt)
      : new Date().toISOString();
    setStoredSessionEpochMs(user.uid, freshEpoch);

    await recordAuditEntry(
      user,
      'تسجيل دخول',
      `قام ${user.dualName} بتسجيل الخروج من جميع الأجهزة الأخرى`,
      true
    );
    return 'تم تسجيل الخروج من جميع الأجهزة الأخرى بنجاح، مع إبقاء جلستك الحالية نشطة.';
  } finally {
    setTimeout(() => {
      revokingOwnSessions = false;
    }, 1000);
  }
}

// ============================================================================
// Live Subscriptions (Quota-Optimized: Current Month Only!)
// ============================================================================

export function subscribeToLiveWorkspace(params: {
  user: AppUser;
  permissions: RolePermissionsConfig;
  onTransactions: (txs: TransactionRecord[]) => void;
  onCounters: (counters: SystemCountersState) => void;
  onIdentity: (identity: IdentitySettings) => void;
  onPermissions: (permissions: RolePermissionsConfig) => void;
  onUserUpdated: (user: AppUser) => void;
  onBanned: () => void;
  onSessionRevoked?: () => void;
  onError: (err: Error) => void;
}): Unsubscribe {
  const currentMonthKey = getCurrentMonthKey();

  if (!isFirebaseConfigured()) {
    let active = true;
    const loadCurrent = async () => {
      if (!active) return;
      try {
        const [boot, txData] = await Promise.all([
          apiFetch<{
            identity: IdentitySettings;
            permissions: RolePermissionsConfig;
            counters: SystemCountersState;
            user: AppUser | null;
          }>('/api/store/bootstrap'),
          apiFetch<{ transactions: TransactionRecord[]; counters: SystemCountersState }>(
            '/api/store/transactions/current'
          ),
        ]);
        if (!active) return;
        if (boot.user) {
          if (boot.user.isBanned) {
            params.onBanned();
            return;
          }
          params.onUserUpdated(boot.user);
        }
        setCachedIdentity(boot.identity);
        params.onIdentity(boot.identity);
        params.onPermissions(boot.permissions);
        params.onCounters(txData.counters);
        params.onTransactions(txData.transactions);
      } catch (err) {
        const e = err as Error & { code?: string };
        if (e.code === 'SESSION_REVOKED') {
          params.onSessionRevoked?.();
        } else if (e.code === 'ACCOUNT_BANNED') {
          params.onBanned();
        } else {
          params.onError(e);
        }
      }
    };

    void loadCurrent();

    const eventSource = new EventSource('/api/store/events');
    eventSource.onmessage = () => {
      void loadCurrent();
    };

    return () => {
      active = false;
      eventSource.close();
    };
  }

  const fb = getFirebaseServices()!;
  const unsubs: Unsubscribe[] = [];

  // 1. User status & cross-device session revocation listener
  unsubs.push(
    onSnapshot(
      doc(fb.db, 'users', params.user.uid),
      (snap) => {
        if (!snap.exists()) return;
        const updated = mapFirestoreUser(snap.id, snap.data());
        if (updated.isBanned) {
          params.onBanned();
          return;
        }
        if (!revokingOwnSessions) {
          const localEpoch = getStoredSessionEpochMs(updated.uid);
          if (localEpoch === null) {
            setStoredSessionEpochMs(updated.uid, updated.lastLoginAt ?? Date.now());
          } else if (isSessionRevokedByOtherDevice(updated.lastLoginAt, localEpoch)) {
            clearStoredSessionEpoch(updated.uid);
            params.onSessionRevoked?.();
            return;
          }
        }
        params.onUserUpdated(updated);
      },
      (err) => params.onError(err)
    )
  );

  // 2. Counters listener (single doc)
  unsubs.push(
    onSnapshot(
      doc(fb.db, 'system', 'counters'),
      (snap) => {
        if (snap.exists()) {
          params.onCounters({
            lastRegistrationNumber: Number(snap.data()?.lastRegistrationNumber || 0),
            updatedAt: tsToIso(snap.data()?.updatedAt),
          });
        }
      },
      (err) => params.onError(err)
    )
  );

  // 3. Identity & Permissions listeners
  unsubs.push(
    onSnapshot(
      doc(fb.db, 'system', 'identity'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<IdentitySettings>;
          const next: IdentitySettings = {
            ...DEFAULT_IDENTITY_SETTINGS,
            ...data,
            pageLayouts: sanitizePageLayouts(data.pageLayouts),
          };
          setCachedIdentity(next);
          params.onIdentity(next);
        }
      },
      () => undefined
    )
  );

  unsubs.push(
    onSnapshot(
      doc(fb.db, 'system', 'permissions'),
      (snap) => {
        if (snap.exists()) {
          params.onPermissions({
            ...DEFAULT_ROLE_PERMISSIONS,
            ...(snap.data() as Partial<RolePermissionsConfig>),
          });
        }
      },
      () => undefined
    )
  );

  // 4. Current-month transactions query (single-field indexed: zero composite index required!)
  const canViewAll =
    params.user.role === 'admin' ||
    (params.user.role === 'supervisor' && params.permissions.supervisorCanViewAll);

  const txQuery = canViewAll
    ? query(collection(fb.db, 'transactions'), where('monthKey', '==', currentMonthKey))
    : query(collection(fb.db, 'transactions'), where('userId', '==', params.user.uid));

  unsubs.push(
    onSnapshot(
      txQuery,
      (snap) => {
        const mapped = snap.docs.map((d) => mapFirestoreTransaction(d.id, d.data()));
        const filtered = canViewAll
          ? mapped
          : mapped.filter((t) => t.monthKey === currentMonthKey);
        filtered.sort((a, b) => b.registrationNumber - a.registrationNumber);
        params.onTransactions(filtered);
      },
      (err) => params.onError(err)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

// ============================================================================
// Transactions CRUD
// ============================================================================

export async function createTransaction(
  user: AppUser,
  input: { count: number; date: string; notes: string }
): Promise<TransactionRecord> {
  const check = validateTransactionInput(input);
  if (!check.valid) throw new Error(check.error);

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ transaction: TransactionRecord }>('/api/store/transactions', {
      method: 'POST',
      body: JSON.stringify({
        count: check.count,
        date: check.date,
        notes: check.notes,
      }),
    });
    return res.transaction;
  }

  const fb = getFirebaseServices()!;
  const countersRef = doc(fb.db, 'system', 'counters');
  const txRef = doc(collection(fb.db, 'transactions'));

  const registrationNumber = await runTransaction(fb.db, async (tx) => {
    const counterSnap = await tx.get(countersRef);
    const currentNum = counterSnap.exists()
      ? Number(counterSnap.data()?.lastRegistrationNumber || 0)
      : 0;
    const nextNum = currentNum + 1;

    if (!counterSnap.exists()) {
      tx.set(countersRef, {
        lastRegistrationNumber: 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(countersRef, {
        lastRegistrationNumber: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    tx.set(txRef, {
      registrationNumber: nextNum,
      userId: user.uid,
      employeeName: user.dualName,
      count: check.count!,
      date: check.date!,
      monthKey: check.monthKey!,
      dayName: check.dayName!,
      notes: check.notes ?? '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return nextNum;
  });

  await recordAuditEntry(
    user,
    'إضافة معاملة',
    `قام الموظف ${user.dualName} بإضافة معاملة رقم قيد ${registrationNumber} بعدد ${check.count} معاملة`,
    true
  );

  const now = new Date().toISOString();
  return {
    id: txRef.id,
    registrationNumber,
    userId: user.uid,
    employeeName: user.dualName,
    count: check.count!,
    date: check.date!,
    monthKey: check.monthKey!,
    dayName: check.dayName!,
    notes: check.notes ?? '',
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateTransactionAsAdmin(
  admin: AppUser,
  tx: TransactionRecord,
  patch: { count: number; date: string; notes: string }
): Promise<void> {
  if (admin.role !== 'admin') {
    throw new Error('لا يُسمح بتعديل المعاملات إلا من قِبل مدير النظام.');
  }
  const check = validateTransactionInput(patch);
  if (!check.valid) throw new Error(check.error);

  if (!isFirebaseConfigured()) {
    await apiFetch(`/api/store/transactions/${encodeURIComponent(tx.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        count: check.count,
        date: check.date,
        notes: check.notes,
      }),
    });
    return;
  }

  const fb = getFirebaseServices()!;
  await updateDoc(doc(fb.db, 'transactions', tx.id), {
    count: check.count!,
    date: check.date!,
    monthKey: check.monthKey!,
    dayName: check.dayName!,
    notes: check.notes ?? '',
    updatedAt: serverTimestamp(),
  });

  await recordAuditEntry(
    admin,
    'تعديل معاملة',
    `قام المدير ${admin.dualName} بتعديل المعاملة رقم قيد ${tx.registrationNumber}`,
    true
  );
}

export async function deleteTransactionAsAdmin(
  admin: AppUser,
  tx: TransactionRecord
): Promise<void> {
  if (admin.role !== 'admin') {
    throw new Error('لا يُسمح بحذف المعاملات إلا من قِبل مدير النظام.');
  }

  if (!isFirebaseConfigured()) {
    await apiFetch(`/api/store/transactions/${encodeURIComponent(tx.id)}`, {
      method: 'DELETE',
    });
    return;
  }

  const fb = getFirebaseServices()!;
  await deleteDoc(doc(fb.db, 'transactions', tx.id));
  await recordAuditEntry(
    admin,
    'حذف معاملة',
    `قام المدير ${admin.dualName} بحذف المعاملة رقم قيد ${tx.registrationNumber}`,
    true
  );
}

// ============================================================================
// Archive & On-Demand Month Queries (Paginated limit(50))
// ============================================================================

export interface ArchiveQueryResult {
  transactions: TransactionRecord[];
  hasMore: boolean;
  lastCursor?: QueryDocumentSnapshot<DocumentData>;
  availableMonths?: string[];
}

export async function fetchArchivedTransactions(params: {
  user: AppUser;
  permissions: RolePermissionsConfig;
  monthKey?: string;
  offset?: number;
  cursor?: QueryDocumentSnapshot<DocumentData>;
}): Promise<ArchiveQueryResult> {
  if (!isFirebaseConfigured()) {
    const qs = new URLSearchParams({
      limit: '50',
      offset: String(params.offset ?? 0),
    });
    if (params.monthKey) qs.set('monthKey', params.monthKey);
    const res = await apiFetch<{
      transactions: TransactionRecord[];
      hasMore: boolean;
      availableMonths: string[];
    }>(`/api/store/transactions/archive?${qs.toString()}`);
    return res;
  }

  const fb = getFirebaseServices()!;
  const canViewAll =
    params.user.role === 'admin' ||
    (params.user.role === 'supervisor' && params.permissions.supervisorCanViewAll);
  const validMonth =
    params.monthKey && /^\d{4}-\d{2}$/.test(params.monthKey) ? params.monthKey : undefined;

  if (!canViewAll || validMonth) {
    // Single-field equality filter only (avoids Firestore composite index requirements)
    const q = !canViewAll
      ? query(collection(fb.db, 'transactions'), where('userId', '==', params.user.uid))
      : query(collection(fb.db, 'transactions'), where('monthKey', '==', validMonth!));
    const snap = await getDocs(q);
    let list = snap.docs.map((d) => mapFirestoreTransaction(d.id, d.data()));
    if (validMonth) {
      list = list.filter((t) => t.monthKey === validMonth);
    }
    list.sort((a, b) => b.registrationNumber - a.registrationNumber);
    const offset = params.offset ?? 0;
    const pageSlice = list.slice(offset, offset + 50);
    return {
      transactions: pageSlice,
      hasMore: offset + 50 < list.length,
    };
  }

  const constraints: QueryConstraint[] = [orderBy('registrationNumber', 'desc')];
  if (params.cursor) {
    constraints.push(startAfter(params.cursor));
  }
  constraints.push(limit(50));

  const snap = await getDocs(query(collection(fb.db, 'transactions'), ...constraints));
  const list = snap.docs.map((d) => mapFirestoreTransaction(d.id, d.data()));
  return {
    transactions: list,
    hasMore: snap.docs.length === 50,
    lastCursor: snap.docs[snap.docs.length - 1],
  };
}

// ============================================================================
// Admin Users, Permissions, Identity, Audit Log, Backup & Restore
// ============================================================================

export async function fetchAllUsers(actor: AppUser): Promise<AppUser[]> {
  if (actor.role !== 'admin' && actor.role !== 'supervisor') {
    throw new Error('صلاحيات غير كافية.');
  }
  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ users: AppUser[] }>('/api/store/users');
    return res.users;
  }
  const fb = getFirebaseServices()!;
  const snap = await getDocs(query(collection(fb.db, 'users'), limit(200)));
  return snap.docs.map((d) => mapFirestoreUser(d.id, d.data()));
}

export async function updateUserAsAdmin(
  admin: AppUser,
  targetUid: string,
  patch: { dualName?: string; role?: UserRole; isBanned?: boolean }
): Promise<void> {
  if (admin.role !== 'admin') throw new Error('متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    await apiFetch(`/api/store/users/${encodeURIComponent(targetUid)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return;
  }

  const fb = getFirebaseServices()!;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.dualName !== undefined) {
    const check = validateDualName(patch.dualName);
    if (!check.valid) throw new Error(check.error);
    updateData.dualName = check.sanitized;
  }
  if (patch.role !== undefined) {
    updateData.role = patch.role;
  }
  if (patch.isBanned !== undefined) {
    updateData.isBanned = patch.isBanned;
  }

  await updateDoc(doc(fb.db, 'users', targetUid), updateData);
  await recordAuditEntry(
    admin,
    'تعديل مستخدم',
    `قام المدير ${admin.dualName} بتحديث بيانات المستخدم (${targetUid})`,
    true
  );
}

export async function issuePasswordResetForUser(
  admin: AppUser,
  targetUser: AppUser
): Promise<string> {
  if (admin.role !== 'admin') throw new Error('متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ resetCode: string; email: string }>(
      `/api/store/users/${encodeURIComponent(targetUser.uid)}/reset-code`,
      { method: 'POST' }
    );
    return `تم إنشاء رمز استعادة كلمة المرور للموظف (${res.email}): ${res.resetCode}`;
  }

  const fb = getFirebaseServices()!;
  await sendPasswordResetEmail(fb.auth, targetUser.email);
  return `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${targetUser.email}.`;
}

export async function saveIdentitySettings(
  admin: AppUser,
  identity: IdentitySettings
): Promise<IdentitySettings> {
  if (admin.role !== 'admin') throw new Error('متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ identity: IdentitySettings }>('/api/store/identity', {
      method: 'PATCH',
      body: JSON.stringify(identity),
    });
    setCachedIdentity(res.identity);
    return res.identity;
  }

  const fb = getFirebaseServices()!;
  const sanitized: IdentitySettings = {
    ...identity,
    entityName: sanitizeText(identity.entityName, 140),
    systemTitle: sanitizeText(identity.systemTitle, 140),
    designerOrSupervisorName: sanitizeText(identity.designerOrSupervisorName, 140),
    officials: identity.officials.map((o) => ({
      id: sanitizeText(o.id, 40),
      name: sanitizeText(o.name, 100),
      title: sanitizeText(o.title, 100),
    })),
    reportTemplate: {
      ...identity.reportTemplate,
      comprehensiveTitle: sanitizeText(identity.reportTemplate.comprehensiveTitle, 140),
      comprehensiveSubtitle: sanitizeText(identity.reportTemplate.comprehensiveSubtitle, 200),
      performanceTitle: sanitizeText(identity.reportTemplate.performanceTitle, 140),
      performanceSubtitle: sanitizeText(identity.reportTemplate.performanceSubtitle, 200),
      footerNote: sanitizeText(identity.reportTemplate.footerNote, 200),
    },
    pageLayouts: sanitizePageLayouts(identity.pageLayouts),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(fb.db, 'system', 'identity'), sanitized);
  setCachedIdentity(sanitized);
  await recordAuditEntry(
    admin,
    'تحديث الهوية',
    `قام المدير ${admin.dualName} بتحديث إعدادات الهوية وهياكل الصفحات`,
    true
  );
  return sanitized;
}

export async function saveRolePermissions(
  admin: AppUser,
  permissions: RolePermissionsConfig
): Promise<RolePermissionsConfig> {
  if (admin.role !== 'admin') throw new Error('متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ permissions: RolePermissionsConfig }>('/api/store/permissions', {
      method: 'PATCH',
      body: JSON.stringify(permissions),
    });
    return res.permissions;
  }

  const fb = getFirebaseServices()!;
  const next: RolePermissionsConfig = {
    ...permissions,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(fb.db, 'system', 'permissions'), next);
  await recordAuditEntry(
    admin,
    'تعديل صلاحيات',
    `قام المدير ${admin.dualName} بتحديث الصلاحيات الديناميكية`,
    true
  );
  return next;
}

export async function fetchAuditLogs(admin: AppUser): Promise<AuditLogEntry[]> {
  if (admin.role !== 'admin') throw new Error('متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    const res = await apiFetch<{ auditLogs: AuditLogEntry[] }>('/api/store/audit-logs?limit=150');
    return res.auditLogs;
  }

  const fb = getFirebaseServices()!;
  const snap = await getDocs(
    query(collection(fb.db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(150))
  );
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      userId: String(data.userId || ''),
      employeeName: String(data.employeeName || ''),
      actionType: data.actionType as AuditActionType,
      description: String(data.description || ''),
      timestamp: tsToIso(data.timestamp),
      deviceBrowser: String(data.deviceBrowser || ''),
      ipv4: String(data.ipv4 || ''),
      ipv6: String(data.ipv6 || ''),
      location: String(data.location || ''),
    };
  });
}

export async function recordAuditEntry(
  user: AppUser,
  actionType: AuditActionType,
  description: string,
  alwaysLog = false,
  trackNavigationAudit = false,
  extras?: { actionTitle?: string; metadata?: Record<string, string> }
): Promise<void> {
  if (!alwaysLog && actionType === 'تنقل وبحث' && !trackNavigationAudit) {
    return;
  }
  try {
    const deviceId = getOrCreateDeviceId();
    if (!isFirebaseConfigured()) {
      await apiFetch('/api/store/audit-logs', {
        method: 'POST',
        body: JSON.stringify({
          actionType,
          description,
          actionTitle: extras?.actionTitle,
          metadata: extras?.metadata ? { ...extras.metadata, deviceId } : { deviceId },
        }),
      });
      return;
    }

    const fb = getFirebaseServices();
    if (!fb) return;
    const net = await getClientNetworkInfo();
    const deviceLabel = net.deviceBrowser.includes('معرف الجهاز:')
      ? net.deviceBrowser
      : `${net.deviceBrowser} | معرف الجهاز: ${deviceId}`;
    const logRef = doc(collection(fb.db, 'audit_logs'));
    await setDoc(logRef, {
      userId: user.uid,
      employeeName: user.dualName,
      actionType,
      description: sanitizeText(description, 500),
      timestamp: serverTimestamp(),
      deviceBrowser: sanitizeText(deviceLabel, 200),
      ipv4: net.ipv4,
      ipv6: net.ipv6,
      location: net.location,
    });
  } catch {
    // Non-blocking audit logging
  }
}

// ============================================================================
// Full Backup & Restore (Local JSON & Google Drive Integration)
// ============================================================================

export async function exportFullBackup(admin: AppUser): Promise<SystemBackupPayload> {
  if (admin.role !== 'admin') throw new Error('النسخ الاحتياطي متاح للمدير العام فقط.');

  if (!isFirebaseConfigured()) {
    return apiFetch<SystemBackupPayload>('/api/store/backup');
  }

  const fb = getFirebaseServices()!;
  const [configSnap, countersSnap, identitySnap, permSnap, usersSnap, txSnap, logsSnap] =
    await Promise.all([
      getDoc(doc(fb.db, 'system', 'config')),
      getDoc(doc(fb.db, 'system', 'counters')),
      getDoc(doc(fb.db, 'system', 'identity')),
      getDoc(doc(fb.db, 'system', 'permissions')),
      getDocs(collection(fb.db, 'users')),
      getDocs(collection(fb.db, 'transactions')),
      getDocs(query(collection(fb.db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(500))),
    ]);

  const payload: SystemBackupPayload = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    exportedBy: admin.dualName,
    config: configSnap.exists()
      ? (configSnap.data() as SystemConfigState)
      : { hasAdmin: true, updatedAt: new Date().toISOString() },
    counters: countersSnap.exists()
      ? {
          lastRegistrationNumber: Number(countersSnap.data()?.lastRegistrationNumber || 0),
          updatedAt: tsToIso(countersSnap.data()?.updatedAt),
        }
      : { lastRegistrationNumber: 0, updatedAt: new Date().toISOString() },
    identity: identitySnap.exists()
      ? { ...DEFAULT_IDENTITY_SETTINGS, ...(identitySnap.data() as Partial<IdentitySettings>) }
      : DEFAULT_IDENTITY_SETTINGS,
    permissions: permSnap.exists()
      ? { ...DEFAULT_ROLE_PERMISSIONS, ...(permSnap.data() as Partial<RolePermissionsConfig>) }
      : DEFAULT_ROLE_PERMISSIONS,
    users: usersSnap.docs.map((d) => mapFirestoreUser(d.id, d.data())),
    transactions: txSnap.docs.map((d) => mapFirestoreTransaction(d.id, d.data())),
    auditLogs: logsSnap.docs.map((d) => ({
      id: d.id,
      userId: String(d.data().userId || ''),
      employeeName: String(d.data().employeeName || ''),
      actionType: d.data().actionType as AuditActionType,
      description: String(d.data().description || ''),
      timestamp: tsToIso(d.data().timestamp),
      deviceBrowser: String(d.data().deviceBrowser || ''),
      ipv4: String(d.data().ipv4 || ''),
      ipv6: String(d.data().ipv6 || ''),
      location: String(d.data().location || ''),
    })),
  };

  await recordAuditEntry(
    admin,
    'نسخ احتياطي',
    `قام المدير ${admin.dualName} بتصدير نسخة احتياطية كاملة (${payload.transactions.length} معاملة)`,
    true
  );

  return payload;
}

export async function restoreFullBackup(
  admin: AppUser,
  payload: SystemBackupPayload
): Promise<{ count: number }> {
  if (admin.role !== 'admin') throw new Error('استعادة النسخة متاحة للمدير العام فقط.');
  if (!payload || !Array.isArray(payload.transactions) || !payload.counters) {
    throw new Error('ملف النسخة الاحتياطية غير صالح.');
  }

  if (!isFirebaseConfigured()) {
    return apiFetch<{ ok: boolean; count: number }>('/api/store/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  const fb = getFirebaseServices()!;
  await setDoc(doc(fb.db, 'system', 'counters'), {
    lastRegistrationNumber: Number(payload.counters.lastRegistrationNumber || 0),
    updatedAt: serverTimestamp(),
  });
  if (payload.identity) {
    const cleanIdentity: IdentitySettings = {
      ...DEFAULT_IDENTITY_SETTINGS,
      ...payload.identity,
      pageLayouts: sanitizePageLayouts(payload.identity.pageLayouts),
    };
    await setDoc(doc(fb.db, 'system', 'identity'), cleanIdentity);
    setCachedIdentity(cleanIdentity);
  }
  if (payload.permissions) {
    await setDoc(doc(fb.db, 'system', 'permissions'), payload.permissions);
  }

  // Batch restore transactions in chunks of 400
  const txs = payload.transactions;
  for (let i = 0; i < txs.length; i += 400) {
    const batch = writeBatch(fb.db);
    const chunk = txs.slice(i, i + 400);
    for (const t of chunk) {
      const ref = doc(fb.db, 'transactions', t.id);
      batch.set(ref, {
        registrationNumber: Number(t.registrationNumber),
        userId: String(t.userId),
        employeeName: sanitizeText(t.employeeName, 100),
        count: Number(t.count),
        date: String(t.date),
        monthKey: String(t.monthKey),
        dayName: sanitizeText(t.dayName, 30),
        notes: sanitizeText(t.notes || '', 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  await recordAuditEntry(
    admin,
    'استعادة بيانات',
    `قام المدير ${admin.dualName} باستعادة ${txs.length} معاملة من نسخة احتياطية`,
    true
  );

  return { count: txs.length };
}
