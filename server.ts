import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ENV_SELLER_PASSCODE = (process.env.SELLER_PASSCODE || '').trim();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SCREENSHOT_CHARS = 220000;
const SCREENSHOT_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const NTFY_TOPIC_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const ENV_NTFY_TOPIC = (process.env.NTFY_TOPIC || '').trim();

const customDataDir = (process.env.DATA_DIR || '').trim();
const dataDir = customDataDir ? path.resolve(customDataDir) : path.resolve(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.resolve(dataDir, 'robuxplus.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS store_config (
    id TEXT PRIMARY KEY,
    store_name TEXT NOT NULL,
    rate_per_1k REAL NOT NULL,
    currency_symbol TEXT NOT NULL,
    php_per_usd REAL NOT NULL,
    available_stock INTEGER NOT NULL,
    min_order INTEGER NOT NULL,
    max_order INTEGER NOT NULL,
    contact_handle TEXT NOT NULL,
    gcash_number TEXT NOT NULL,
    gcash_name TEXT NOT NULL,
    binance_id TEXT NOT NULL,
    binance_note TEXT NOT NULL,
    seller_pin_hash TEXT,
    ntfy_topic TEXT DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    roblox_username TEXT NOT NULL,
    note TEXT NOT NULL,
    desired_robux INTEGER NOT NULL,
    total_price REAL NOT NULL,
    currency_symbol TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_target TEXT NOT NULL,
    buyer_contact TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    roblox_username TEXT NOT NULL,
    buyer_contact TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    amount_label TEXT NOT NULL,
    message TEXT NOT NULL,
    screenshot_data TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    order_id TEXT NOT NULL DEFAULT '',
    sender_role TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

db.prepare(
  `INSERT OR IGNORE INTO store_config (
    id, store_name, rate_per_1k, currency_symbol, php_per_usd,
    available_stock, min_order, max_order, contact_handle,
    gcash_number, gcash_name, binance_id, binance_note,
    seller_pin_hash, ntfy_topic, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(
  'main',
  'RobuxPlus',
  500,
  '₱',
  58,
  25000,
  100,
  100000,
  'FB: facebook.com/yourprofile',
  '0917-000-0000',
  'Juan D.',
  '0x0000000000000000000000000000000000000000',
  'BNB or USDT (BEP20 / BSC Network Only)',
  null,
  '',
  new Date().toISOString()
);

const storeColumns = db
  .prepare('PRAGMA table_info(store_config)')
  .all() as Array<{ name: string }>;
if (!storeColumns.some((col) => col.name === 'ntfy_topic')) {
  db.exec("ALTER TABLE store_config ADD COLUMN ntfy_topic TEXT DEFAULT ''");
}
if (!storeColumns.some((col) => col.name === 'is_online')) {
  db.exec('ALTER TABLE store_config ADD COLUMN is_online INTEGER DEFAULT 1');
}
if (!storeColumns.some((col) => col.name === 'offline_message')) {
  db.exec("ALTER TABLE store_config ADD COLUMN offline_message TEXT DEFAULT ''");
}

type StoreRow = {
  id: string;
  store_name: string;
  rate_per_1k: number;
  currency_symbol: string;
  php_per_usd: number;
  available_stock: number;
  min_order: number;
  max_order: number;
  contact_handle: string;
  gcash_number: string;
  gcash_name: string;
  binance_id: string;
  binance_note: string;
  seller_pin_hash: string | null;
  ntfy_topic: string | null;
  is_online?: number | null;
  offline_message?: string | null;
  updated_at: string;
};

type OrderRow = {
  id: string;
  roblox_username: string;
  note: string;
  desired_robux: number;
  total_price: number;
  currency_symbol: string;
  payment_method: string;
  payment_target: string;
  buyer_contact: string;
  status: string;
  created_at: string;
};

type ReceiptRow = {
  id: string;
  order_id: string;
  roblox_username: string;
  buyer_contact: string;
  payment_method: string;
  amount_label: string;
  message: string;
  screenshot_data: string | null;
  created_at: string;
};

type MessageRow = {
  id: string;
  thread_id: string;
  sender_name: string;
  order_id: string;
  sender_role: string;
  message: string;
  created_at: string;
};

function toMessageDto(row: MessageRow) {
  return {
    id: row.id,
    threadId: row.thread_id,
    senderName: row.sender_name,
    orderId: row.order_id || '',
    senderRole: row.sender_role === 'seller' ? 'seller' : 'buyer',
    message: row.message,
    createdAt: row.created_at,
  };
}

function getStoreRow(): StoreRow {
  const row = db
    .prepare('SELECT * FROM store_config WHERE id = ?')
    .get('main') as StoreRow | undefined;
  if (!row) {
    throw new Error('Store configuration row missing');
  }
  return row;
}

function toPublicStore(row: StoreRow) {
  return {
    storeName: row.store_name,
    ratePer1k: Number(row.rate_per_1k),
    currencySymbol: row.currency_symbol === '$' ? '$' : '₱',
    phpPerUsd: Number(row.php_per_usd),
    availableStock: Number(row.available_stock),
    minOrder: Number(row.min_order),
    maxOrder: Number(row.max_order),
    contactHandle: row.contact_handle,
    gcashNumber: row.gcash_number,
    gcashName: row.gcash_name,
    binanceId: row.binance_id,
    binanceNote: row.binance_note,
    isOnline:
      row.is_online === undefined || row.is_online === null ? true : Boolean(row.is_online),
    offlineMessage: row.offline_message || '',
  };
}

function toOrderDto(row: OrderRow) {
  return {
    id: row.id,
    createdAt: row.created_at,
    robloxUsername: row.roblox_username,
    note: row.note,
    desiredRobux: Number(row.desired_robux),
    totalPrice: Number(row.total_price),
    currencySymbol: row.currency_symbol === '$' ? '$' : '₱',
    paymentMethod: row.payment_method === 'Binance' ? 'Binance' : 'GCash',
    paymentTarget: row.payment_target,
    buyerContact: row.buyer_contact,
    status:
      row.status === 'Delivered' || row.status === 'Cancelled' ? row.status : 'Pending',
  };
}

function toReceiptDto(row: ReceiptRow) {
  return {
    id: row.id,
    orderId: row.order_id,
    robloxUsername: row.roblox_username,
    buyerContact: row.buyer_contact,
    paymentMethod: row.payment_method === 'Binance' ? 'Binance' : 'GCash',
    amountLabel: row.amount_label,
    message: row.message,
    screenshotData: row.screenshot_data || undefined,
    createdAt: row.created_at,
  };
}

function getActiveNtfyTopic(row: StoreRow): string {
  if (ENV_NTFY_TOPIC && NTFY_TOPIC_REGEX.test(ENV_NTFY_TOPIC)) {
    return ENV_NTFY_TOPIC;
  }
  const saved = (row.ntfy_topic || '').trim();
  return NTFY_TOPIC_REGEX.test(saved) ? saved : '';
}

async function sendPhoneNotification(
  topic: string,
  title: string,
  message: string
): Promise<{ ok: boolean; error?: string }> {
  if (!NTFY_TOPIC_REGEX.test(topic)) {
    return { ok: false, error: 'Invalid or missing phone notification topic.' };
  }

  const appUrl = (process.env.APP_URL || '').trim();
  const payload: Record<string, unknown> = {
    topic,
    title: title.slice(0, 120),
    message: message.slice(0, 500),
    priority: 4,
    tags: ['moneybag'],
  };
  if (/^https?:\/\//.test(appUrl)) {
    payload.click = appUrl;
  }

  try {
    const response = await fetch('https://ntfy.sh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return { ok: false, error: `Notification service returned ${response.status}.` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not reach notification service.',
    };
  }
}

function calculatePricePhp(desiredRobux: number, ratePer1k: number): number {
  return Number(((desiredRobux / 1000) * ratePer1k).toFixed(2));
}

function calculateUsdFromPhp(phpAmount: number, phpPerUsd: number): number {
  const safeRate = phpPerUsd > 0 ? phpPerUsd : 58;
  return Number((phpAmount / safeRate).toFixed(2));
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(passcode, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function getAuthGeneration(row: StoreRow): string {
  if (ENV_SELLER_PASSCODE) {
    return crypto.createHash('sha256').update(ENV_SELLER_PASSCODE).digest('hex').slice(0, 12);
  }
  return (row.seller_pin_hash || 'none').slice(0, 12);
}

function createSellerToken(row: StoreRow): string {
  const payload = {
    role: 'seller',
    exp: Date.now() + SESSION_TTL_MS,
    gen: getAuthGeneration(row),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySellerToken(token: string, row: StoreRow): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
      gen?: string;
    };
    if (parsed.role !== 'seller') return false;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return false;
    if (parsed.gen !== getAuthGeneration(row)) return false;
    return true;
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function requireSeller(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Seller sign-in required.' });
    return;
  }
  const row = getStoreRow();
  if (!verifySellerToken(token, row)) {
    res.status(401).json({ error: 'Seller session expired or invalid.' });
    return;
  }
  next();
}

const app = express();
app.use(express.json({ limit: '512kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/store', (_req, res) => {
  const row = getStoreRow();
  res.json(toPublicStore(row));
});

// Roblox Avatar & Username lookup proxy endpoint
// Supports lookup by exact username or display name
app.get('/api/roblox/user/:query', async (req, res) => {
  const rawQuery = String(req.params.query || '').trim();
  if (!rawQuery || rawQuery.length > 30) {
    res.status(400).json({ error: 'Invalid username query.' });
    return;
  }

  try {
    interface RobloxUserRecord {
      id: number;
      username: string;
      displayName: string;
      hasVerifiedBadge: boolean;
      avatarUrl?: string;
    }

    const records: RobloxUserRecord[] = [];
    const seenIds = new Set<number>();

    // 1. Search Roblox users by keyword (searches both username & display name)
    const searchRes = await fetch(
      `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(rawQuery)}&limit=10`,
      { signal: AbortSignal.timeout(4000) }
    );

    if (searchRes.ok) {
      const searchData = (await searchRes.json()) as {
        data?: Array<{ id: number; name: string; displayName: string; hasVerifiedBadge?: boolean }>;
      };
      for (const item of searchData.data || []) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          records.push({
            id: item.id,
            username: item.name,
            displayName: item.displayName,
            hasVerifiedBadge: Boolean(item.hasVerifiedBadge),
          });
        }
      }
    }

    // 2. Also check exact username lookup endpoint to guarantee exact matches are found
    if (!records.some((r) => r.username.toLowerCase() === rawQuery.toLowerCase())) {
      try {
        const usernameRes = await fetch('https://users.roblox.com/v1/usernames/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernames: [rawQuery] }),
          signal: AbortSignal.timeout(3000),
        });
        if (usernameRes.ok) {
          const usernameData = (await usernameRes.json()) as {
            data?: Array<{ id: number; name: string; displayName: string; hasVerifiedBadge?: boolean }>;
          };
          for (const item of usernameData.data || []) {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              records.unshift({
                id: item.id,
                username: item.name,
                displayName: item.displayName,
                hasVerifiedBadge: Boolean(item.hasVerifiedBadge),
              });
            }
          }
        }
      } catch {
        // ignore username fallback error
      }
    }

    if (records.length === 0) {
      res.status(404).json({ error: `No Roblox player found matching "${rawQuery}".` });
      return;
    }

    // 3. Batch fetch 3D Avatar headshot thumbnails for all matching players
    const userIds = records.map((r) => r.id).slice(0, 10);
    try {
      const thumbRes = await fetch(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userIds.join(',')}&size=150x150&format=Png&isCircular=false`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (thumbRes.ok) {
        const thumbData = (await thumbRes.json()) as {
          data?: Array<{ targetId: number; imageUrl?: string; state?: string }>;
        };
        const thumbMap = new Map<number, string>();
        for (const t of thumbData.data || []) {
          if (t.imageUrl) {
            thumbMap.set(t.targetId, t.imageUrl);
          }
        }
        for (const rec of records) {
          rec.avatarUrl = thumbMap.get(rec.id) || '';
        }
      }
    } catch {
      // avatars optional fallback
    }

    // Identify exact username match
    const exactMatch =
      records.find((r) => r.username.toLowerCase() === rawQuery.toLowerCase()) ||
      (records.length === 1 ? records[0] : null);

    res.json({
      query: rawQuery,
      exactMatch,
      matches: records.slice(0, 10),
    });
  } catch (err) {
    console.error('Roblox user lookup error:', err);
    res.status(502).json({ error: 'Could not fetch Roblox user data from Roblox API.' });
  }
});

