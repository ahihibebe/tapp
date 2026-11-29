import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_APPS } from './src/data/defaultApps';
import type { AppItem } from './src/types';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const APPS_FILE = path.join(DATA_DIR, 'apps.json');
const PUBLIC_APPS_FILE = path.resolve(process.cwd(), 'public', 'apps.json');
const ROOT_APPS_FILE = path.resolve(process.cwd(), 'apps.json');
const ADMIN_FILE = path.resolve(process.cwd(), 'public', 'admin.json');
const ROOT_ADMIN_FILE = path.resolve(process.cwd(), 'admin.json');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const APK_DIR = path.resolve(process.cwd(), 'public', 'apk');
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;

interface StoredAdminCredential {
  algorithm?: 'PBKDF2-SHA256' | 'scrypt';
  iterations?: number;
  salt: string;
  hash: string;
  createdAt: string;
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(APK_DIR)) {
    fs.mkdirSync(APK_DIR, { recursive: true });
  }
}

function tryReadAppsFile(filePath: string): AppItem[] | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as AppItem[];
    }
  } catch {
    // ignore malformed JSON
  }
  return null;
}

function readApps(): AppItem[] {
  ensureDirs();
  const dataApps = tryReadAppsFile(APPS_FILE);
  const publicApps = tryReadAppsFile(PUBLIC_APPS_FILE);
  const rootApps = tryReadAppsFile(ROOT_APPS_FILE);

  // Prefer public/apps.json if data/apps.json doesn't exist yet or public/apps.json was updated externally
  if (publicApps !== null) {
    const dataMtime = fs.existsSync(APPS_FILE)
      ? fs.statSync(APPS_FILE).mtimeMs
      : 0;
    const publicMtime = fs.statSync(PUBLIC_APPS_FILE).mtimeMs;
    if (
      dataApps === null ||
      publicMtime > dataMtime + 50 ||
      (dataApps.length === 0 && publicApps.length > 0)
    ) {
      fs.writeFileSync(APPS_FILE, JSON.stringify(publicApps, null, 2), 'utf-8');
      return publicApps;
    }
  }

  if (dataApps !== null) {
    if (dataApps.length === 0 && rootApps && rootApps.length > 0) {
      writeApps(rootApps);
      return rootApps;
    }
    return dataApps;
  }

  const seed = rootApps || [...DEFAULT_APPS];
  writeApps(seed);
  return seed;
}

function writeApps(apps: AppItem[]) {
  ensureDirs();
  const serialized = JSON.stringify(apps, null, 2);
  fs.writeFileSync(APPS_FILE, serialized, 'utf-8');
  try {
    fs.writeFileSync(PUBLIC_APPS_FILE, serialized + '\n', 'utf-8');
  } catch {
    // ignore if public dir is read-only
  }
}

interface GitHubSyncResult {
  enabled: boolean;
  synced: boolean;
  error?: string;
}

const DEFAULT_GITHUB_REPO = 'ahihibebe/tapp';

function getGitHubTargetRepo(): string {
  const repo =
    typeof process.env.GITHUB_REPO === 'string' && process.env.GITHUB_REPO.trim()
      ? process.env.GITHUB_REPO.trim()
      : DEFAULT_GITHUB_REPO;
  const branch =
    typeof process.env.GITHUB_BRANCH === 'string' &&
    process.env.GITHUB_BRANCH.trim()
      ? process.env.GITHUB_BRANCH.trim()
      : 'main';
  return `${repo}#${branch}`;
}

function getGitHubSyncConfig(): {
  token: string;
  repo: string;
  branch: string;
} | null {
  const token =
    typeof process.env.GITHUB_TOKEN === 'string'
      ? process.env.GITHUB_TOKEN.trim()
      : '';
  const [repo, branch] = getGitHubTargetRepo().split('#');
  if (!token || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repo)) {
    return null;
  }
  return { token, repo, branch: branch || 'main' };
}

