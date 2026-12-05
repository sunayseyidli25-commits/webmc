import 'dotenv/config';
import express, {type Request, type Response, type NextFunction} from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import AdmZip from 'adm-zip';
import {patchEaglercraftClientHtml} from './server/eaglerPatcher';
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

// Directories for persisted server settings and uploaded Eaglercraft static client files
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(ROOT_DIR, '.data');
const TMP_UPLOAD_DIR = path.join(DATA_DIR, 'tmp');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const CLIENT_DIR = process.env.CLIENT_DIR
  ? path.resolve(process.env.CLIENT_DIR)
  : path.resolve(ROOT_DIR, 'client');

// Ephemeral fallback secret for signing admin Bearer tokens in memory when SESSION_SECRET is unset
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const PRESENCE_TTL_MS = 1000 * 45; // 45 seconds heartbeat window
const DEVICE_COOKIE_NAME = 'zefircraft_admin_device';

interface PersistedConfig {
  wsUrl: string;
  serverName: string;
  motd: string;
  adminPasswordHash: string | null;
  adminPasswordSalt: string | null;
  adminDeviceTokenHash: string | null;
  updatedAt: string;
}

const DEFAULT_CONFIG: PersistedConfig = {
  wsUrl: 'wss://ws.example.com',
  serverName: 'ZefirCraft',
  motd: 'Tarayıcıdan İndirmeden Oyna · zefircraft.us.ci',
  adminPasswordHash: null,
  adminPasswordSalt: null,
  adminDeviceTokenHash: null,
  updatedAt: new Date().toISOString(),
};

// In-memory store for active browser player sessions on /play
const activeSessions = new Map<string, number>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function readConfig(): PersistedConfig {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
    return {...DEFAULT_CONFIG};
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedConfig>;
    const rawName =
      typeof parsed.serverName === 'string' && parsed.serverName
        ? parsed.serverName
        : DEFAULT_CONFIG.serverName;
    return {
      wsUrl: typeof parsed.wsUrl === 'string' && parsed.wsUrl ? parsed.wsUrl : DEFAULT_CONFIG.wsUrl,
      serverName: rawName === 'KuzeyMC' ? DEFAULT_CONFIG.serverName : rawName,
      motd: typeof parsed.motd === 'string' ? parsed.motd : DEFAULT_CONFIG.motd,
      adminPasswordHash:
        typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      adminPasswordSalt:
        typeof parsed.adminPasswordSalt === 'string' ? parsed.adminPasswordSalt : null,
      adminDeviceTokenHash:
        typeof parsed.adminDeviceTokenHash === 'string' ? parsed.adminDeviceTokenHash : null,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : DEFAULT_CONFIG.updatedAt,
    };
  } catch {
    return {...DEFAULT_CONFIG};
  }
}

function writeConfig(next: PersistedConfig): void {
  ensureDataDir();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8');
}