app.get('/api/seller/auth/status', (req, res) => {
  const row = getStoreRow();
  const token = extractBearerToken(req);
  const authenticated = token ? verifySellerToken(token, row) : false;
  res.json({
    envConfigured: Boolean(ENV_SELLER_PASSCODE),
    hasPasscode: Boolean(ENV_SELLER_PASSCODE || row.seller_pin_hash),
    authenticated,
  });
});

app.post('/api/seller/auth/setup', (req, res) => {
  if (ENV_SELLER_PASSCODE) {
    res.status(403).json({
      error: 'Seller password is already configured via environment secrets.',
    });
    return;
  }

  const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (rawPasscode.length < 4 || rawPasscode.length > 64) {
    res.status(400).json({ error: 'Choose a seller password between 4 and 64 characters.' });
    return;
  }

  const hash = hashPasscode(rawPasscode);
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db
      .prepare(
        'UPDATE store_config SET seller_pin_hash = ?, updated_at = ? WHERE id = ? AND seller_pin_hash IS NULL'
      )
      .run(hash, now, 'main');

    if (Number(result.changes) !== 1) {
      db.exec('ROLLBACK');
      res.status(403).json({ error: 'Seller password has already been claimed.' });
      return;
    }

    const updatedRow = getStoreRow();
    db.exec('COMMIT');
    const token = createSellerToken(updatedRow);
    res.json({ token });
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    console.error('Setup error:', error);
    res.status(500).json({ error: 'Could not save seller password.' });
  }
});