async function hydrateAppsFromGitHubOnBoot(): Promise<void> {
  const current = readApps();
  if (current.length > 0) return;
  const [repo, branch] = getGitHubTargetRepo().split('#');
  if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repo)) return;

  const cfg = getGitHubSyncConfig();
  try {
    if (cfg) {
      const apiRes = await fetch(
        `https://api.github.com/repos/${cfg.repo}/contents/public/apps.json?ref=${encodeURIComponent(cfg.branch)}`,
        {
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            Accept: 'application/vnd.github.raw+json',
            'User-Agent': 'TApp-Repo-Sync',
          },
        }
      );
      if (apiRes.ok) {
        const parsed = await apiRes.json();
        if (Array.isArray(parsed) && parsed.length > 0) {
          writeApps(parsed as AppItem[]);
          return;
        }
      }
    }

    const rawRes = await fetch(
      `https://raw.githubusercontent.com/${repo}/${branch || 'main'}/public/apps.json?t=${Date.now()}`,
      { cache: 'no-store' }
    );
    if (rawRes.ok) {
      const parsed = await rawRes.json();
      if (Array.isArray(parsed) && parsed.length > 0) {
        writeApps(parsed as AppItem[]);
      }
    }
  } catch {
    // ignore offline boot hydration errors
  }
}

async function syncFileToGitHub(
  repoPath: string,
  contentBuffer: Buffer,
  message: string
): Promise<GitHubSyncResult> {
  const cfg = getGitHubSyncConfig();
  if (!cfg) {
    return { enabled: false, synced: false };
  }

  const encodedPath = repoPath
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  const baseUrl = `https://api.github.com/repos/${cfg.repo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TApp-Repo-Sync',
    'Content-Type': 'application/json',
  };

  try {
    let sha: string | undefined;
    const getRes = await fetch(
      `${baseUrl}?ref=${encodeURIComponent(cfg.branch)}`,
      { headers }
    );
    if (getRes.ok) {
      const existing = (await getRes.json()) as { sha?: string };
      sha = existing.sha;
    }

    const putRes = await fetch(baseUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message,
        content: contentBuffer.toString('base64'),
        branch: cfg.branch,
        ...(sha ? { sha } : {}),
      }),
    });

    if (!putRes.ok) {
      return {
        enabled: true,
        synced: false,
        error: `GitHub trả về mã ${putRes.status} khi đồng bộ ${repoPath}.`,
      };
    }

    return { enabled: true, synced: true };
  } catch {
    return {
      enabled: true,
      synced: false,
      error: `Không thể kết nối GitHub để đồng bộ ${repoPath}.`,
    };
  }
}

async function deleteFileFromGitHub(
  repoPath: string,
  message: string
): Promise<GitHubSyncResult> {
  const cfg = getGitHubSyncConfig();
  if (!cfg) {
    return { enabled: false, synced: false };
  }

  const encodedPath = repoPath
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  const baseUrl = `https://api.github.com/repos/${cfg.repo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TApp-Repo-Sync',
    'Content-Type': 'application/json',
  };

  try {
    const getRes = await fetch(
      `${baseUrl}?ref=${encodeURIComponent(cfg.branch)}`,
      { headers }
    );
    if (!getRes.ok) {
      return { enabled: true, synced: false };
    }
    const existing = (await getRes.json()) as { sha?: string };
    if (!existing.sha) {
      return { enabled: true, synced: false };
    }

    const delRes = await fetch(baseUrl, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({
        message,
        sha: existing.sha,
        branch: cfg.branch,
      }),
    });
    return { enabled: true, synced: delRes.ok };
  } catch {
    return { enabled: true, synced: false };
  }
}

function sanitizeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base || `app_${Date.now()}.apk`;
}

