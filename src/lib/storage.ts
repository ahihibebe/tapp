import { DEFAULT_APPS } from '../data/defaultApps';
import { deleteLocalApkFile, saveLocalApkFile } from './idbFiles';
import type { AppItem, GitHubReleaseInfo } from '../types';

const CUSTOM_APPS_KEY = 'tapp_custom_apps_v1';
const DELETED_IDS_KEY = 'tapp_deleted_ids_v1';
const DOWNLOAD_COUNTS_KEY = 'tapp_download_counts_v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export async function isBackendAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/presence', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    return res.ok && ct.includes('application/json');
  } catch {
    return false;
  }
}

export async function loadAppsHybrid(): Promise<{
  apps: AppItem[];
  isStaticMode: boolean;
}> {
  // 1. Try Node/Express backend first
  try {
    const res = await fetch('/api/apps', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      if (data && Array.isArray(data.apps)) {
        return { apps: data.apps, isStaticMode: false };
      }
    }
  } catch {
    // Fall through to static GitHub Pages mode
  }

  // 2. Static GitHub Pages mode: load ./apps.json + merge localStorage
  let baseApps: AppItem[] = [...DEFAULT_APPS];
  try {
    const res = await fetch('./apps.json', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const parsed = await res.json();
      if (Array.isArray(parsed)) {
        baseApps = parsed;
      }
    }
  } catch {
    // Use DEFAULT_APPS fallback
  }

  const customApps = readJsonStorage<AppItem[]>(CUSTOM_APPS_KEY, []);
  const deletedIds = new Set(readJsonStorage<string[]>(DELETED_IDS_KEY, []));
  const downloadCounts = readJsonStorage<Record<string, number>>(
    DOWNLOAD_COUNTS_KEY,
    {}
  );

  const seenIds = new Set<string>();
  const merged = [...customApps, ...baseApps]
    .filter((app) => {
      if (deletedIds.has(app.id) || seenIds.has(app.id)) return false;
      seenIds.add(app.id);
      return true;
    })
    .map((app) => ({
      ...app,
      downloads: downloadCounts[app.id] ?? app.downloads ?? 0,
    }));

  return { apps: merged, isStaticMode: true };
}

export function saveAppLocal(app: AppItem): void {
  const current = readJsonStorage<AppItem[]>(CUSTOM_APPS_KEY, []);
  writeJsonStorage(CUSTOM_APPS_KEY, [app, ...current]);
}

export function updateAppLocal(updated: AppItem): void {
  const current = readJsonStorage<AppItem[]>(CUSTOM_APPS_KEY, []);
  const exists = current.some((a) => a.id === updated.id);
  const next = exists
    ? current.map((a) => (a.id === updated.id ? updated : a))
    : [updated, ...current];
  writeJsonStorage(CUSTOM_APPS_KEY, next);
}

export function deleteAppLocal(id: string): void {
  const current = readJsonStorage<AppItem[]>(CUSTOM_APPS_KEY, []);
  const target = current.find((a) => a.id === id);
  if (target?.downloadUrl.startsWith('idb://')) {
    void deleteLocalApkFile(target.downloadUrl);
  }
  writeJsonStorage(
    CUSTOM_APPS_KEY,
    current.filter((a) => a.id !== id)
  );
  const deletedIds = readJsonStorage<string[]>(DELETED_IDS_KEY, []);
  if (!deletedIds.includes(id)) {
    writeJsonStorage(DELETED_IDS_KEY, [...deletedIds, id]);
  }
}

export function formatFileSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function uploadApkHybrid(
  file: File,
  options: { isStaticMode: boolean; adminToken?: string | null }
): Promise<{ fileName: string; fileSize: string; downloadUrl: string }> {
  const formattedSize = formatFileSize(file.size);

  if (options.isStaticMode) {
    const downloadUrl = await saveLocalApkFile(file);
    return {
      fileName: file.name,
      fileSize: formattedSize,
      downloadUrl,
    };
  }

  const authHeaders: Record<string, string> = options.adminToken
    ? { Authorization: `Bearer ${options.adminToken}` }
    : {};

  // Use single request for files <= 10 MB, chunked upload for larger APKs
  const CHUNK_SIZE = 5 * 1024 * 1024;
  if (file.size <= 10 * 1024 * 1024) {
    const res = await fetch('/api/upload-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
        ...authHeaders,
      },
      body: file,
    });
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Tải tệp thất bại.');
      }
      return {
        fileName: data.fileName,
        fileSize: data.fileSize,
        downloadUrl: data.downloadUrl,
      };
    }
    throw new Error(
      res.status === 413
        ? 'Tệp quá lớn vượt giới hạn của máy chủ.'
        : `Máy chủ trả về lỗi (${res.status}) khi tải tệp lên.`
    );
  }

  const randBytes = crypto.getRandomValues(new Uint8Array(8));
  const uploadId = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(file.size, start + CHUNK_SIZE);
    const slice = file.slice(start, end);
    const chunkRes = await fetch('/api/upload-chunk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Upload-Id': uploadId,
        'X-Chunk-Index': String(i),
        ...authHeaders,
      },
      body: slice,
    });
    const ct = chunkRes.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const data = await chunkRes.json();
      if (!chunkRes.ok) {
        throw new Error(data.error || 'Tải mảnh tệp thất bại.');
      }
    } else if (!chunkRes.ok) {
      throw new Error(`Lỗi máy chủ (${chunkRes.status}) khi tải tệp lên.`);
    }
  }

  const finishRes = await fetch('/api/upload-complete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ uploadId, fileName: file.name }),
  });
  const finishCt = finishRes.headers.get('content-type') || '';
  if (finishCt.includes('application/json')) {
    const data = await finishRes.json();
    if (!finishRes.ok) {
      throw new Error(data.error || 'Không thể hoàn tất tải tệp lên.');
    }
    return {
      fileName: data.fileName,
      fileSize: data.fileSize,
      downloadUrl: data.downloadUrl,
    };
  }
  throw new Error('Không thể hoàn tất tải tệp lên máy chủ.');
}