app.post('/api/seller/auth/login', (req, res) => {
  const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!rawPasscode || rawPasscode.length > 64) {
    res.status(400).json({ error: 'Enter your seller password.' });
    return;
  }

  const row = getStoreRow();
  let valid = false;

  if (ENV_SELLER_PASSCODE) {
    valid = timingSafeStringEqual(rawPasscode, ENV_SELLER_PASSCODE);
  } else if (row.seller_pin_hash) {
    valid = verifyPasscodeHash(rawPasscode, row.seller_pin_hash);
  } else {
    res.status(400).json({ error: 'Set your seller password first.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Incorrect seller password.' });
    return;
  }

  const token = createSellerToken(row);
  res.json({ token });
});

// Auto-cancel Pending orders older than 15 minutes.
// NOTE: Since stock is only deducted upon seller marking "Delivered",
// cancelling an unpaid Pending order does NOT alter available stock!
function cleanupExpiredOrders() {
  try {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const expired = db
      .prepare("SELECT id FROM orders WHERE status = 'Pending' AND created_at < ?")
      .all(cutoff) as Array<{ id: string }>;

    if (expired.length === 0) return;

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const ord of expired) {
        db.prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?").run(ord.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Cleanup expired orders tx error:', err);
    }
  } catch (err) {
    console.error('Cleanup expired orders error:', err);
  }
}