function getEnvAdminPassword(): string | null {
  const val = process.env.ADMIN_PASSWORD;
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  return null;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPassword(password: string, config: PersistedConfig): boolean {
  const envPass = getEnvAdminPassword();
  if (envPass !== null) {
    return safeEqualString(password, envPass);
  }
  if (!config.adminPasswordHash || !config.adminPasswordSalt) {
    return false;
  }
  const derived = hashPassword(password, config.adminPasswordSalt);
  return safeEqualString(derived, config.adminPasswordHash);
}

function issueToken(): string {
  const now = Date.now();
  const payload = Buffer.from(JSON.stringify({iat: now, exp: now + TOKEN_TTL_MS}), 'utf8').toString(
    'base64url',
  );
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  if (!safeEqualString(sig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    return typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function isAuthorizedDevice(req: Request, config: PersistedConfig): boolean {
  if (!config.adminDeviceTokenHash) {
    return true;
  }
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[DEVICE_COOKIE_NAME];
  if (!raw) return false;
  return safeEqualString(hashDeviceToken(raw), config.adminDeviceTokenHash);
}

function issueDeviceCookie(req: Request, res: Response): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 365}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
  return hashDeviceToken(rawToken);
}

function verifyRequestOrigin(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'fetch') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const config = readConfig();
  if (config.adminDeviceTokenHash && !isAuthorizedDevice(req, config)) {
    res.status(403).json({error: 'Bu yönetim paneli başka bir cihaza kilitlidir.'});
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Yetkilendirme gerekli.'});
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyToken(token)) {
    res.status(401).json({error: 'Oturum geçersiz veya süresi dolmuş.'});
    return;
  }
  next();
}

function getClientFilesStatus() {
  const checkFile = (rel: string) => fs.existsSync(path.join(CLIENT_DIR, rel));
  const indexPath = path.join(CLIENT_DIR, 'index.html');
  const indexExists = fs.existsSync(indexPath);
  const classesExists = checkFile('classes.js');
  const assetsExists = checkFile('assets.epk');
  const workersExists = checkFile('workers');
  let indexSizeBytes = 0;
  if (indexExists) {
    try {
      indexSizeBytes = fs.statSync(indexPath).size;
    } catch {
      indexSizeBytes = 0;
    }
  }
  return {
    ready: indexExists,
    files: {
      indexHtml: indexExists,
      classesJs: classesExists,
      assetsEpk: assetsExists,
      workers: workersExists,
      indexSizeBytes,
    },
  };
}

function clearClientFilesPreserveReadme(): void {
  if (!fs.existsSync(CLIENT_DIR)) {
    fs.mkdirSync(CLIENT_DIR, {recursive: true});
    return;
  }
  for (const entry of fs.readdirSync(CLIENT_DIR)) {
    if (entry === 'README.md') continue;
    const fullPath = path.join(CLIENT_DIR, entry);
    fs.rmSync(fullPath, {recursive: true, force: true});
  }
}

function findLargestHtmlInDir(dir: string): {path: string; size: number} | null {
  let best: {path: string; size: number} | null = null;
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findLargestHtmlInDir(full);
      if (nested && (!best || nested.size > best.size)) {
        best = nested;
      }
    } else if (entry.isFile() && /\.(html|htm)$/i.test(entry.name)) {
      const stat = fs.statSync(full);
      if (!best || stat.size > best.size) {
        best = {path: full, size: stat.size};
      }
    }
  }
  return best;
}

function pruneAndCountPresence(): number {
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  for (const [id, lastSeen] of activeSessions.entries()) {
    if (lastSeen < cutoff) {
      activeSessions.delete(id);
    }
  }
  return activeSessions.size;
}