function getUniqueApkName(safeOriginal: string): string {
  ensureDirs();
  const candidate = path.resolve(APK_DIR, safeOriginal);
  if (candidate.startsWith(APK_DIR + path.sep) && !fs.existsSync(candidate)) {
    return safeOriginal;
  }
  const ext = path.extname(safeOriginal);
  const base = path.basename(safeOriginal, ext);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}_${suffix}${ext}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} KB`;
}

function isSafeDownloadUrl(url: string): boolean {
  if (
    url.startsWith('./apk/') ||
    url.startsWith('/apk/') ||
    url.startsWith('/api/files/')
  ) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Track live visitors accurately across SSE + HTTP heartbeats
interface VisitorPresence {
  lastSeen: number;
  sseSockets: Set<express.Response>;
}

const VISITOR_TTL_MS = 45_000;
const sseClients = new Map<express.Response, string>();
const activeVisitors = new Map<string, VisitorPresence>();

function pruneStaleVisitors() {
  const now = Date.now();
  for (const [visitorId, info] of activeVisitors.entries()) {
    for (const sock of info.sseSockets) {
      if (sock.writableEnded || sock.destroyed) {
        info.sseSockets.delete(sock);
        sseClients.delete(sock);
      }
    }
    if (info.sseSockets.size === 0 && now - info.lastSeen > VISITOR_TTL_MS) {
      activeVisitors.delete(visitorId);
    }
  }
}

function getAccurateOnlineCount(): number {
  pruneStaleVisitors();
  return Math.max(1, activeVisitors.size);
}

function touchVisitor(visitorId: string, res?: express.Response) {
  const cleanId =
    visitorId && visitorId.trim()
      ? visitorId.trim().slice(0, 64)
      : `anon_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let entry = activeVisitors.get(cleanId);
  if (!entry) {
    entry = { lastSeen: Date.now(), sseSockets: new Set() };
    activeVisitors.set(cleanId, entry);
  } else {
    entry.lastSeen = Date.now();
  }
  if (res) {
    entry.sseSockets.add(res);
    sseClients.set(res, cleanId);
  }
  return cleanId;
}

function removeVisitorSocket(res: express.Response) {
  const visitorId = sseClients.get(res);
  sseClients.delete(res);
  if (!visitorId) return;
  const entry = activeVisitors.get(visitorId);
  if (!entry) return;
  entry.sseSockets.delete(res);
  entry.lastSeen = Date.now();
  // Short grace window (8s) for page reloads before pruning if no heartbeat arrives
  if (entry.sseSockets.size === 0) {
    entry.lastSeen = Date.now() - (VISITOR_TTL_MS - 8_000);
  }
}

let lastBroadcastCount = 0;
function broadcastOnlineCount(force = false) {
  const count = getAccurateOnlineCount();
  if (!force && count === lastBroadcastCount) return;
  lastBroadcastCount = count;
  const payload = `data: ${JSON.stringify({ online: count })}\n\n`;
  for (const client of sseClients.keys()) {
    try {
      client.write(payload);
    } catch {
      removeVisitorSocket(client);
    }
  }
}

function getEnvAdminPasscode(): string {
  return typeof process.env.ADMIN_PASSCODE === 'string'
    ? process.env.ADMIN_PASSCODE.trim()
    : '';
}

function parseAdminFile(filePath: string): StoredAdminCredential | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt &&
      typeof parsed.hash === 'string' &&
      parsed.hash
    ) {
      return {
        algorithm: parsed.algorithm,
        iterations: parsed.iterations,
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: parsed.createdAt || '',
      };
    }
  } catch {
    // ignore malformed admin file
  }
  return null;
}

function readStoredAdmin(): StoredAdminCredential | null {
  ensureDirs();
  const publicCred = parseAdminFile(ADMIN_FILE);
  const rootCred = parseAdminFile(ROOT_ADMIN_FILE);
  if (publicCred && rootCred) {
    return rootCred.createdAt > publicCred.createdAt ? rootCred : publicCred;
  }
  return publicCred || rootCred;
}

function isAdminConfigured(): { configured: boolean; source: 'env' | 'setup' | 'none' } {
  if (getEnvAdminPasscode().length > 0) {
    return { configured: true, source: 'env' };
  }
  if (readStoredAdmin() !== null) {
    return { configured: true, source: 'setup' };
  }
  return { configured: false, source: 'none' };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const aDigest = crypto.createHash('sha256').update(a).digest();
  const bDigest = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aDigest, bDigest);
}

function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0) {
    return timingSafeStringEqual(candidate, envPass);
  }
  const stored = readStoredAdmin();
  if (!stored) return false;

  const expected = Buffer.from(stored.hash, 'hex');
  if (stored.algorithm === 'PBKDF2-SHA256') {
    const derived = crypto.pbkdf2Sync(
      candidate,
      Buffer.from(stored.salt, 'hex'),
      stored.iterations || PBKDF2_ITERATIONS,
      32,
      'sha256'
    );
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  const derived = crypto.scryptSync(candidate, stored.salt, 64);
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf-8')
    ) as { role?: string; exp?: number };
    return (
      parsed.role === 'admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function extractBearerToken(req: express.Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

const requireAdmin: express.RequestHandler = (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({
      error: 'Chỉ quản trị viên (Admin) mới có quyền thực hiện thao tác này.',
    });
    return;
  }
  next();
};