setInterval(cleanupExpiredOrders, 60000);

// Buyer submits new order
// CRITICAL RULE: Stock is NOT deducted when placing order. Stock is deducted ONLY after seller marks Delivered!
app.post('/api/orders', (req, res) => {
  cleanupExpiredOrders();

  const robloxUsername =
    typeof req.body?.robloxUsername === 'string' ? req.body.robloxUsername.trim() : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  const desiredRobux = Number(req.body?.desiredRobux);
  const paymentMethod = req.body?.paymentMethod === 'Binance' ? 'Binance' : 'GCash';
  const buyerCurrency = req.body?.buyerCurrency === 'USD' ? 'USD' : 'PHP';

  if (robloxUsername.length < 3 || robloxUsername.length > 30) {
    res.status(400).json({ error: 'Roblox username must be 3–30 characters.' });
    return;
  }
  if (!Number.isFinite(desiredRobux) || desiredRobux <= 0) {
    res.status(400).json({ error: 'Enter a valid Robux amount.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const store = getStoreRow();
    const liveStock = Number(store.available_stock);
    const minOrder = Number(store.min_order);
    const maxOrder = Number(store.max_order);

    if (desiredRobux < minOrder) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: `Minimum order is ${minOrder.toLocaleString('en-US')} R$.` });
      return;
    }
    if (desiredRobux > maxOrder) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: `Maximum order is ${maxOrder.toLocaleString('en-US')} R$.` });
      return;
    }
    if (desiredRobux > liveStock) {
      db.exec('ROLLBACK');
      res.status(400).json({
        error: `Not enough stock. Only ${liveStock.toLocaleString('en-US')} R$ available.`,
      });
      return;
    }

    const orderId = `RP-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const createdAt = new Date().toISOString();

    const totalPhp = calculatePricePhp(desiredRobux, Number(store.rate_per_1k));
    const totalUsd = calculateUsdFromPhp(totalPhp, Number(store.php_per_usd));
    const activeTotal = buyerCurrency === 'USD' ? totalUsd : totalPhp;
    const activeSymbol = buyerCurrency === 'USD' ? '$' : '₱';

    const paymentTarget =
      paymentMethod === 'GCash'
        ? `${store.gcash_number}${store.gcash_name ? ` (${store.gcash_name})` : ''}`.slice(0, 120)
        : store.binance_id.slice(0, 120);

    // Stock remains untouched when placing an order!
    db.prepare(
      `INSERT INTO orders (
        id, roblox_username, note, desired_robux, total_price,
        currency_symbol, payment_method, payment_target, buyer_contact,
        status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      robloxUsername,
      note,
      desiredRobux,
      activeTotal,
      activeSymbol,
      paymentMethod,
      paymentTarget,
      '',
      'Pending',
      createdAt
    );

    db.exec('COMMIT');

    const notifyTopic = getActiveNtfyTopic(store);
    if (notifyTopic) {
      const methodLabel = paymentMethod === 'Binance' ? 'BEP20' : 'GCash';
      void sendPhoneNotification(
        notifyTopic,
        `New Robux Order: ${desiredRobux.toLocaleString('en-US')} R$`,
        `${robloxUsername} placed order ${orderId} (${activeSymbol}${activeTotal.toFixed(2)} via ${methodLabel}). 15-minute payment window started.`
      );
    }

    res.status(201).json({
      order: {
        id: orderId,
        createdAt,
        robloxUsername,
        note,
        desiredRobux,
        totalPrice: activeTotal,
        currencySymbol: activeSymbol,
        paymentMethod,
        paymentTarget,
        buyerContact: '',
        status: 'Pending',
      },
      availableStock: liveStock,
    });
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Could not save order. Please try again.' });
  }
});