export function incrementDownloadLocal(id: string, nextCount: number): void {
  const counts = readJsonStorage<Record<string, number>>(
    DOWNLOAD_COUNTS_KEY,
    {}
  );
  counts[id] = nextCount;
  writeJsonStorage(DOWNLOAD_COUNTS_KEY, counts);
}

interface RepoAdminCredential {
  algorithm?: string;
  iterations?: number;
  salt: string;
  hash: string;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function derivePbkdf2Hex(
  password: string,
  saltHex: string,
  iterations = 100000
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function readRepoAdminCredential(): Promise<RepoAdminCredential | null> {
  try {
    const res = await fetch(`./admin.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    const parsed = (await res.json()) as Partial<RepoAdminCredential>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt &&
      typeof parsed.hash === 'string' &&
      parsed.hash
    ) {
      return {
        algorithm: parsed.algorithm || 'PBKDF2-SHA256',
        iterations: parsed.iterations || 100000,
        salt: parsed.salt,
        hash: parsed.hash,
      };
    }
  } catch {
    // ignore fetch error
  }
  return null;
}

export async function verifyRepoAdminPassword(
  password: string
): Promise<boolean> {
  const stored = await readRepoAdminCredential();
  if (!stored) return false;
  const derived = await derivePbkdf2Hex(
    password,
    stored.salt,
    stored.iterations || 100000
  );
  return derived === stored.hash;
}

export async function buildRepoAdminJson(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = bytesToHex(saltBytes);
  const iterations = 100000;
  const hash = await derivePbkdf2Hex(password, salt, iterations);
  return (
    JSON.stringify(
      {
        algorithm: 'PBKDF2-SHA256',
        iterations,
        salt,
        hash,
        createdAt: new Date().toISOString(),
      },
      null,
      2
    ) + '\n'
  );
}

export async function fetchGithubReleaseHybrid(
  rawRepo: string,
  adminToken?: string | null
): Promise<GitHubReleaseInfo> {
  const cleaned = rawRepo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .split('/')
    .slice(0, 2)
    .join('/');

  if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(cleaned)) {
    throw new Error(
      'Định dạng repo phải là owner/repo (VD: yuliskov/SmartTube).'
    );
  }

  // Try backend proxy first if available
  try {
    const res = await fetch(
      `/api/github-release?repo=${encodeURIComponent(cleaned)}`,
      {
        headers: adminToken
          ? { Authorization: `Bearer ${adminToken}` }
          : undefined,
      }
    );
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể lấy dữ liệu từ GitHub.');
      }
      return data as GitHubReleaseInfo;
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('GitHub') || err.message.includes('Admin'))
    ) {
      throw err;
    }
    // Otherwise fall through to direct browser fetch
  }

  // Direct GitHub REST API call (works on static GitHub Pages)
  const ghRes = await fetch(
    `https://api.github.com/repos/${cleaned}/releases/latest`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
      },
    }
  );

  if (!ghRes.ok) {
    throw new Error(
      ghRes.status === 404
        ? 'Không tìm thấy bản phát hành (Release) nào trên GitHub repo này.'
        : 'GitHub API tạm thời từ chối hoặc quá giới hạn truy cập.'
    );
  }

  const data = (await ghRes.json()) as {
    tag_name?: string;
    name?: string;
    published_at?: string;
    body?: string;
    assets?: Array<{
      name: string;
      size: number;
      browser_download_url: string;
      content_type: string;
    }>;
  };

  return {
    repo: cleaned,
    tagName: data.tag_name || 'v1.0.0',
    name: data.name || cleaned.split('/')[1],
    publishedAt: data.published_at || new Date().toISOString(),
    body: (data.body || '').slice(0, 400),
    assets: (data.assets || []).map((asset) => ({
      name: asset.name,
      size: asset.size,
      downloadUrl: asset.browser_download_url,
      contentType: asset.content_type,
    })),
  };
}
