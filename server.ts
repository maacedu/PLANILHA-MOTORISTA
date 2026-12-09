import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// Salted scrypt hash for default access PIN when ACCESS_PIN env var is not configured
const DEFAULT_PIN_SCRYPT =
  '85cab6b51f3c85b8c9bb16e5514e002d:dd82f413ab70620f37e5b345a251d7b7d3a21c45e6cdcb1fe37a9e7c98deaf0b879bec979d95140fa8ae4fe98f345e6d443f4f089b4118549664932339b2b4f9';

const ALLOWED_STATUSES = new Set([
  'enviado',
  'em_analise',
  'pendente_doc',
  'aprovado',
  'recusado',
]);

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Initialize SQLite database
const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'frotareg.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS drivers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    cpf TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    vehicle_type TEXT NOT NULL DEFAULT '',
    plate TEXT NOT NULL DEFAULT '',
    submitted_date TEXT NOT NULL,
    status TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_drivers_created_at ON drivers(created_at DESC);
`);

// Safe migration for existing databases created before vehicle_type column
const tableColumns = db.prepare('PRAGMA table_info(drivers)').all() as Array<{
  name: string;
}>;
if (!tableColumns.some((col) => col.name === 'vehicle_type')) {
  db.exec("ALTER TABLE drivers ADD COLUMN vehicle_type TEXT NOT NULL DEFAULT ''");
}

interface DbDriverRow {
  id: string;
  name: string;
  vehicle_type: string;
  plate: string;
  submitted_date: string;
  status: string;
  notes: string;
  created_at: number;
  updated_at: number;
}

function mapRow(row: DbDriverRow) {
  return {
    id: row.id,
    name: row.name,
    vehicleType: row.vehicle_type,
    plate: row.plate,
    submittedDate: row.submitted_date,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeField(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function verifyPin(candidatePin: string): boolean {
  const configuredPin = process.env.ACCESS_PIN?.trim();
  if (configuredPin && configuredPin.length > 0) {
    const a = Buffer.from(candidatePin, 'utf8');
    const b = Buffer.from(configuredPin, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const [salt, storedHex] = DEFAULT_PIN_SCRYPT.split(':');
  const derived = crypto.scryptSync(candidatePin, salt, 64);
  const stored = Buffer.from(storedHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function signToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'pin-operator',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { exp?: number };
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

const pinAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 12;
const WINDOW_MS = 5 * 60 * 1000;

function checkPinRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = pinAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    pinAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function resetPinRateLimit(ip: string): void {
  pinAttempts.delete(ip);
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não autorizada. Digite o PIN.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyToken(token)) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Digite o PIN novamente.' });
    return;
  }
  next();
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Authenticate with PIN
app.post('/api/auth/pin', (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkPinRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.',
    });
    return;
  }

  const rawPin = req.body?.pin;
  if (typeof rawPin !== 'string' || rawPin.trim().length === 0 || rawPin.length > 32) {
    res.status(400).json({ error: 'Informe um PIN válido.' });
    return;
  }

  if (!verifyPin(rawPin.trim())) {
    res.status(401).json({ error: 'PIN incorreto. Verifique e tente novamente.' });
    return;
  }

  resetPinRateLimit(clientIp);
  const token = signToken();
  res.json({ token });
});

app.get('/api/auth/session', requireAuth, (_req: Request, res: Response) => {
  res.json({ authenticated: true });
});

// List all drivers ordered by date from first to last
app.get('/api/drivers', requireAuth, (_req: Request, res: Response) => {
  const stmt = db.prepare(
    'SELECT id, name, vehicle_type, plate, submitted_date, status, notes, created_at, updated_at FROM drivers ORDER BY submitted_date ASC, created_at ASC LIMIT 1000'
  );
  const rows = stmt.all() as unknown as DbDriverRow[];
  res.json({ drivers: rows.map(mapRow) });
});

// Create single driver
app.post('/api/drivers', requireAuth, (req: Request, res: Response) => {
  const body = req.body ?? {};
  const name = sanitizeField(body.name, 120);
  if (!name) {
    res.status(400).json({ error: 'O nome do motorista é obrigatório.' });
    return;
  }

  const vehicleType = sanitizeField(body.vehicleType, 60);
  const plate = sanitizeField(body.plate, 40).toUpperCase();
  const rawDate = sanitizeField(body.submittedDate, 10);
  const submittedDate = DATE_PATTERN.test(rawDate) ? rawDate : todayISO();
  const rawStatus = sanitizeField(body.status, 30);
  const status = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : 'enviado';
  const notes = sanitizeField(body.notes, 1000);

  const id = crypto.randomUUID();
  const now = Date.now();

  const stmt = db.prepare(`
    INSERT INTO drivers (id, name, cpf, phone, vehicle_type, plate, submitted_date, status, notes, created_at, updated_at)
    VALUES (?, ?, '', '', ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(id, name, vehicleType, plate, submittedDate, status, notes, now, now);

  res.status(201).json({
    driver: {
      id,
      name,
      vehicleType,
      plate,
      submittedDate,
      status,
      notes,
      createdAt: now,
      updatedAt: now,
    },
  });
});