app.get('/api/orders/:id/status', (req, res) => {
  cleanupExpiredOrders();

  const orderId = String(req.params.id || '').trim();
  if (!ID_REGEX.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  const row = db
    .prepare(
      'SELECT id, desired_robux, total_price, currency_symbol, payment_method, status, created_at FROM orders WHERE id = ?'
    )
    .get(orderId) as
    | {
        id: string;
        desired_robux: number;
        total_price: number;
        currency_symbol: string;
        payment_method: string;
        status: string;
        created_at: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: `Order ${orderId} was not found.` });
    return;
  }

  res.json({
    id: row.id,
    desiredRobux: Number(row.desired_robux),
    totalPrice: Number(row.total_price),
    currencySymbol: row.currency_symbol === '$' ? '$' : '₱',
    paymentMethod: row.payment_method === 'Binance' ? 'Binance' : 'GCash',
    status:
      row.status === 'Delivered' || row.status === 'Cancelled' ? row.status : 'Pending',
    createdAt: row.created_at,
  });
});

// Buyer submits payment proof / receipt
// Stock is NOT deducted here; seller reviews receipt and marks Delivered to deduct stock!
app.post('/api/receipts', (req, res) => {
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
  const robloxUsername =
    typeof req.body?.robloxUsername === 'string' ? req.body.robloxUsername.trim() : '';
  const paymentMethod = req.body?.paymentMethod === 'Binance' ? 'Binance' : 'GCash';
  const amountLabel =
    typeof req.body?.amountLabel === 'string' ? req.body.amountLabel.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const rawScreenshot =
    typeof req.body?.screenshotData === 'string' ? req.body.screenshotData.trim() : '';

  if (!ID_REGEX.test(orderId)) {
    res.status(400).json({ error: 'Enter a valid Order ID (e.g. RP-1234-ABCD).' });
    return;
  }
  if (robloxUsername.length < 1 || robloxUsername.length > 30) {
    res.status(400).json({ error: 'Enter your Roblox username (1–30 characters).' });
    return;
  }
  if (amountLabel.length < 1 || amountLabel.length > 60) {
    res.status(400).json({ error: 'Enter the amount you paid (e.g. ₱250 or $4.31 USDT).' });
    return;
  }
  if (message.length < 1 || message.length > 500) {
    res.status(400).json({ error: 'Enter your Reference No., BEP20 TxID, or payment message.' });
    return;
  }

  let screenshotData: string | null = null;
  if (rawScreenshot) {
    if (
      rawScreenshot.length > MAX_SCREENSHOT_CHARS ||
      !SCREENSHOT_DATA_URL_REGEX.test(rawScreenshot)
    ) {
      res.status(400).json({
        error: 'Invalid or oversized receipt image. Upload a JPG, PNG, or WEBP screenshot.',
      });
      return;
    }
    screenshotData = rawScreenshot;
  }

  const order = db
    .prepare('SELECT id, desired_robux, status FROM orders WHERE id = ?')
    .get(orderId) as { id: string; desired_robux: number; status: string } | undefined;

  if (!order) {
    res.status(404).json({ error: `Order ${orderId} was not found.` });
    return;
  }
  if (order.status !== 'Pending') {
    res.status(400).json({ error: `Order ${orderId} is already marked ${order.status}.` });
    return;
  }

  const receiptId = `RCP-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const createdAt = new Date().toISOString();

  try {
    db.prepare(
      `INSERT INTO receipts (
        id, order_id, roblox_username, buyer_contact, payment_method,
        amount_label, message, screenshot_data, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      receiptId,
      orderId,
      robloxUsername.slice(0, 30),
      '',
      paymentMethod,
      amountLabel.slice(0, 60),
      message.slice(0, 500),
      screenshotData,
      createdAt
    );

    const storeRow = getStoreRow();
    const notifyTopic = getActiveNtfyTopic(storeRow);
    if (notifyTopic) {
      const methodLabel = paymentMethod === 'Binance' ? 'BEP20' : 'GCash';
      void sendPhoneNotification(
        notifyTopic,
        `Payment Proof Received: ${orderId}`,
        `${robloxUsername} uploaded proof for ${amountLabel} via ${methodLabel}. Check receipts & mark Delivered to deduct stock!`
      );
    }

    res.status(201).json({ id: receiptId });
  } catch (error) {
    console.error('Submit receipt error:', error);
    res.status(500).json({ error: 'Could not submit payment proof. Please try again.' });
  }
});