function validateWsUrl(input: string): {valid: boolean; normalized?: string; error?: string} {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 256) {
    return {valid: false, error: 'WebSocket adresi 1 ile 256 karakter arasında olmalıdır.'};
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
      return {valid: false, error: 'Adres wss:// veya ws:// ile başlamalıdır.'};
    }
    if (!parsed.hostname) {
      return {valid: false, error: 'Geçerli bir sunucu alan adı veya IP adresi girin.'};
    }
    return {valid: true, normalized: trimmed};
  } catch {
    return {valid: false, error: 'Geçersiz WebSocket URL formatı.'};
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '32kb'}));

  // Health check endpoint for Render.com zero-downtime deploys
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ok: true});
  });

  // Prevent proxy caching of dynamic API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Public runtime configuration and live active player count
  app.get('/api/public-config', (req, res) => {
    const config = readConfig();
    const clientStatus = getClientFilesStatus();
    const activePlayers = pruneAndCountPresence();
    const showAdminEntry = !config.adminDeviceTokenHash || isAuthorizedDevice(req, config);
    res.json({
      wsUrl: config.wsUrl,
      serverName: config.serverName,
      motd: config.motd,
      activePlayers,
      clientReady: clientStatus.ready,
      clientFiles: clientStatus.files,
      showAdminEntry,
    });
  });

  // Heartbeat endpoint for tracking active players in the /play client
  app.post('/api/presence', (req, res) => {
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.trim() : '';
    if (!clientId || clientId.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(clientId)) {
      res.status(400).json({error: 'Geçersiz oturum kimliği.'});
      return;
    }
    activeSessions.set(clientId, Date.now());
    res.json({activePlayers: pruneAndCountPresence()});
  });

  app.delete('/api/presence/:clientId', (req, res) => {
    const {clientId} = req.params;
    if (clientId) {
      activeSessions.delete(clientId);
    }
    res.json({activePlayers: pruneAndCountPresence()});
  });

  // Admin auth status: checks password setup + whether panel is locked to a registered device
  app.get('/api/admin/status', (req, res) => {
    const config = readConfig();
    const envManaged = getEnvAdminPassword() !== null;
    const configured = envManaged || Boolean(config.adminPasswordHash && config.adminPasswordSalt);
    const deviceLocked = Boolean(config.adminDeviceTokenHash);
    const authorizedDevice = isAuthorizedDevice(req, config);
    res.json({configured, envManaged, deviceLocked, authorizedDevice});
  });

  // One-time bootstrap route when ADMIN_PASSWORD env var is unset and no password is claimed yet
  app.post('/api/admin/setup', (req, res) => {
    if (!verifyRequestOrigin(req)) {
      res.status(403).json({error: 'Geçersiz istek kaynağı.'});
      return;
    }
    if (getEnvAdminPassword() !== null) {
      res.status(403).json({error: 'Yönetici şifresi ortam değişkeni ile yönetiliyor.'});
      return;
    }
    const config = readConfig();
    if (config.adminDeviceTokenHash && !isAuthorizedDevice(req, config)) {
      res.status(403).json({error: 'Bu yönetim paneli başka bir cihaza kilitlidir.'});
      return;
    }
    if (config.adminPasswordHash && config.adminPasswordSalt) {
      res.status(409).json({error: 'Yönetici şifresi zaten oluşturulmuş.'});
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({error: 'Şifre en az 6 karakter olmalıdır.'});
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const deviceTokenHash = issueDeviceCookie(req, res);
    writeConfig({
      ...config,
      adminPasswordSalt: salt,
      adminPasswordHash: passwordHash,
      adminDeviceTokenHash: deviceTokenHash,
      updatedAt: new Date().toISOString(),
    });
    res.json({token: issueToken()});
  });

  // Admin password login route (locked to the registered device once claimed)
  app.post('/api/admin/login', (req, res) => {
    if (!verifyRequestOrigin(req)) {
      res.status(403).json({error: 'Geçersiz istek kaynağı.'});
      return;
    }
    const config = readConfig();
    if (config.adminDeviceTokenHash && !isAuthorizedDevice(req, config)) {
      res.status(403).json({error: 'Bu yönetim paneli yalnızca kayıtlı yönetici cihazından açılabilir.'});
      return;
    }
    const envManaged = getEnvAdminPassword() !== null;
    if (!envManaged && (!config.adminPasswordHash || !config.adminPasswordSalt)) {
      res.status(400).json({error: 'Önce yönetici şifresi oluşturulmalıdır.'});
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyPassword(password, config)) {
      res.status(401).json({error: 'Hatalı yönetici şifresi.'});
      return;
    }
    // Bind this device on first successful login if not yet bound
    if (!config.adminDeviceTokenHash) {
      const deviceTokenHash = issueDeviceCookie(req, res);
      writeConfig({
        ...config,
        adminDeviceTokenHash: deviceTokenHash,
        updatedAt: new Date().toISOString(),
      });
    }
    res.json({token: issueToken()});
  });

  // Protected admin dashboard details
  app.get('/api/admin/info', requireAdminAuth, (_req, res) => {
    const config = readConfig();
    const clientStatus = getClientFilesStatus();
    const activePlayers = pruneAndCountPresence();
    res.json({
      wsUrl: config.wsUrl,
      serverName: config.serverName,
      motd: config.motd,
      updatedAt: config.updatedAt,
      activePlayers,
      envManaged: getEnvAdminPassword() !== null,
      clientReady: clientStatus.ready,
      clientFiles: clientStatus.files,
    });
  });

  // Protected server settings update endpoint
  app.put('/api/admin/settings', requireAdminAuth, (req, res) => {
    const config = readConfig();
    const rawWsUrl = typeof req.body?.wsUrl === 'string' ? req.body.wsUrl : '';
    const rawServerName =
      typeof req.body?.serverName === 'string' ? req.body.serverName.trim() : config.serverName;
    const rawMotd = typeof req.body?.motd === 'string' ? req.body.motd.trim() : config.motd;

    const urlCheck = validateWsUrl(rawWsUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      res.status(400).json({error: urlCheck.error ?? 'Geçersiz WebSocket adresi.'});
      return;
    }
    if (rawServerName.length < 1 || rawServerName.length > 40) {
      res.status(400).json({error: 'Sunucu adı 1 ile 40 karakter arasında olmalıdır.'});
      return;
    }
    if (rawMotd.length > 120) {
      res.status(400).json({error: 'Açıklama metni en fazla 120 karakter olabilir.'});
      return;
    }

    const updated: PersistedConfig = {
      ...config,
      wsUrl: urlCheck.normalized,
      serverName: rawServerName,
      motd: rawMotd,
      updatedAt: new Date().toISOString(),
    };
    writeConfig(updated);

    res.json({
      wsUrl: updated.wsUrl,
      serverName: updated.serverName,
      motd: updated.motd,
      updatedAt: updated.updatedAt,
    });
  });

  // Ensure temp upload dir exists and configure multer (max 150 MB for Eaglercraft 26.2 zeus zip)
  ensureDataDir();
  if (!fs.existsSync(TMP_UPLOAD_DIR)) {
    fs.mkdirSync(TMP_UPLOAD_DIR, {recursive: true});
  }
  const uploadClientMiddleware = multer({
    dest: TMP_UPLOAD_DIR,
    limits: {
      fileSize: 150 * 1024 * 1024,
      files: 1,
    },
  }).single('clientFile');

  // Protected endpoint to upload and extract Eaglercraft .zip or single .html client into /client/
  app.post('/api/admin/upload-client', requireAdminAuth, (req, res) => {
    req.setTimeout(180000);
    uploadClientMiddleware(req, res, (uploadErr) => {
      if (uploadErr) {
        const message =
          uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'Dosya boyutu en fazla 150 MB olabilir.'
            : 'Dosya yüklenirken hata oluştu.';
        res.status(400).json({error: message});
        return;
      }

      const uploadedFile = req.file;
      if (!uploadedFile) {
        res.status(400).json({error: 'Lütfen bir .zip veya .html dosyası seçin.'});
        return;
      }

      try {
        const lowerName = uploadedFile.originalname.toLowerCase();
        const isZip = lowerName.endsWith('.zip');
        const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm');

        if (!isZip && !isHtml) {
          res.status(400).json({error: 'Yalnızca .zip veya .html dosyaları desteklenir.'});
          return;
        }

        if (isHtml) {
          clearClientFilesPreserveReadme();
          const targetIndex = path.join(CLIENT_DIR, 'index.html');
          fs.copyFileSync(uploadedFile.path, targetIndex);
          try {
            patchEaglercraftClientHtml(targetIndex, ROOT_DIR);
          } catch (patchErr) {
            console.warn('Client patch warning:', patchErr);
          }
          const clientStatus = getClientFilesStatus();
          res.json({
            ok: true,
            clientReady: clientStatus.ready,
            clientFiles: clientStatus.files,
          });
          return;
        }

        // Validate ZIP archive contents before extracting to prevent Zip Slip & zip bombs
        const zip = new AdmZip(uploadedFile.path);
        const entries = zip.getEntries();
        if (entries.length === 0) {
          res.status(400).json({error: 'Yüklenen ZIP dosyası boş.'});
          return;
        }
        if (entries.length > 500) {
          res.status(400).json({error: 'ZIP arşivi çok fazla dosya içeriyor.'});
          return;
        }

        const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;
        let totalUncompressed = 0;

        interface ValidatedEntry {
          entry: AdmZip.IZipEntry;
          segments: string[];
        }
        const validatedEntries: ValidatedEntry[] = [];

        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const normalized = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
          if (!normalized || normalized.includes('\0')) continue;
          if (normalized.startsWith('__MACOSX/') || normalized.endsWith('/.DS_Store')) continue;

          const segments = normalized.split('/').filter(Boolean);
          if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
            res.status(400).json({error: 'Güvenlik ihlali: Geçersiz arşiv yolu tespit edildi.'});
            return;
          }

          totalUncompressed += Math.max(0, entry.header.size || 0);
          if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
            res.status(400).json({error: 'Arşiv boyutu izin verilen sınırı aşıyor.'});
            return;
          }

          validatedEntries.push({entry, segments});
        }

        if (validatedEntries.length === 0) {
          res.status(400).json({error: 'ZIP arşivinde geçerli istemci dosyası bulunamadı.'});
          return;
        }

        // Strip single top-level wrapper directory if every file shares the same root folder
        const firstFolder = validatedEntries[0].segments.length > 1 ? validatedEntries[0].segments[0] : null;
        const hasCommonWrapper =
          firstFolder !== null &&
          validatedEntries.every((item) => item.segments.length > 1 && item.segments[0] === firstFolder);

        clearClientFilesPreserveReadme();

        for (const item of validatedEntries) {
          const relSegments = hasCommonWrapper ? item.segments.slice(1) : item.segments;
          if (relSegments.length === 0) continue;
          const relPath = relSegments.join('/');
          if (relPath === 'README.md') continue;

          const destPath = path.resolve(CLIENT_DIR, relPath);
          if (!destPath.startsWith(CLIENT_DIR + path.sep)) {
            res.status(400).json({error: 'Güvenlik ihlali: Hedef dizin dışına yazım engellendi.'});
            return;
          }

          fs.mkdirSync(path.dirname(destPath), {recursive: true});
          fs.writeFileSync(destPath, item.entry.getData());
        }

        // If the zip held a self-contained HTML with a custom name (e.g. 26.2 zeus), promote it to /client/index.html
        const indexPath = path.join(CLIENT_DIR, 'index.html');
        if (!fs.existsSync(indexPath)) {
          const largestHtml = findLargestHtmlInDir(CLIENT_DIR);
          if (largestHtml) {
            if (path.dirname(largestHtml.path) === CLIENT_DIR) {
              fs.renameSync(largestHtml.path, indexPath);
            } else {
              fs.copyFileSync(largestHtml.path, indexPath);
            }
          }
        }

        const clientStatus = getClientFilesStatus();
        if (!clientStatus.ready) {
          res.status(400).json({
            error: 'ZIP içinde çalıştırılabilir bir .html istemci dosyası bulunamadı.',
          });
          return;
        }

        try {
          patchEaglercraftClientHtml(indexPath, ROOT_DIR);
        } catch (patchErr) {
          console.warn('Client patch warning:', patchErr);
        }

        res.json({
          ok: true,
          clientReady: clientStatus.ready,
          clientFiles: clientStatus.files,
        });
      } catch (err) {
        console.error('Client upload error:', err);
        res.status(400).json({error: 'ZIP dosyası işlenemedi. Geçerli bir arşiv yükleyin.'});
      } finally {
        if (uploadedFile.path && fs.existsSync(uploadedFile.path)) {
          try {
            fs.unlinkSync(uploadedFile.path);
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    });
  });

  // Protected endpoint to download the patched /client/index.html for committing into GitHub client/
  app.get('/api/admin/download-client', requireAdminAuth, (_req, res, next) => {
    const indexPath = path.join(CLIENT_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
      res.status(404).json({error: 'İndirilecek istemci dosyası bulunamadı.'});
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="index.html"');
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(indexPath).on('error', (err) => next(err)).pipe(res);
  });

  // Serve Eaglercraft /client/index.html with server WebSocket address and mobile WebGL stability guard
  app.get(['/client', '/client/', '/client/index.html'], (req, res, next) => {
    const indexPath = path.join(CLIENT_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
      res.status(404).send('Eaglercraft client files not found in /client/.');
      return;
    }
    if (req.path === '/client') {
      res.redirect('/client/index.html');
      return;
    }
    try {
      const config = readConfig();
      const preProfileScript = `<script>
(function(){
  var ua = navigator.userAgent || '';
  var isCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var isMobile = /(Android|iPhone|iPad|iPod|Mobi)/i.test(ua) || isCoarse;
  window.__ZEFIRCRAFT_MOBILE__ = isMobile;
  if (isMobile) {
    // Ensure direct /client/index.html mobile visits also get mobile-low + gpu=weak
    try {
      if (window.history && typeof window.history.replaceState === 'function') {
        var curUrl = new URL(window.location.href);
        var urlChanged = false;
        if (!curUrl.searchParams.has('device')) {
          curUrl.searchParams.set('device', 'mobile-low');
          urlChanged = true;
        }
        if (!curUrl.searchParams.has('gpu')) {
          curUrl.searchParams.set('gpu', 'weak');
          urlChanged = true;
        }
        if (urlChanged) {
          window.history.replaceState(null, '', curUrl.toString());
        }
      }
    } catch (e) {}
    // Clamp devicePixelRatio to 1 on mobile to prevent oversized Main/Depth WebGL framebuffers
    try {
      Object.defineProperty(window, 'devicePixelRatio', {
        get: function () { return 1; },
        configurable: true
      });
    } catch (e) {}
    // Tune WebGL context attributes and intercept context loss on mobile GPUs
    try {
      var origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') {
          var nextAttrs = Object.assign({}, attrs || {}, {
            antialias: false,
            preserveDrawingBuffer: false,
            powerPreference: 'default'
          });
          var ctx = origGetContext.call(this, type, nextAttrs) || origGetContext.call(this, type, attrs);
          if (this && !this.__zefircraftCtxHooked) {
            this.__zefircraftCtxHooked = true;
            this.addEventListener('webglcontextlost', function (ev) {
              try { ev.preventDefault(); } catch (err) {}
              try {
                if (window.parent && window.parent !== window) {
                  window.parent.postMessage({ type: 'zefircraft:webglcontextlost' }, window.location.origin);
                }
              } catch (err) {}
            }, false);
          }
          return ctx;
        }
        return origGetContext.apply(this, arguments);
      };
    } catch (e) {}
  }
})();
</script>`;
      const postOptsScript = `<script>
(function(){
  var cfg = ${JSON.stringify({addr: config.wsUrl, name: config.serverName})};
  window.__ZEFIRCRAFT_SERVER__ = cfg;
  try {
    // One-time migration so browsers that cached en_us options pick up Turkish on launch
    if (window.localStorage && !window.localStorage.getItem('zefircraft_tr_v1')) {
      window.localStorage.removeItem('_eaglercraftX.g');
      window.localStorage.setItem('zefircraft_tr_v1', '1');
    }
  } catch (e) {}
  var opts = window.eaglercraftXOpts;
  if (opts && typeof opts === 'object') {
    opts.servers = [{ addr: cfg.addr, name: cfg.name }];
    opts.lang = 'tr_tr';
    if (window.__ZEFIRCRAFT_MOBILE__ || (window.__eaglerDeviceProfile && window.__eaglerDeviceProfile.mobile)) {
      // Reduce mobile GPU/Wasm memory pressure to avoid GpuOutOfMemoryException
      opts.meshWorkers = false;
      opts.allowVoiceClient = false;
      opts.useWebGLExt = false;
      opts.finishOnSwap = false;
    }
  }
  var rotateEl = document.getElementById('rotate_device');
  if (rotateEl) {
    rotateEl.innerHTML = '<div class="phone" aria-hidden="true"></div><div><strong>Ekranı Yatay Çevirin</strong>ZefirCraft telefonlarda yatay modda çalışır.</div>';
  }
})();
</script>`;

      const stat = fs.statSync(indexPath);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');

      // For large self-contained builds (e.g. 74 MB 26.2 zeus), read only the tail and stream the rest
      if (stat.size > 4 * 1024 * 1024) {
        const tailLen = Math.min(256 * 1024, stat.size);
        const tailStart = stat.size - tailLen;
        const fd = fs.openSync(indexPath, 'r');
        const tailBuf = Buffer.alloc(tailLen);
        try {
          fs.readSync(fd, tailBuf, 0, tailLen, tailStart);
        } finally {
          fs.closeSync(fd);
        }

        const profMarker = Buffer.from('<script type="text/javascript" id="eagler-device-profile">');
        const profByteIdx = tailBuf.lastIndexOf(profMarker);
        const bodyMarker = Buffer.from('</body>');
        const bodyByteIdx = tailBuf.lastIndexOf(bodyMarker);

        const spliceByteIdx = profByteIdx !== -1 ? profByteIdx : bodyByteIdx;
        if (spliceByteIdx !== -1) {
          const cutOffset = tailStart + spliceByteIdx;
          let modifiedTail = tailBuf.slice(spliceByteIdx).toString('utf8');
          if (profByteIdx !== -1) {
            modifiedTail = `${preProfileScript}\n${modifiedTail}`;
          }
          if (modifiedTail.includes('</body>')) {
            modifiedTail = modifiedTail.replace('</body>', `${postOptsScript}\n</body>`);
          } else {
            modifiedTail = `${modifiedTail}\n${postOptsScript}`;
          }
          const stream = fs.createReadStream(indexPath, {start: 0, end: cutOffset - 1});
          stream.on('error', (err) => next(err));
          stream.on('end', () => {
            res.write(modifiedTail);
            res.end();
          });
          stream.pipe(res, {end: false});
          return;
        }
        fs.createReadStream(indexPath).on('error', (err) => next(err)).pipe(res);
        return;
      }

      let html = fs.readFileSync(indexPath, 'utf8');
      if (html.includes('<script type="text/javascript" id="eagler-device-profile">')) {
        html = html.replace(
          '<script type="text/javascript" id="eagler-device-profile">',
          `${preProfileScript}\n<script type="text/javascript" id="eagler-device-profile">`,
        );
      } else if (html.includes('</head>')) {
        html = html.replace('</head>', `${preProfileScript}\n</head>`);
      }
      html = html.includes('</body>')
        ? html.replace('</body>', `${postOptsScript}\n</body>`)
        : `${html}\n${postOptsScript}`;
      res.send(html);
    } catch (err) {
      next(err);
    }
  });

  // Serve remaining static Eaglercraft assets (classes.js, assets.epk, workers/*)
  if (fs.existsSync(CLIENT_DIR)) {
    app.use('/client', express.static(CLIENT_DIR));
  }

  // Return proper 404s for missing API or /client sub-resources instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'Not found'});
  });
  app.use('/client', (_req, res) => {
    res.status(404).send('Not found');
  });

  if (!IS_PROD) {
    // Mount Vite dev middleware in development mode
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve built static assets in production
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