async function startServer() {
  ensureDirs();
  // Seed apps.json from public/apps.json or GitHub if empty
  await hydrateAppsFromGitHubOnBoot();

  const app = express();

  app.use(express.json({ limit: '5mb' }));

  // Real-time online presence stream (SSE)
  app.get('/api/presence/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const rawVisitorId =
      typeof req.query.visitorId === 'string' ? req.query.visitorId : '';
    const visitorId = touchVisitor(rawVisitorId, res);

    // Send immediate count to newly connected socket, and broadcast if changed
    const currentCount = getAccurateOnlineCount();
    try {
      res.write(`data: ${JSON.stringify({ online: currentCount })}\n\n`);
    } catch {
      removeVisitorSocket(res);
      return;
    }
    broadcastOnlineCount(false);

    const keepAlive = setInterval(() => {
      try {
        touchVisitor(visitorId);
        res.write(': keepalive\n\n');
        broadcastOnlineCount(false);
      } catch {
        clearInterval(keepAlive);
        removeVisitorSocket(res);
        broadcastOnlineCount(false);
      }
    }, 15000);

    const cleanup = () => {
      clearInterval(keepAlive);
      removeVisitorSocket(res);
      setTimeout(() => broadcastOnlineCount(false), 1500);
    };

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  });

  app.post('/api/presence/heartbeat', (req, res) => {
    const rawVisitorId =
      typeof req.body?.visitorId === 'string' ? req.body.visitorId : '';
    if (rawVisitorId) {
      touchVisitor(rawVisitorId);
    }
    const online = getAccurateOnlineCount();
    broadcastOnlineCount(false);
    res.json({ online });
  });

  app.post('/api/presence/leave', (req, res) => {
    const rawVisitorId =
      typeof req.body?.visitorId === 'string' ? req.body.visitorId : '';
    if (rawVisitorId && activeVisitors.has(rawVisitorId)) {
      const entry = activeVisitors.get(rawVisitorId);
      if (entry) {
        for (const sock of entry.sseSockets) {
          sseClients.delete(sock);
        }
      }
      activeVisitors.delete(rawVisitorId);
      broadcastOnlineCount(false);
    }
    res.status(204).end();
  });

  app.get('/api/presence', (_req, res) => {
    res.json({ online: getAccurateOnlineCount() });
  });

  // Admin auth status
  app.get('/api/admin/status', (req, res) => {
    const status = isAdminConfigured();
    const token = extractBearerToken(req);
    const authenticated = Boolean(token && verifyAdminToken(token));
    const syncCfg = getGitHubSyncConfig();
    const [targetRepo] = getGitHubTargetRepo().split('#');
    res.json({
      configured: status.configured,
      source: status.source,
      authenticated,
      githubSyncConfigured: Boolean(syncCfg),
      githubRepo: syncCfg?.repo || targetRepo,
    });
  });

  // Force sync public/apps.json (and public/apk/*) to GitHub Repo (Admin only)
  app.post('/api/github-sync', requireAdmin, async (_req, res) => {
    const cfg = getGitHubSyncConfig();
    if (!cfg) {
      res.status(400).json({
        error:
          'Chưa cấu hình biến môi trường GITHUB_TOKEN trên máy chủ để tự đẩy lên GitHub.',
      });
      return;
    }

    const apps = readApps();
    const result = await syncFileToGitHub(
      'public/apps.json',
      Buffer.from(JSON.stringify(apps, null, 2) + '\n', 'utf-8'),
      `Sync public/apps.json (${apps.length} apps)`
    );
    if (!result.synced) {
      res.status(502).json({
        error: result.error || 'Không thể đồng bộ public/apps.json lên GitHub.',
      });
      return;
    }
    res.json({ synced: true, repo: cfg.repo, count: apps.length });
  });

  // First-run admin password setup (locked once configured or when ADMIN_PASSCODE env is set)
  app.post('/api/admin/setup', (req, res) => {
    const status = isAdminConfigured();
    if (status.configured) {
      res.status(409).json({
        error: 'Mật khẩu Admin đã được thiết lập trước đó.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 4) {
      res.status(400).json({
        error: 'Mật khẩu Admin phải có ít nhất 4 ký tự.',
      });
      return;
    }

    ensureDirs();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto
      .pbkdf2Sync(
        password,
        Buffer.from(salt, 'hex'),
        PBKDF2_ITERATIONS,
        32,
        'sha256'
      )
      .toString('hex');
    const record: StoredAdminCredential = {
      algorithm: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(ADMIN_FILE, JSON.stringify(record, null, 2) + '\n', {
        encoding: 'utf-8',
      });
    } catch {
      res.status(500).json({
        error: 'Không thể lưu mật khẩu Admin vào repo.',
      });
      return;
    }

    const token = issueAdminToken();
    res.status(201).json({ token });
  });

  // Admin login
  app.post('/api/admin/login', (req, res) => {
    const status = isAdminConfigured();
    if (!status.configured) {
      res.status(400).json({
        error: 'Chưa thiết lập mật khẩu Admin.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyAdminPassword(password)) {
      res.status(401).json({
        error: 'Mật khẩu Admin không chính xác.',
      });
      return;
    }

    const token = issueAdminToken();
    res.json({ token });
  });

  // Get all apps (public)
  app.get('/api/apps', (_req, res) => {
    const apps = readApps();
    res.json({ apps });
  });

  // Upload raw APK/file binary (Admin only)
  app.post(
    '/api/upload-file',
    requireAdmin,
    express.raw({ type: '*/*', limit: '150mb' }),
    async (req, res) => {
      try {
        const headerName = req.headers['x-file-name'];
        const decodedName =
          typeof headerName === 'string' ? decodeURIComponent(headerName) : 'app.apk';
        const safeOriginal = sanitizeFileName(decodedName);
        const storedName = getUniqueApkName(safeOriginal);
        const targetPath = path.resolve(APK_DIR, storedName);
        if (!targetPath.startsWith(APK_DIR + path.sep)) {
          res.status(400).json({ error: 'Tên tệp không hợp lệ.' });
          return;
        }

        const bodyBuffer = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(req.body || '');

        if (bodyBuffer.length === 0) {
          res.status(400).json({ error: 'Tệp tải lên rỗng.' });
          return;
        }

        fs.writeFileSync(targetPath, bodyBuffer);

        const githubSync =
          bodyBuffer.length <= 95 * 1024 * 1024
            ? await syncFileToGitHub(
                `public/apk/${storedName}`,
                bodyBuffer,
                `Upload APK ${storedName}`
              )
            : { enabled: false, synced: false };

        res.json({
          fileName: safeOriginal,
          storedName,
          fileSize: formatBytes(bodyBuffer.length),
          downloadUrl: `./apk/${encodeURIComponent(storedName)}`,
          githubSync,
        });
      } catch (err) {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'Không thể lưu tệp tải lên.' });
      }
    }
  );

  // Chunked APK upload (Admin only, bypasses 32MB proxy body limit)
  app.post(
    '/api/upload-chunk',
    requireAdmin,
    express.raw({ type: '*/*', limit: '10mb' }),
    (req, res) => {
      try {
        const uploadId =
          typeof req.headers['x-upload-id'] === 'string'
            ? req.headers['x-upload-id'].trim()
            : '';
        const chunkIndex = Number(req.headers['x-chunk-index']);

        if (!/^[a-f0-9]{16,32}$/.test(uploadId)) {
          res.status(400).json({ error: 'Mã phiên tải lên không hợp lệ.' });
          return;
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
          res.status(400).json({ error: 'Thứ tự mảnh tải lên không hợp lệ.' });
          return;
        }

        const chunkBuf = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(req.body || '');
        if (chunkBuf.length === 0) {
          res.status(400).json({ error: 'Mảnh dữ liệu rỗng.' });
          return;
        }

        ensureDirs();
        const tmpPath = path.resolve(UPLOADS_DIR, `tmp_${uploadId}`);
        if (!tmpPath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Đường dẫn không hợp lệ.' });
          return;
        }

        if (chunkIndex === 0) {
          fs.writeFileSync(tmpPath, chunkBuf);
        } else {
          if (!fs.existsSync(tmpPath)) {
            res.status(400).json({ error: 'Phiên tải lên không tồn tại.' });
            return;
          }
          const stat = fs.statSync(tmpPath);
          if (stat.size + chunkBuf.length > 150 * 1024 * 1024) {
            try {
              fs.unlinkSync(tmpPath);
            } catch {
              // ignore cleanup
            }
            res.status(413).json({ error: 'Tệp vượt quá giới hạn 150 MB.' });
            return;
          }
          fs.appendFileSync(tmpPath, chunkBuf);
        }

        res.json({ ok: true, chunkIndex });
      } catch (err) {
        console.error('Chunk upload error:', err);
        res.status(500).json({ error: 'Không thể lưu mảnh tệp tải lên.' });
      }
    }
  );

  app.post('/api/upload-complete', requireAdmin, async (req, res) => {
    try {
      const uploadId =
        typeof req.body?.uploadId === 'string'
          ? req.body.uploadId.trim()
          : '';
      const rawName =
        typeof req.body?.fileName === 'string'
          ? req.body.fileName
          : 'app.apk';

      if (!/^[a-f0-9]{16,32}$/.test(uploadId)) {
        res.status(400).json({ error: 'Mã phiên tải lên không hợp lệ.' });
        return;
      }

      const tmpPath = path.resolve(UPLOADS_DIR, `tmp_${uploadId}`);
      if (
        !tmpPath.startsWith(UPLOADS_DIR + path.sep) ||
        !fs.existsSync(tmpPath)
      ) {
        res.status(404).json({ error: 'Không tìm thấy tệp tải lên tạm.' });
        return;
      }

      const safeOriginal = sanitizeFileName(rawName);
      const storedName = getUniqueApkName(safeOriginal);
      const finalPath = path.resolve(APK_DIR, storedName);
      if (!finalPath.startsWith(APK_DIR + path.sep)) {
        res.status(400).json({ error: 'Tên tệp không hợp lệ.' });
        return;
      }

      fs.renameSync(tmpPath, finalPath);
      const stat = fs.statSync(finalPath);

      const githubSync =
        stat.size <= 95 * 1024 * 1024
          ? await syncFileToGitHub(
              `public/apk/${storedName}`,
              fs.readFileSync(finalPath),
              `Upload APK ${storedName}`
            )
          : { enabled: false, synced: false };

      res.json({
        fileName: safeOriginal,
        storedName,
        fileSize: formatBytes(stat.size),
        downloadUrl: `./apk/${encodeURIComponent(storedName)}`,
        githubSync,
      });
    } catch (err) {
      console.error('Complete upload error:', err);
      res.status(500).json({ error: 'Không thể hoàn tất tải tệp lên.' });
    }
  });

  // Direct APK download route from repo public/apk/ folder
  app.get('/apk/:filename', (req, res) => {
    const requested = path.basename(req.params.filename);
    const fullPath = path.resolve(APK_DIR, requested);

    if (!fullPath.startsWith(APK_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Không tìm thấy tệp APK.' });
      return;
    }

    if (requested.toLowerCase().endsWith('.apk')) {
      res.type('application/vnd.android.package-archive');
    }
    res.download(fullPath, requested);
  });

  // Legacy /api/files/:filename download route (checks APK_DIR then UPLOADS_DIR)
  app.get('/api/files/:filename', (req, res) => {
    const requested = path.basename(req.params.filename);
    const apkPath = path.resolve(APK_DIR, requested);
    if (apkPath.startsWith(APK_DIR + path.sep) && fs.existsSync(apkPath)) {
      if (requested.toLowerCase().endsWith('.apk')) {
        res.type('application/vnd.android.package-archive');
      }
      res.download(apkPath, requested);
      return;
    }

    const fullPath = path.resolve(UPLOADS_DIR, requested);
    if (
      !fullPath.startsWith(UPLOADS_DIR + path.sep) ||
      !fs.existsSync(fullPath)
    ) {
      res.status(404).json({ error: 'Không tìm thấy tệp ứng dụng.' });
      return;
    }

    // Strip the 8-char random prefix + underscore for clean download filename
    const cleanDownloadName = requested.replace(/^[a-f0-9]{8}_/, '');
    res.download(fullPath, cleanDownloadName);
  });

  // Add a new app (Admin only)
  app.post('/api/apps', requireAdmin, async (req, res) => {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const version = typeof body.version === 'string' ? body.version.trim() : 'v1.0.0';
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim().toUpperCase()
        : 'ỨNG DỤNG TỰ TẢI LÊN';
    const platform =
      body.platform === 'mobile' || body.platform === 'tv' || body.platform === 'both'
        ? body.platform
        : 'both';
    const tag =
      body.tag === 'Miễn phí' || body.tag === 'MOD' || body.tag === 'Open Source'
        ? body.tag
        : 'Miễn phí';
    const downloadUrl = typeof body.downloadUrl === 'string' ? body.downloadUrl.trim() : '';
    const iconColor =
      typeof body.iconColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.iconColor)
        ? body.iconColor
        : '#16a34a';
    const iconTextRaw =
      typeof body.iconText === 'string' && body.iconText.trim()
        ? body.iconText.trim()
        : name.slice(0, 2);
    const iconText = iconTextRaw.slice(0, 2).toUpperCase();
    const githubRepo = typeof body.githubRepo === 'string' ? body.githubRepo.trim() : undefined;
    const fileSize = typeof body.fileSize === 'string' ? body.fileSize.trim() : undefined;
    const description =
      typeof body.description === 'string' ? body.description.trim() : undefined;

    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên ứng dụng.' });
      return;
    }
    if (!downloadUrl || !isSafeDownloadUrl(downloadUrl)) {
      res.status(400).json({ error: 'Liên kết tải xuống không hợp lệ.' });
      return;
    }

    const newApp: AppItem = {
      id: `custom-${crypto.randomBytes(5).toString('hex')}`,
      name,
      version: version.startsWith('v') ? version : `v${version}`,
      tag,
      category,
      platform,
      iconText,
      iconColor,
      downloadUrl,
      githubRepo,
      fileSize: fileSize || 'APK',
      description:
        description || 'Ứng dụng được người dùng tải lên trực tiếp vào kho lưu trữ.',
      downloads: 0,
      isCustom: true,
      createdAt: new Date().toISOString(),
    };

    const apps = readApps();
    apps.unshift(newApp);
    writeApps(apps);

    const githubSync = await syncFileToGitHub(
      'public/apps.json',
      Buffer.from(JSON.stringify(apps, null, 2) + '\n', 'utf-8'),
      `Add app ${newApp.name}`
    );

    res.status(201).json({ app: newApp, githubSync });
  });

  // Update an existing app (Admin only)
  app.put('/api/apps/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const apps = readApps();
    const index = apps.findIndex((a) => a.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    const body = req.body || {};
    const existing = apps[index];

    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : '';
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên ứng dụng.' });
      return;
    }

    const downloadUrl =
      typeof body.downloadUrl === 'string' ? body.downloadUrl.trim() : '';
    if (!downloadUrl || !isSafeDownloadUrl(downloadUrl)) {
      res.status(400).json({ error: 'Liên kết tải xuống không hợp lệ.' });
      return;
    }

    const rawVersion =
      typeof body.version === 'string' && body.version.trim()
        ? body.version.trim()
        : existing.version;
    const version = rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}`;

    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim().toUpperCase()
        : existing.category;

    const platform =
      body.platform === 'mobile' ||
      body.platform === 'tv' ||
      body.platform === 'both'
        ? body.platform
        : existing.platform;

    const tag =
      body.tag === 'Miễn phí' ||
      body.tag === 'MOD' ||
      body.tag === 'Open Source'
        ? body.tag
        : existing.tag;

    const iconColor =
      typeof body.iconColor === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(body.iconColor)
        ? body.iconColor
        : existing.iconColor;

    const iconTextRaw =
      typeof body.iconText === 'string' && body.iconText.trim()
        ? body.iconText.trim()
        : name.slice(0, 2);
    const iconText = iconTextRaw.slice(0, 2).toUpperCase();

    const fileSize =
      typeof body.fileSize === 'string'
        ? body.fileSize.trim() || undefined
        : existing.fileSize;

    const description =
      typeof body.description === 'string'
        ? body.description.trim() || undefined
        : existing.description;

    const updatedApp: AppItem = {
      ...existing,
      name,
      version,
      category,
      platform,
      tag,
      iconColor,
      iconText,
      downloadUrl,
      fileSize,
      description,
    };

    apps[index] = updatedApp;
    writeApps(apps);
    const githubSync = await syncFileToGitHub(
      'public/apps.json',
      Buffer.from(JSON.stringify(apps, null, 2) + '\n', 'utf-8'),
      `Update app ${updatedApp.name}`
    );
    res.json({ app: updatedApp, githubSync });
  });

  // Track download count
  app.post('/api/apps/:id/download', (req, res) => {
    const { id } = req.params;
    const apps = readApps();
    const index = apps.findIndex((a) => a.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }
    apps[index].downloads = (apps[index].downloads || 0) + 1;
    writeApps(apps);
    res.json({ downloads: apps[index].downloads });
  });

  // Delete custom uploaded app (Admin only)
  app.delete('/api/apps/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const apps = readApps();
    const target = apps.find((a) => a.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy ứng dụng.' });
      return;
    }

    // Remove local uploaded file if present in public/apk or uploads
    let apkFileToDeleteFromGitHub: string | null = null;
    if (
      target.downloadUrl.startsWith('./apk/') ||
      target.downloadUrl.startsWith('/apk/')
    ) {
      const filePart = decodeURIComponent(
        target.downloadUrl.replace(/^\.?\/apk\//, '')
      );
      const baseFile = path.basename(filePart);
      apkFileToDeleteFromGitHub = `public/apk/${baseFile}`;
      const safePath = path.resolve(APK_DIR, baseFile);
      if (
        safePath.startsWith(APK_DIR + path.sep) &&
        fs.existsSync(safePath)
      ) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // ignore cleanup error
        }
      }
    } else if (target.downloadUrl.startsWith('/api/files/')) {
      const filePart = decodeURIComponent(
        target.downloadUrl.replace('/api/files/', '')
      );
      const safePath = path.resolve(UPLOADS_DIR, path.basename(filePart));
      if (
        safePath.startsWith(UPLOADS_DIR + path.sep) &&
        fs.existsSync(safePath)
      ) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // ignore cleanup error
        }
      }
    }

    const next = apps.filter((a) => a.id !== id);
    writeApps(next);

    if (apkFileToDeleteFromGitHub) {
      await deleteFileFromGitHub(
        apkFileToDeleteFromGitHub,
        `Remove APK for ${target.name}`
      );
    }
    const githubSync = await syncFileToGitHub(
      'public/apps.json',
      Buffer.from(JSON.stringify(next, null, 2) + '\n', 'utf-8'),
      `Delete app ${target.name}`
    );

    res.json({ success: true, githubSync });
  });

  // GitHub Releases fetcher proxy (Admin only)
  app.get('/api/github-release', requireAdmin, async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const cleaned = rawRepo
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\/+$/, '')
      .split('/')
      .slice(0, 2)
      .join('/');

    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(cleaned)) {
      res.status(400).json({ error: 'Định dạng repo phải là owner/repo (VD: yuliskov/SmartTube).' });
      return;
    }

    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${cleaned}/releases/latest`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'KhoAppGitHub-WebStore',
          },
        }
      );

      if (!ghRes.ok) {
        res.status(ghRes.status).json({
          error:
            ghRes.status === 404
              ? 'Không tìm thấy bản phát hành (Release) nào trên GitHub repo này.'
              : 'GitHub API tạm thời từ chối hoặc quá giới hạn truy cập.',
        });
        return;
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

      const assets = (data.assets || []).map((asset) => ({
        name: asset.name,
        size: asset.size,
        downloadUrl: asset.browser_download_url,
        contentType: asset.content_type,
      }));

      res.json({
        repo: cleaned,
        tagName: data.tag_name || 'v1.0.0',
        name: data.name || cleaned.split('/')[1],
        publishedAt: data.published_at || new Date().toISOString(),
        body: (data.body || '').slice(0, 400),
        assets,
      });
    } catch (err) {
      console.error('GitHub proxy error:', err);
      res.status(502).json({ error: 'Lỗi kết nối tới GitHub API.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kho App GitHub server listening on http://localhost:${PORT}`);
  });
}

startServer();