// ==================== SELLER PROTECTED ENDPOINTS ====================

app.get('/api/seller/store', requireSeller, (_req, res) => {
  const row = getStoreRow();
  res.json({
    ...toPublicStore(row),
    sellerPinConfigured: Boolean(row.seller_pin_hash || ENV_SELLER_PASSCODE),
  });
});

app.put('/api/seller/store', requireSeller, (req, res) => {
  const storeName =
    typeof req.body?.storeName === 'string' ? req.body.storeName.trim() : '';
  const ratePer1k = Number(req.body?.ratePer1k);
  const currencySymbol = req.body?.currencySymbol === '$' ? '$' : '₱';
  const phpPerUsd = Number(req.body?.phpPerUsd);
  const availableStock = Math.max(0, Math.floor(Number(req.body?.availableStock) || 0));
  const minOrder = Math.max(1, Math.floor(Number(req.body?.minOrder) || 100));
  const maxOrder = Math.max(minOrder, Math.floor(Number(req.body?.maxOrder) || 100000));
  const contactHandle =
    typeof req.body?.contactHandle === 'string' ? req.body.contactHandle.trim() : '';
  const gcashNumber =
    typeof req.body?.gcashNumber === 'string' ? req.body.gcashNumber.trim() : '';
  const gcashName =
    typeof req.body?.gcashName === 'string' ? req.body.gcashName.trim() : '';
  const binanceId =
    typeof req.body?.binanceId === 'string' ? req.body.binanceId.trim() : '';
  const binanceNote =
    typeof req.body?.binanceNote === 'string' ? req.body.binanceNote.trim() : '';
  const isOnline = req.body?.isOnline === undefined ? 1 : req.body?.isOnline ? 1 : 0;
  const offlineMessage =
    typeof req.body?.offlineMessage === 'string' ? req.body.offlineMessage.trim() : '';

  if (!storeName || storeName.length > 50) {
    res.status(400).json({ error: 'Store name must be between 1 and 50 characters.' });
    return;
  }
  if (!Number.isFinite(ratePer1k) || ratePer1k <= 0) {
    res.status(400).json({ error: 'Enter a valid rate per 1,000 Robux.' });
    return;
  }
  if (!Number.isFinite(phpPerUsd) || phpPerUsd <= 0) {
    res.status(400).json({ error: 'Enter a valid PHP per USD exchange rate.' });
    return;
  }

  const updatedAt = new Date().toISOString();

  db.prepare(
    `UPDATE store_config SET
      store_name = ?,
      rate_per_1k = ?,
      currency_symbol = ?,
      php_per_usd = ?,
      available_stock = ?,
      min_order = ?,
      max_order = ?,
      contact_handle = ?,
      gcash_number = ?,
      gcash_name = ?,
      binance_id = ?,
      binance_note = ?,
      is_online = ?,
      offline_message = ?,
      updated_at = ?
    WHERE id = ?`
  ).run(
    storeName,
    ratePer1k,
    currencySymbol,
    phpPerUsd,
    availableStock,
    minOrder,
    maxOrder,
    contactHandle.slice(0, 100),
    gcashNumber.slice(0, 50),
    gcashName.slice(0, 60),
    binanceId.slice(0, 120),
    binanceNote.slice(0, 120),
    isOnline,
    offlineMessage.slice(0, 200),
    updatedAt,
    'main'
  );

  const updatedRow = getStoreRow();
  res.json(toPublicStore(updatedRow));
});

