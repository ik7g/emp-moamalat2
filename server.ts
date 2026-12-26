import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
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
} from './src/types/models.ts';
import {
  getCurrentMonthKey,
  sanitizeText,
  validateDualName,
  validateEmail,
  validatePassword,
  validateTransactionInput,
} from './src/utils/security.ts';
import { sanitizePageLayouts } from './src/utils/pageLayout.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

interface StoredUser extends AppUser {
  passwordHash?: string;
  passwordSalt?: string;
  resetCode?: string;
  resetCodeExpiresAt?: number;
  tokenVersion?: number;
}

interface DatabaseSchema {
  config: SystemConfigState;
  counters: SystemCountersState;
  identity: IdentitySettings;
  permissions: RolePermissionsConfig;
  users: StoredUser[];
  transactions: TransactionRecord[];
  auditLogs: AuditLogEntry[];
}

function createInitialDb(): DatabaseSchema {
  const now = new Date().toISOString();
  return {
    config: { hasAdmin: false, updatedAt: now },
    counters: { lastRegistrationNumber: 100, updatedAt: now },
    identity: { ...DEFAULT_IDENTITY_SETTINGS, updatedAt: now },
    permissions: { ...DEFAULT_ROLE_PERMISSIONS, updatedAt: now },
    users: [],
    transactions: [],
    auditLogs: [],
  };
}

