import type { SystemBackupPayload } from '../types/models.ts';

const DRIVE_BACKUP_FOLDER_NAME = 'نسخ_نظام_معاملات_الموظفين';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  expires_in?: number;
}

interface GoogleWindow extends Window {
  google?: {
    accounts: {
      oauth2: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: GoogleTokenResponse) => void;
        }) => {
          requestAccessToken: (opts?: { prompt?: string }) => void;
        };
      };
    };
  };
}

// Strict in-memory token storage (never localStorage/sessionStorage)
let inMemoryDriveToken: string | null = null;
let tokenExpiresAt = 0;

export function getGoogleDriveClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleDriveClientId().length > 10;
}

export function hasActiveDriveToken(): boolean {
  return Boolean(inMemoryDriveToken && Date.now() < tokenExpiresAt);
}

export function clearDriveToken(): void {
  inMemoryDriveToken = null;
  tokenExpiresAt = 0;
}

async function loadGsiScript(): Promise<void> {
  const win = window as GoogleWindow;
  if (win.google?.accounts?.oauth2) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('تعذر تحميل مكتبة Google Identity Services')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('تعذر تحميل مكتبة Google Identity Services'));
    document.head.appendChild(script);
  });
}

export async function connectGoogleDrive(): Promise<string> {
  const clientId = getGoogleDriveClientId();
  if (!clientId) {
    throw new Error('يرجى ضبط متغير البيئة VITE_GOOGLE_CLIENT_ID لتفعيل الربط مع Google Drive.');
  }

  await loadGsiScript();
  const win = window as GoogleWindow;
  if (!win.google?.accounts?.oauth2) {
    throw new Error('خدمة Google OAuth غير جاهزة حالياً.');
  }

  return new Promise<string>((resolve, reject) => {
    const client = win.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error('تم إلغاء الربط مع Google Drive أو تعذر الحصول على التصريح.'));
          return;
        }
        inMemoryDriveToken = resp.access_token;
        tokenExpiresAt = Date.now() + ((resp.expires_in ?? 3600) - 60) * 1000;
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: hasActiveDriveToken() ? '' : 'consent' });
  });
}

async function ensureToken(): Promise<string> {
  if (hasActiveDriveToken() && inMemoryDriveToken) {
    return inMemoryDriveToken;
  }
  return connectGoogleDrive();
}

async function getOrCreateBackupFolder(token: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${DRIVE_BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (searchRes.status === 401) {
    clearDriveToken();
    throw new Error('انتهت صلاحية جلسة Google Drive. يرجى إعادة الربط.');
  }
  if (!searchRes.ok) {
    throw new Error('تعذر الوصول إلى مجلد النسخ الاحتياطي في Google Drive.');
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error('تعذر إنشاء مجلد النسخ الاحتياطي في Google Drive.');
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBackupToDrive(backup: SystemBackupPayload): Promise<DriveBackupFile> {
  const token = await ensureToken();
  const folderId = await getOrCreateBackupFolder(token);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `emp-moamalat-backup-${timestamp}.json`;

  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  };

  const boundary = '-------emp_moamalat_drive_boundary';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(backup, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw new Error('فشل رفع النسخة الاحتياطية إلى Google Drive.');
  }
  return (await res.json()) as DriveBackupFile;
}

export async function listDriveBackups(): Promise<DriveBackupFile[]> {
  const token = await ensureToken();
  const folderId = await getOrCreateBackupFolder(token);
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json'`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=25&fields=files(id,name,createdTime,size)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    throw new Error('تعذر جلب قائمة النسخ الاحتياطية من Google Drive.');
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

export async function downloadDriveBackup(fileId: string): Promise<SystemBackupPayload> {
  const token = await ensureToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('تعذر تنزيل النسخة الاحتياطية من Google Drive.');
  }
  return (await res.json()) as SystemBackupPayload;
}