// Quick toggle shop status between Online & Offline
app.patch('/api/seller/store/status', requireSeller, (req, res) => {
  const isOnline = req.body?.isOnline ? 1 : 0;
  const rawOfflineMessage =
    typeof req.body?.offlineMessage === 'string' ? req.body.offlineMessage.trim() : null;

  const now = new Date().toISOString();
  if (rawOfflineMessage !== null) {
    db.prepare(
      'UPDATE store_config SET is_online = ?, offline_message = ?, updated_at = ? WHERE id = ?'
    ).run(isOnline, rawOfflineMessage.slice(0, 200), now, 'main');
  } else {
    db.prepare('UPDATE store_config SET is_online = ?, updated_at = ? WHERE id = ?').run(
      isOnline,
      now,
      'main'
    );
  }

  const updatedRow = getStoreRow();
  res.json(toPublicStore(updatedRow));
});

app.get('/api/seller/orders', requireSeller, (_req, res) => {
  cleanupExpiredOrders();
  const rows = db
    .prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200')
    .all() as OrderRow[];
  res.json({ orders: rows.map(toOrderDto) });
});

// Update order status:
// CRITICAL: Stock is deducted ONLY when status becomes 'Delivered'!
// If previously Delivered and now cancelled/reverted, stock is restored.
// If was Pending and cancelled, stock was never deducted, so stock is unchanged.
app.patch('/api/seller/orders/:id', requireSeller, (req, res) => {
  const orderId = String(req.params.id || '').trim();
  const targetStatus =
    req.body?.status === 'Delivered' || req.body?.status === 'Cancelled'
      ? req.body.status
      : 'Pending';
  const restoreStockFlag = Boolean(req.body?.restoreStock);

  if (!ID_REGEX.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as OrderRow | undefined;

    if (!existing) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: `Order ${orderId} was not found.` });
      return;
    }

    const store = getStoreRow();
    let currentStock = Number(store.available_stock);
    const orderRobux = Number(existing.desired_robux);

    if (targetStatus === 'Delivered' && existing.status !== 'Delivered') {
      // Deduct stock upon marking Delivered!
      currentStock = Math.max(0, currentStock - orderRobux);
    } else if (existing.status === 'Delivered' && targetStatus !== 'Delivered') {
      // Order was delivered, but seller is cancelling or reverting it -> restore stock
      currentStock = currentStock + orderRobux;
    } else if (targetStatus === 'Cancelled' && restoreStockFlag && existing.status === 'Delivered') {
      currentStock = currentStock + orderRobux;
    }
    // If existing.status === 'Pending' and targetStatus === 'Cancelled': stock was never deducted, so stock is untouched!

    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(targetStatus, orderId);
    db.prepare('UPDATE store_config SET available_stock = ?, updated_at = ? WHERE id = ?').run(
      currentStock,
      new Date().toISOString(),
      'main'
    );

    db.exec('COMMIT');

    const updatedOrder = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as OrderRow;

    res.json({
      order: toOrderDto(updatedOrder),
      availableStock: currentStock,
    });
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    console.error('Update order status error:', error);
    res.status(500).json({ error: 'Could not update order status.' });
  }
});

app.get('/api/seller/receipts', requireSeller, (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM receipts ORDER BY created_at DESC LIMIT 100')
    .all() as ReceiptRow[];
  res.json({ receipts: rows.map(toReceiptDto) });
});

app.delete('/api/seller/receipts/:id', requireSeller, (req, res) => {
  const receiptId = String(req.params.id || '').trim();
  if (!ID_REGEX.test(receiptId)) {
    res.status(400).json({ error: 'Invalid receipt ID.' });
    return;
  }
  db.prepare('DELETE FROM receipts WHERE id = ?').run(receiptId);
  res.json({ ok: true });
});

app.get('/api/seller/notifications', requireSeller, (_req, res) => {
  const row = getStoreRow();
  res.json({
    ntfyTopic: getActiveNtfyTopic(row),
    envLocked: Boolean(ENV_NTFY_TOPIC && NTFY_TOPIC_REGEX.test(ENV_NTFY_TOPIC)),
  });
});

app.put('/api/seller/notifications', requireSeller, (req, res) => {
  if (ENV_NTFY_TOPIC && NTFY_TOPIC_REGEX.test(ENV_NTFY_TOPIC)) {
    res.status(403).json({
      error: 'Phone notification topic is locked via the NTFY_TOPIC environment secret.',
    });
    return;
  }

  const rawTopic =
    typeof req.body?.ntfyTopic === 'string' ? req.body.ntfyTopic.trim() : '';

  if (rawTopic && !NTFY_TOPIC_REGEX.test(rawTopic)) {
    res.status(400).json({
      error: 'Topic must be 8–64 characters using letters, numbers, underscores, or hyphens.',
    });
    return;
  }

  db.prepare('UPDATE store_config SET ntfy_topic = ?, updated_at = ? WHERE id = ?').run(
    rawTopic,
    new Date().toISOString(),
    'main'
  );

  res.json({ ntfyTopic: rawTopic });
});