// Batch create drivers
app.post('/api/drivers/batch', requireAuth, (req: Request, res: Response) => {
  const items = req.body?.drivers;
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Nenhum motorista enviado para importação.' });
    return;
  }
  if (items.length > 500) {
    res.status(400).json({ error: 'Importe no máximo 500 motoristas por lote.' });
    return;
  }

  const insertStmt = db.prepare(`
    INSERT INTO drivers (id, name, cpf, phone, vehicle_type, plate, submitted_date, status, notes, created_at, updated_at)
    VALUES (?, ?, '', '', ?, ?, ?, ?, ?, ?, ?)
  `);

  const baseNow = Date.now();
  const created: ReturnType<typeof mapRow>[] = [];

  db.exec('BEGIN');
  try {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i] ?? {};
      const name = sanitizeField(item.name, 120);
      if (!name) continue;

      const vehicleType = sanitizeField(item.vehicleType, 60);
      const plate = sanitizeField(item.plate, 40).toUpperCase();
      const rawDate = sanitizeField(item.submittedDate, 10);
      const submittedDate = DATE_PATTERN.test(rawDate) ? rawDate : todayISO();
      const rawStatus = sanitizeField(item.status, 30);
      const status = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : 'enviado';
      const notes = sanitizeField(item.notes, 1000);
      const id = crypto.randomUUID();
      const ts = baseNow + i;

      insertStmt.run(id, name, vehicleType, plate, submittedDate, status, notes, ts, ts);
      created.push({
        id,
        name,
        vehicleType,
        plate,
        submittedDate,
        status,
        notes,
        createdAt: ts,
        updatedAt: ts,
      });
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  res.status(201).json({ count: created.length, drivers: created });
});

// Batch status update
app.post('/api/drivers/batch-status', requireAuth, (req: Request, res: Response) => {
  const ids = req.body?.ids;
  const status = sanitizeField(req.body?.status, 30);

  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) {
    res.status(400).json({ error: 'Lista de registros inválida.' });
    return;
  }
  if (!ALLOWED_STATUSES.has(status)) {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }

  const updateStmt = db.prepare(
    'UPDATE drivers SET status = ?, updated_at = ? WHERE id = ?'
  );
  const now = Date.now();

  db.exec('BEGIN');
  try {
    for (const rawId of ids) {
      if (typeof rawId === 'string' && ID_PATTERN.test(rawId)) {
        updateStmt.run(status, now, rawId);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  res.json({ updated: ids.length });
});

// Batch delete
app.post('/api/drivers/batch-delete', requireAuth, (req: Request, res: Response) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) {
    res.status(400).json({ error: 'Lista de registros inválida.' });
    return;
  }

  const deleteStmt = db.prepare('DELETE FROM drivers WHERE id = ?');

  db.exec('BEGIN');
  try {
    for (const rawId of ids) {
      if (typeof rawId === 'string' && ID_PATTERN.test(rawId)) {
        deleteStmt.run(rawId);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  res.json({ deleted: ids.length });
});

// Update single driver
app.patch('/api/drivers/:id', requireAuth, (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!ID_PATTERN.test(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const existingStmt = db.prepare(
    'SELECT id, name, vehicle_type, plate, submitted_date, status, notes, created_at, updated_at FROM drivers WHERE id = ?'
  );
  const existing = existingStmt.get(id) as DbDriverRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Motorista não encontrado.' });
    return;
  }

  const body = req.body ?? {};
  let name = existing.name;
  if (body.name !== undefined) {
    const trimmed = sanitizeField(body.name, 120);
    if (!trimmed) {
      res.status(400).json({ error: 'O nome do motorista não pode ficar vazio.' });
      return;
    }
    name = trimmed;
  }

  const vehicleType =
    body.vehicleType !== undefined
      ? sanitizeField(body.vehicleType, 60)
      : existing.vehicle_type;
  const plate =
    body.plate !== undefined
      ? sanitizeField(body.plate, 40).toUpperCase()
      : existing.plate;

  let submittedDate = existing.submitted_date;
  if (body.submittedDate !== undefined) {
    const candidate = sanitizeField(body.submittedDate, 10);
    if (!DATE_PATTERN.test(candidate)) {
      res.status(400).json({ error: 'Data de envio inválida.' });
      return;
    }
    submittedDate = candidate;
  }

  let status = existing.status;
  if (body.status !== undefined) {
    const candidate = sanitizeField(body.status, 30);
    if (!ALLOWED_STATUSES.has(candidate)) {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }
    status = candidate;
  }

  const notes = body.notes !== undefined ? sanitizeField(body.notes, 1000) : existing.notes;
  const updatedAt = Date.now();

  const updateStmt = db.prepare(`
    UPDATE drivers
    SET name = ?, vehicle_type = ?, plate = ?, submitted_date = ?, status = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `);
  updateStmt.run(name, vehicleType, plate, submittedDate, status, notes, updatedAt, id);

  res.json({
    driver: {
      id,
      name,
      vehicleType,
      plate,
      submittedDate,
      status,
      notes,
      createdAt: existing.created_at,
      updatedAt,
    },
  });
});

// Delete single driver
app.delete('/api/drivers/:id', requireAuth, (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!ID_PATTERN.test(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const deleteStmt = db.prepare('DELETE FROM drivers WHERE id = ?');
  const result = deleteStmt.run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Motorista não encontrado.' });
    return;
  }
  res.json({ deleted: true });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FrotaReg server running on port ${PORT}`);
  });
}

startServer();