function ensureDataFile(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const base = createInitialDb();
    return {
      config: parsed.config ?? base.config,
      counters: parsed.counters ?? base.counters,
      identity: { ...base.identity, ...(parsed.identity ?? {}) },
      permissions: { ...base.permissions, ...(parsed.permissions ?? {}) },
      users: Array.isArray(parsed.users) ? parsed.users : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

let db: DatabaseSchema = ensureDataFile();

function saveDb(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// Ephemeral in-memory fallback secret if SESSION_SECRET is unset
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'emp_tx_session';

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(uid: string, tokenVersion = 1): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = Buffer.from(JSON.stringify({ uid, exp, v: tokenVersion }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): { uid: string; v: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      exp: number;
      v?: number;
    };
    if (!decoded.uid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return { uid: decoded.uid, v: typeof decoded.v === 'number' ? decoded.v : 1 };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function toPublicUser(u: StoredUser): AppUser {
  return {
    uid: u.uid,
    email: u.email,
    dualName: u.dualName,
    role: u.role,
    isBanned: u.isBanned,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function extractClientNetworkInfo(req: express.Request): ClientNetworkInfo {
  const forwarded = req.headers['x-forwarded-for'];
  const rawList: string[] = [];
  if (typeof forwarded === 'string') {
    for (const item of forwarded.split(',')) {
      const t = item.trim();
      if (t) rawList.push(t);
    }
  } else if (Array.isArray(forwarded)) {
    for (const item of forwarded) {
      rawList.push(item.trim());
    }
  }
  if (req.socket?.remoteAddress) {
    rawList.push(req.socket.remoteAddress);
  }

  let ipv4 = 'غير متوفر';
  let ipv6 = 'غير متوفر';

  for (const ip of rawList) {
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (ipv4 === 'غير متوفر') ipv4 = mapped;
    } else if (ip.includes('.') && !ip.includes(':')) {
      if (ipv4 === 'غير متوفر') ipv4 = ip;
    } else if (ip.includes(':')) {
      if (ip === '::1') {
        if (ipv6 === 'غير متوفر') ipv6 = '::1';
        if (ipv4 === 'غير متوفر') ipv4 = '127.0.0.1';
      } else if (ipv6 === 'غير متوفر') {
        ipv6 = ip;
      }
    }
  }

  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  let browser = 'متصفح غير معروف';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'جهاز غير محدد';
  if (/iPhone/i.test(ua)) os = 'iPhone iOS';
  else if (/iPad/i.test(ua)) os = 'iPadOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT 10\.0/i.test(ua) || /Windows/i.test(ua)) os = 'Windows 10/11';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const deviceId = sanitizeText(req.headers['x-device-id'] || '', 60);
  const baseBrowser = `${browser} (${os})`;
  const deviceBrowser = sanitizeText(
    deviceId ? `${baseBrowser} | معرف الجهاز: ${deviceId}` : baseBrowser,
    180
  );

  const city = sanitizeText(
    req.headers['x-appengine-city'] || req.headers['x-vercel-ip-city'] || '',
    50
  );
  const country = sanitizeText(
    req.headers['x-appengine-country'] || req.headers['cf-ipcountry'] || '',
    50
  );
  const geoHint = sanitizeText(req.headers['x-client-timezone'] || '', 60);

  let location = 'غير محدد';
  if (city && country) {
    location = `${city}، ${country}`;
  } else if (country) {
    location = country;
  } else if (geoHint) {
    location = `المنطقة الزمنية: ${geoHint}`;
  }

  return { deviceBrowser, deviceId: deviceId || undefined, ipv4, ipv6, location };
}

function appendAuditLog(
  req: express.Request,
  userId: string,
  employeeName: string,
  actionType: AuditActionType,
  description: string,
  extras?: {
    actionTitle?: string;
    metadata?: Record<string, string>;
  }
): void {
  if (actionType === 'تنقل وبحث' && !db.identity.trackNavigationAudit) {
    return;
  }
  const net = extractClientNetworkInfo(req);
  const owner = db.users.find((u) => u.uid === userId);
  const entry: AuditLogEntry = {
    id: crypto.randomUUID(),
    userId,
    employeeName: sanitizeText(employeeName, 100),
    userRole: owner?.role,
    actionType,
    actionTitle: extras?.actionTitle ? sanitizeText(extras.actionTitle, 140) : undefined,
    description: sanitizeText(description, 500),
    timestamp: new Date().toISOString(),
    deviceBrowser: net.deviceBrowser,
    deviceId: net.deviceId,
    ipv4: net.ipv4,
    ipv6: net.ipv6,
    location: net.location,
    metadata: extras?.metadata,
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 2000) {
    db.auditLogs = db.auditLogs.slice(0, 2000);
  }
}

// Login rate limiter (in-memory per IP + email key)
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const entry = loginAttempts.get(key);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    loginAttempts.delete(key);
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function recordLoginFailure(key: string): { locked: boolean; attemptsLeft: number; retryAfterSeconds: number } {
  const existing = loginAttempts.get(key) ?? { count: 0, lockedUntil: 0 };
  const nextCount = existing.count + 1;
  if (nextCount >= 5) {
    const lockedUntil = Date.now() + 60_000;
    loginAttempts.set(key, { count: nextCount, lockedUntil });
    return { locked: true, attemptsLeft: 0, retryAfterSeconds: 60 };
  }
  loginAttempts.set(key, { count: nextCount, lockedUntil: 0 });
  return { locked: false, attemptsLeft: 5 - nextCount, retryAfterSeconds: 0 };
}

// SSE clients for real-time updates
const sseClients = new Set<express.Response>();

function broadcastSyncEvent(topic: string): void {
  const payload = `data: ${JSON.stringify({ topic, at: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  } else {
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

function getAuthenticatedUser(req: express.Request): {
  user: StoredUser | null;
  banned: boolean;
  revoked: boolean;
} {
  const authHeader = req.headers.authorization;
  let token: string | undefined;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE_NAME];
  }
  const verified = verifySessionToken(token);
  if (!verified) return { user: null, banned: false, revoked: false };
  const found = db.users.find((u) => u.uid === verified.uid);
  if (!found) return { user: null, banned: false, revoked: false };
  if ((found.tokenVersion ?? 1) !== verified.v) {
    return { user: found, banned: false, revoked: true };
  }
  if (found.isBanned) return { user: found, banned: true, revoked: false };
  return { user: found, banned: false, revoked: false };
}

function requireAuth(
  req: express.Request,
  res: express.Response
): StoredUser | null {
  const { user, banned, revoked } = getAuthenticatedUser(req);
  if (revoked) {
    clearSessionCookie(req, res);
    res.status(401).json({
      error: 'تم إنهاء هذه الجلسة عبر ميزة تسجيل الخروج من الأجهزة الأخرى.',
      code: 'SESSION_REVOKED',
    });
    return null;
  }
  if (banned) {
    clearSessionCookie(req, res);
    res.status(403).json({
      error: 'تم حظر حسابك من قِبل الإدارة. تم إنهاء الجلسة تلقائياً.',
      code: 'ACCOUNT_BANNED',
    });
    return null;
  }
  if (!user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.', code: 'UNAUTHORIZED' });
    return null;
  }
  return user;
}

function requireCsrfHeader(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
    const xrw = req.headers['x-requested-with'];
    if (xrw !== 'XMLHttpRequest') {
      res.status(403).json({ error: 'طلب غير مصرح به.' });
      return;
    }
  }
  next();
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Public network/device info endpoint (used by both Firebase mode & local mode for Audit Log)
  app.get('/api/client-info', (req, res) => {
    res.json(extractClientNetworkInfo(req));
  });

  // Public bootstrap info
  app.get('/api/store/bootstrap', (req, res) => {
    const { user, banned, revoked } = getAuthenticatedUser(req);
    if (revoked) {
      clearSessionCookie(req, res);
      res.status(401).json({
        error: 'تم إنهاء هذه الجلسة من جهاز آخر.',
        code: 'SESSION_REVOKED',
        hasAdmin: db.config.hasAdmin,
        identity: db.identity,
      });
      return;
    }
    if (banned) {
      clearSessionCookie(req, res);
      res.status(403).json({
        error: 'تم حظر حسابك من قِبل الإدارة.',
        code: 'ACCOUNT_BANNED',
        hasAdmin: db.config.hasAdmin,
        identity: db.identity,
      });
      return;
    }
    res.json({
      hasAdmin: db.config.hasAdmin,
      identity: db.identity,
      permissions: db.permissions,
      counters: db.counters,
      user: user ? toPublicUser(user) : null,
    });
  });

  // Real-time Server-Sent Events stream
  app.get('/api/store/events', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ topic: 'connected', at: Date.now() })}\n\n`);
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.use('/api/store', requireCsrfHeader);

  // Auth: Register
  app.post('/api/store/auth/register', (req, res) => {
    const emailCheck = validateEmail(req.body?.email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const nameCheck = validateDualName(req.body?.dualName);
    if (!nameCheck.valid) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }
    const passCheck = validatePassword(req.body?.password);
    if (!passCheck.valid) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    const exists = db.users.some((u) => u.email === emailCheck.sanitized);
    if (exists) {
      res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً في النظام.' });
      return;
    }

    const now = new Date().toISOString();
    const uid = crypto.randomUUID();
    const { hash, salt } = hashPassword(req.body.password);

    // Anti-Privilege Escalation Lock: only the very first user becomes Admin
    let assignedRole: UserRole = 'employee';
    if (!db.config.hasAdmin) {
      assignedRole = 'admin';
      db.config = {
        hasAdmin: true,
        firstAdminUid: uid,
        updatedAt: now,
      };
    }

    const newUser: StoredUser = {
      uid,
      email: emailCheck.sanitized,
      dualName: nameCheck.sanitized,
      role: assignedRole,
      isBanned: false,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      passwordHash: hash,
      passwordSalt: salt,
      tokenVersion: 1,
    };

    db.users.push(newUser);
    appendAuditLog(
      req,
      uid,
      newUser.dualName,
      'إنشاء حساب',
      assignedRole === 'admin'
        ? `تم تسجيل أول حساب مدير عام للنظام: ${newUser.dualName} وإغلاق التعيين التلقائي للمديرين`
        : `تم إنشاء حساب موظف جديد: ${newUser.dualName}`
    );
    saveDb();
    broadcastSyncEvent('users');

    const token = signSessionToken(uid, newUser.tokenVersion);
    setSessionCookie(req, res, token);
    res.status(201).json({
      user: toPublicUser(newUser),
      token,
      hasAdmin: db.config.hasAdmin,
    });
  });

  // Auth: Login
  app.post('/api/store/auth/login', (req, res) => {
    const emailCheck = validateEmail(req.body?.email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const net = extractClientNetworkInfo(req);
    const rateKey = `${net.ipv4}:${emailCheck.sanitized}`;
    const rate = checkLoginRateLimit(rateKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `تم تجاوز عدد محاولات الدخول المسموحة. يرجى الانتظار ${rate.retryAfterSeconds} ثانية.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    const user = db.users.find((u) => u.email === emailCheck.sanitized);
    if (!user || !user.passwordHash || !user.passwordSalt || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      const fail = recordLoginFailure(rateKey);
      if (fail.locked) {
        res.status(429).json({
          error: 'تم قفل تسجيل الدخول مؤقتاً لمدة 60 ثانية بعد 5 محاولات فاشلة.',
          retryAfterSeconds: fail.retryAfterSeconds,
        });
        return;
      }
      res.status(401).json({
        error: `بيانات الدخول غير صحيحة. المحاولات المتبقية: ${fail.attemptsLeft}`,
        attemptsLeft: fail.attemptsLeft,
      });
      return;
    }

    if (user.isBanned) {
      res.status(403).json({
        error: 'تم حظر هذا الحساب من قِبل مدير النظام.',
        code: 'ACCOUNT_BANNED',
      });
      return;
    }

    loginAttempts.delete(rateKey);
    const now = new Date().toISOString();
    user.lastLoginAt = now;
    user.updatedAt = now;
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تسجيل دخول',
      `قام ${user.dualName} بتسجيل الدخول إلى النظام`
    );
    saveDb();

    const token = signSessionToken(user.uid, user.tokenVersion ?? 1);
    setSessionCookie(req, res, token);
    res.json({
      user: toPublicUser(user),
      token,
      hasAdmin: db.config.hasAdmin,
    });
  });

  // Auth: Password Reset Request & Confirm
  app.post('/api/store/auth/reset-request', (req, res) => {
    const emailCheck = validateEmail(req.body?.email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const user = db.users.find((u) => u.email === emailCheck.sanitized);
    if (user) {
      const code = String(crypto.randomInt(100000, 999999));
      user.resetCode = code;
      user.resetCodeExpiresAt = Date.now() + 15 * 60 * 1000;
      saveDb();
    }
    res.json({
      message: 'إذا كان البريد الإلكتروني مسجلاً، فقد تم تجهيز طلب استعادة كلمة المرور. يرجى التواصل مع مدير النظام أو استخدام رمز الاستعادة المرسل.',
    });
  });

  app.post('/api/store/auth/reset-confirm', (req, res) => {
    const emailCheck = validateEmail(req.body?.email);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    const code = sanitizeText(req.body?.code, 32);
    const passCheck = validatePassword(req.body?.newPassword);
    if (!passCheck.valid) {
      res.status(400).json({ error: passCheck.error });
      return;
    }
    const user = db.users.find((u) => u.email === emailCheck.sanitized);
    if (!user || !user.resetCode || user.resetCode !== code || (user.resetCodeExpiresAt ?? 0) < Date.now()) {
      res.status(400).json({ error: 'رمز الاستعادة غير صحيح أو منتهي الصلاحية.' });
      return;
    }
    const { hash, salt } = hashPassword(req.body.newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    delete user.resetCode;
    delete user.resetCodeExpiresAt;
    user.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ message: 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' });
  });

  app.post('/api/store/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/store/auth/logout-other-devices', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    user.tokenVersion = (user.tokenVersion ?? 1) + 1;
    user.updatedAt = new Date().toISOString();
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تسجيل دخول',
      `قام ${user.dualName} بتسجيل الخروج من جميع الأجهزة الأخرى`
    );
    saveDb();
    broadcastSyncEvent('session_revoked');

    const freshToken = signSessionToken(user.uid, user.tokenVersion);
    setSessionCookie(req, res, freshToken);
    res.json({
      ok: true,
      token: freshToken,
      message: 'تم تسجيل الخروج من جميع الأجهزة الأخرى مع إبقاء جلستك الحالية نشطة.',
    });
  });

  // Transactions: Current Month (Live Query Equivalent)
  app.get('/api/store/transactions/current', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const currentMonthKey = getCurrentMonthKey();
    const canViewAll =
      user.role === 'admin' ||
      (user.role === 'supervisor' && db.permissions.supervisorCanViewAll);

    const list = db.transactions
      .filter((tx) => tx.monthKey === currentMonthKey && (canViewAll || tx.userId === user.uid))
      .sort((a, b) => b.registrationNumber - a.registrationNumber);

    res.json({
      transactions: list,
      counters: db.counters,
      monthKey: currentMonthKey,
    });
  });

  // Transactions: Archive (Paginated limit=50)
  app.get('/api/store/transactions/archive', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey.trim() : '';
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    const canViewAll =
      user.role === 'admin' ||
      (user.role === 'supervisor' && db.permissions.supervisorCanViewAll);

    const filtered = db.transactions
      .filter((tx) => {
        if (!canViewAll && tx.userId !== user.uid) return false;
        if (monthKey && /^\d{4}-\d{2}$/.test(monthKey) && tx.monthKey !== monthKey) return false;
        return true;
      })
      .sort((a, b) => b.registrationNumber - a.registrationNumber);

    const page = filtered.slice(offset, offset + limit);
    const availableMonths = Array.from(
      new Set(
        db.transactions
          .filter((tx) => canViewAll || tx.userId === user.uid)
          .map((tx) => tx.monthKey)
      )
    ).sort((a, b) => b.localeCompare(a));

    res.json({
      transactions: page,
      total: filtered.length,
      hasMore: offset + limit < filtered.length,
      availableMonths,
    });
  });

  // Transactions: Create (Atomic Counter Increment)
  app.post('/api/store/transactions', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const validation = validateTransactionInput({
      count: req.body?.count,
      date: req.body?.date,
      notes: req.body?.notes,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const now = new Date().toISOString();
    const nextReg = db.counters.lastRegistrationNumber + 1;
    db.counters = {
      lastRegistrationNumber: nextReg,
      updatedAt: now,
    };

    // Strict integrity: ignore any client-supplied userId, employeeName, or registrationNumber
    const tx: TransactionRecord = {
      id: crypto.randomUUID(),
      registrationNumber: nextReg,
      userId: user.uid,
      employeeName: user.dualName,
      count: validation.count!,
      date: validation.date!,
      monthKey: validation.monthKey!,
      dayName: validation.dayName!,
      notes: validation.notes ?? '',
      createdAt: now,
      updatedAt: now,
    };

    db.transactions.unshift(tx);
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'إضافة معاملة',
      `قام الموظف ${user.dualName} بإضافة معاملة رقم قيد ${tx.registrationNumber} بعدد ${tx.count} معاملة`
    );
    saveDb();
    broadcastSyncEvent('transactions');

    res.status(201).json({ transaction: tx, counters: db.counters });
  });

  // Transactions: Update (Admin ONLY)
  app.patch('/api/store/transactions/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'لا يُسمح للموظف أو المشرف بتعديل المعاملات بعد إرسالها.' });
      return;
    }

    const tx = db.transactions.find((t) => t.id === req.params.id);
    if (!tx) {
      res.status(404).json({ error: 'المعاملة غير موجودة.' });
      return;
    }

    const validation = validateTransactionInput({
      count: req.body?.count ?? tx.count,
      date: req.body?.date ?? tx.date,
      notes: req.body?.notes ?? tx.notes,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    tx.count = validation.count!;
    tx.date = validation.date!;
    tx.monthKey = validation.monthKey!;
    tx.dayName = validation.dayName!;
    tx.notes = validation.notes ?? '';
    tx.updatedAt = new Date().toISOString();

    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تعديل معاملة',
      `قام المدير ${user.dualName} بتعديل المعاملة رقم قيد ${tx.registrationNumber}`
    );
    saveDb();
    broadcastSyncEvent('transactions');
    res.json({ transaction: tx });
  });

  // Transactions: Delete (Admin ONLY)
  app.delete('/api/store/transactions/:id', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'لا يُسمح للموظف أو المشرف بحذف المعاملات.' });
      return;
    }

    const idx = db.transactions.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'المعاملة غير موجودة.' });
      return;
    }
    const [removed] = db.transactions.splice(idx, 1);
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'حذف معاملة',
      `قام المدير ${user.dualName} بحذف المعاملة رقم قيد ${removed.registrationNumber}`
    );
    saveDb();
    broadcastSyncEvent('transactions');
    res.json({ ok: true });
  });

  // Users Management (Admin & Supervisor read; Admin write)
  app.get('/api/store/users', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin' && user.role !== 'supervisor') {
      res.status(403).json({ error: 'صلاحيات غير كافية.' });
      return;
    }
    res.json({ users: db.users.map(toPublicUser) });
  });

  app.patch('/api/store/users/:uid', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'إدارة المستخدمين متاحة للمدير العام فقط.' });
      return;
    }

    const target = db.users.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ error: 'المستخدم غير موجود.' });
      return;
    }

    const changes: string[] = [];
    if (typeof req.body?.dualName === 'string') {
      const nameCheck = validateDualName(req.body.dualName);
      if (!nameCheck.valid) {
        res.status(400).json({ error: nameCheck.error });
        return;
      }
      if (target.dualName !== nameCheck.sanitized) {
        changes.push(`تعديل الاسم إلى "${nameCheck.sanitized}"`);
        target.dualName = nameCheck.sanitized;
        for (const tx of db.transactions) {
          if (tx.userId === target.uid) tx.employeeName = nameCheck.sanitized;
        }
      }
    }

    if (typeof req.body?.role === 'string') {
      const nextRole = req.body.role as UserRole;
      if (!['admin', 'supervisor', 'employee'].includes(nextRole)) {
        res.status(400).json({ error: 'الدور الوظيفي غير صالح.' });
        return;
      }
      if (target.uid === user.uid && nextRole !== 'admin') {
        res.status(400).json({ error: 'لا يمكنك تخفيض صلاحية حسابك الإداري الحالي.' });
        return;
      }
      if (target.role !== nextRole) {
        changes.push(`تغيير الصلاحية من ${target.role} إلى ${nextRole}`);
        target.role = nextRole;
      }
    }

    if (typeof req.body?.isBanned === 'boolean') {
      if (target.uid === user.uid && req.body.isBanned) {
        res.status(400).json({ error: 'لا يمكنك حظر حسابك الخاص.' });
        return;
      }
      if (target.isBanned !== req.body.isBanned) {
        changes.push(req.body.isBanned ? 'حظر الحساب' : 'فك حظر الحساب');
        target.isBanned = req.body.isBanned;
      }
    }

    target.updatedAt = new Date().toISOString();
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تعديل مستخدم',
      `قام المدير ${user.dualName} بتحديث حساب ${target.dualName}: ${changes.join('، ') || 'تحديث البيانات'}`
    );
    saveDb();
    broadcastSyncEvent('users');
    res.json({ user: toPublicUser(target) });
  });

  app.post('/api/store/users/:uid/reset-code', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'إجراء متاح للمدير فقط.' });
      return;
    }
    const target = db.users.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ error: 'المستخدم غير موجود.' });
      return;
    }
    const code = String(crypto.randomInt(100000, 999999));
    target.resetCode = code;
    target.resetCodeExpiresAt = Date.now() + 60 * 60 * 1000;
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تعديل مستخدم',
      `أصدر المدير ${user.dualName} رمز إعادة تعيين كلمة مرور للموظف ${target.dualName}`
    );
    saveDb();
    res.json({ resetCode: code, email: target.email });
  });

  // Identity Settings (Admin ONLY)
  app.patch('/api/store/identity', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'تعديل الهوية متاح للمدير العام فقط.' });
      return;
    }
    const body = req.body as Partial<IdentitySettings>;
    const logo = typeof body.logoDataUrl === 'string' ? body.logoDataUrl : db.identity.logoDataUrl;
    if (logo && !logo.startsWith('data:image/')) {
      res.status(400).json({ error: 'صيغة الشعار غير صالحة.' });
      return;
    }
    if (logo.length > 450_000) {
      res.status(400).json({ error: 'حجم الشعار كبير جداً بعد الضغط.' });
      return;
    }

    const officials = Array.isArray(body.officials)
      ? body.officials.slice(0, 10).map((o, idx) => ({
          id: sanitizeText(o.id || `off-${idx + 1}`, 40),
          name: sanitizeText(o.name, 100),
          title: sanitizeText(o.title, 100),
        }))
      : db.identity.officials;

    db.identity = {
      entityName: sanitizeText(body.entityName ?? db.identity.entityName, 140) || DEFAULT_IDENTITY_SETTINGS.entityName,
      systemTitle: sanitizeText(body.systemTitle ?? db.identity.systemTitle, 140) || DEFAULT_IDENTITY_SETTINGS.systemTitle,
      designerOrSupervisorName: sanitizeText(
        body.designerOrSupervisorName ?? db.identity.designerOrSupervisorName,
        140
      ),
      logoDataUrl: logo,
      officials,
      trackNavigationAudit:
        typeof body.trackNavigationAudit === 'boolean'
          ? body.trackNavigationAudit
          : db.identity.trackNavigationAudit,
      reportTemplate: {
        comprehensiveTitle: sanitizeText(
          body.reportTemplate?.comprehensiveTitle ?? db.identity.reportTemplate.comprehensiveTitle,
          140
        ),
        comprehensiveSubtitle: sanitizeText(
          body.reportTemplate?.comprehensiveSubtitle ?? db.identity.reportTemplate.comprehensiveSubtitle,
          200
        ),
        performanceTitle: sanitizeText(
          body.reportTemplate?.performanceTitle ?? db.identity.reportTemplate.performanceTitle,
          140
        ),
        performanceSubtitle: sanitizeText(
          body.reportTemplate?.performanceSubtitle ?? db.identity.reportTemplate.performanceSubtitle,
          200
        ),
        footerNote: sanitizeText(
          body.reportTemplate?.footerNote ?? db.identity.reportTemplate.footerNote,
          200
        ),
        showNotesInComprehensive:
          typeof body.reportTemplate?.showNotesInComprehensive === 'boolean'
            ? body.reportTemplate.showNotesInComprehensive
            : db.identity.reportTemplate.showNotesInComprehensive,
        showSignatureBlock:
          typeof body.reportTemplate?.showSignatureBlock === 'boolean'
            ? body.reportTemplate.showSignatureBlock
            : db.identity.reportTemplate.showSignatureBlock,
      },
      pageLayouts:
        body.pageLayouts !== undefined
          ? sanitizePageLayouts(body.pageLayouts)
          : sanitizePageLayouts(db.identity.pageLayouts),
      updatedAt: new Date().toISOString(),
    };

    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تحديث الهوية',
      `قام المدير ${user.dualName} بتحديث إعدادات الهوية والشعار وأسماء الإدارة`
    );
    saveDb();
    broadcastSyncEvent('identity');
    res.json({ identity: db.identity });
  });

  // Permissions (Admin ONLY)
  app.patch('/api/store/permissions', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'إدارة الصلاحيات متاحة للمدير العام فقط.' });
      return;
    }

    const body = req.body as Partial<RolePermissionsConfig>;
    const allowedSupervisorSet = new Set([
      'new-transaction',
      'my-report',
      'my-stats',
      'all-report',
      'performance-report',
      'general-stats',
    ]);
    const allowedEmployeeSet = new Set(['new-transaction', 'my-report', 'my-stats']);

    const supervisorPages = Array.isArray(body.supervisorPages)
      ? body.supervisorPages.filter((p) => allowedSupervisorSet.has(p))
      : db.permissions.supervisorPages;
    const employeePages = Array.isArray(body.employeePages)
      ? body.employeePages.filter((p) => allowedEmployeeSet.has(p))
      : db.permissions.employeePages;

    db.permissions = {
      supervisorPages,
      supervisorCanViewAll:
        typeof body.supervisorCanViewAll === 'boolean'
          ? body.supervisorCanViewAll
          : db.permissions.supervisorCanViewAll,
      employeePages,
      updatedAt: new Date().toISOString(),
    };

    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'تعديل صلاحيات',
      `قام المدير ${user.dualName} بتحديث مصفوفة الصلاحيات الديناميكية`
    );
    saveDb();
    broadcastSyncEvent('permissions');
    res.json({ permissions: db.permissions });
  });

  // Audit Logs
  app.get('/api/store/audit-logs', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'سجل الحركات متاح للمدير العام فقط.' });
      return;
    }
    const limit = Math.min(200, Math.max(10, Number.parseInt(String(req.query.limit || '100'), 10) || 100));
    res.json({ auditLogs: db.auditLogs.slice(0, limit) });
  });

  app.post('/api/store/audit-logs', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const actionType = sanitizeText(req.body?.actionType, 40) as AuditActionType;
    const description = sanitizeText(req.body?.description, 400);
    const actionTitle = sanitizeText(req.body?.actionTitle || '', 140);
    const rawMeta = req.body?.metadata;
    const metadata: Record<string, string> | undefined =
      rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
        ? Object.fromEntries(
            Object.entries(rawMeta)
              .slice(0, 8)
              .map(([k, v]) => [sanitizeText(k, 32), sanitizeText(String(v ?? ''), 120)])
              .filter(([k, v]) => Boolean(k && v))
          )
        : undefined;
    if (!actionType || !description) {
      res.status(400).json({ error: 'بيانات سجل الحركة غير مكتملة.' });
      return;
    }
    appendAuditLog(req, user.uid, user.dualName, actionType, description, {
      actionTitle: actionTitle || undefined,
      metadata,
    });
    saveDb();
    res.json({ ok: true });
  });

  // Local Backup & Restore
  app.get('/api/store/backup', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'النسخ الاحتياطي متاح للمدير العام فقط.' });
      return;
    }
    const payload: SystemBackupPayload = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: user.dualName,
      config: db.config,
      counters: db.counters,
      identity: db.identity,
      permissions: db.permissions,
      users: db.users.map(toPublicUser),
      transactions: db.transactions,
      auditLogs: db.auditLogs,
    };
    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'نسخ احتياطي',
      `قام المدير ${user.dualName} بتصدير نسخة احتياطية كاملة (${db.transactions.length} معاملة)`
    );
    saveDb();
    res.json(payload);
  });

  app.post('/api/store/restore', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'استعادة النسخة الاحتياطية متاحة للمدير العام فقط.' });
      return;
    }

    const payload = req.body as Partial<SystemBackupPayload>;
    if (!payload || !Array.isArray(payload.transactions) || !payload.counters || !payload.identity) {
      res.status(400).json({ error: 'ملف النسخة الاحتياطية غير صالح أو تالف.' });
      return;
    }

    // Preserve existing password hashes for matching users while restoring transactions/identity/permissions/counters
    const existingCreds = new Map(
      db.users.map((u) => [u.uid, { hash: u.passwordHash, salt: u.passwordSalt }])
    );

    if (Array.isArray(payload.users)) {
      db.users = payload.users.map((u) => {
        const creds = existingCreds.get(u.uid);
        return {
          ...u,
          dualName: sanitizeText(u.dualName, 100),
          email: sanitizeText(u.email, 160),
          passwordHash: creds?.hash,
          passwordSalt: creds?.salt,
        };
      });
    }

    db.transactions = payload.transactions
      .filter((t) => typeof t.registrationNumber === 'number' && typeof t.count === 'number')
      .map((t) => ({
        ...t,
        employeeName: sanitizeText(t.employeeName, 100),
        notes: sanitizeText(t.notes || '', 1000),
      }));

    db.counters = {
      lastRegistrationNumber: Math.max(
        Number(payload.counters.lastRegistrationNumber) || 0,
        db.transactions.reduce((m, t) => Math.max(m, t.registrationNumber), 0)
      ),
      updatedAt: new Date().toISOString(),
    };
    db.identity = {
      ...DEFAULT_IDENTITY_SETTINGS,
      ...payload.identity,
      pageLayouts: sanitizePageLayouts(payload.identity.pageLayouts),
      updatedAt: new Date().toISOString(),
    };
    if (payload.permissions) {
      db.permissions = { ...DEFAULT_ROLE_PERMISSIONS, ...payload.permissions, updatedAt: new Date().toISOString() };
    }
    if (Array.isArray(payload.auditLogs)) {
      db.auditLogs = payload.auditLogs.slice(0, 2000);
    }

    appendAuditLog(
      req,
      user.uid,
      user.dualName,
      'استعادة بيانات',
      `قام المدير ${user.dualName} باستعادة نسخة احتياطية تحتوي على ${db.transactions.length} معاملة`
    );
    saveDb();
    broadcastSyncEvent('restore');
    res.json({ ok: true, count: db.transactions.length });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // HMR is disabled in this environment; intercept /@vite/client so modules like CSS & React Refresh
    // receive style/query helpers without opening a broken WebSocket to port 24678 behind the proxy.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