app.post('/api/seller/notifications/test', requireSeller, async (req, res) => {
  const store = getStoreRow();
  const testTopic =
    typeof req.body?.ntfyTopic === 'string' && req.body.ntfyTopic.trim()
      ? req.body.ntfyTopic.trim()
      : getActiveNtfyTopic(store);

  if (!testTopic) {
    res.status(400).json({ error: 'Please enter or save a phone notification topic first.' });
    return;
  }

  const result = await sendPhoneNotification(
    testTopic,
    '🔔 RobuxPlus Test Alert',
    `Phone push notifications are working! Time: ${new Date().toLocaleTimeString()}`
  );

  if (!result.ok) {
    res.status(502).json({ error: result.error || 'Failed to send test alert.' });
    return;
  }

  res.json({ ok: true });
});

// ==================== IN-APP BUYER <-> SELLER MESSAGING ====================

app.get('/api/messages', (req, res) => {
  const threadId = typeof req.query?.threadId === 'string' ? req.query.threadId.trim() : '';
  if (!threadId || !ID_REGEX.test(threadId)) {
    res.json({ messages: [] });
    return;
  }
  const rows = db
    .prepare('SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 150')
    .all(threadId) as MessageRow[];
  res.json({ messages: rows.map(toMessageDto) });
});

app.post('/api/messages', (req, res) => {
  const threadId = typeof req.body?.threadId === 'string' ? req.body.threadId.trim() : '';
  const senderName =
    typeof req.body?.senderName === 'string' ? req.body.senderName.trim() : '';
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

  if (!ID_REGEX.test(threadId)) {
    res.status(400).json({ error: 'Invalid chat thread ID.' });
    return;
  }
  if (senderName.length < 1 || senderName.length > 30) {
    res.status(400).json({ error: 'Enter your name or Roblox username (1–30 characters).' });
    return;
  }
  if (message.length < 1 || message.length > 500) {
    res.status(400).json({ error: 'Message must be between 1 and 500 characters.' });
    return;
  }

  const msgId = `MSG-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO messages (id, thread_id, sender_name, order_id, sender_role, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(msgId, threadId, senderName.slice(0, 30), orderId.slice(0, 40), 'buyer', message.slice(0, 500), createdAt);

  const storeRow = getStoreRow();
  const notifyTopic = getActiveNtfyTopic(storeRow);
  if (notifyTopic) {
    void sendPhoneNotification(
      notifyTopic,
      `New Buyer Message from ${senderName}`,
      `${orderId ? `[${orderId}] ` : ''}${message.slice(0, 180)}`
    );
  }

  res.status(201).json({
    message: {
      id: msgId,
      threadId,
      senderName: senderName.slice(0, 30),
      orderId: orderId.slice(0, 40),
      senderRole: 'buyer',
      message: message.slice(0, 500),
      createdAt,
    },
  });
});

app.get('/api/seller/messages', requireSeller, (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM messages ORDER BY created_at ASC LIMIT 400')
    .all() as MessageRow[];
  res.json({ messages: rows.map(toMessageDto) });
});

app.post('/api/seller/messages/reply', requireSeller, (req, res) => {
  const threadId = typeof req.body?.threadId === 'string' ? req.body.threadId.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

  if (!ID_REGEX.test(threadId)) {
    res.status(400).json({ error: 'Invalid chat thread ID.' });
    return;
  }
  if (message.length < 1 || message.length > 500) {
    res.status(400).json({ error: 'Reply must be between 1 and 500 characters.' });
    return;
  }

  const store = getStoreRow();
  const msgId = `MSG-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO messages (id, thread_id, sender_name, order_id, sender_role, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(msgId, threadId, store.store_name || 'Seller', '', 'seller', message.slice(0, 500), createdAt);

  res.status(201).json({
    message: {
      id: msgId,
      threadId,
      senderName: store.store_name || 'Seller',
      orderId: '',
      senderRole: 'seller',
      message: message.slice(0, 500),
      createdAt,
    },
  });
});

app.delete('/api/seller/messages/:threadId', requireSeller, (req, res) => {
  const threadId = String(req.params.threadId || '').trim();
  if (!ID_REGEX.test(threadId)) {
    res.status(400).json({ error: 'Invalid chat thread ID.' });
    return;
  }
  db.prepare('DELETE FROM messages WHERE thread_id = ?').run(threadId);
  res.json({ ok: true });
});

async function startServer() {
  if (process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'))) {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RobuxPlus server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
