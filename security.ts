import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const firebaseConfig = JSON.parse(
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'firebase-applet-config.json'),
    'utf8'
  )
) as { apiKey: string };

// ---------------------------------------------------------------------------
// Rate limiting (in memoria, per IP + bucket)
// ---------------------------------------------------------------------------
const hits = new Map<string, { count: number; resetAt: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of hits) {
    if (entry.resetAt <= now) hits.delete(key);
  }
}, 60_000).unref();

export function checkRate(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
}

export function rateLimit(bucket: string, max: number, windowMs: number): RequestHandler {
  return (req, res, next) => {
    if (!checkRate(`${bucket}:${req.ip ?? 'unknown'}`, max, windowMs)) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ error: 'Troppe richieste. Riprova tra poco.' });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Header di sicurezza e controllo Origin (difesa CSRF / cross-site)
// ---------------------------------------------------------------------------
export function securityHeaders(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.removeHeader('X-Powered-By');
    next();
  };
}

const extraOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // richieste non-browser (curl, server-to-server)
  if (extraOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function sameOriginOnly(): RequestHandler {
  return (req, res, next) => {
    if (!isAllowedOrigin(req.headers.origin, req.headers.host)) {
      res.status(403).json({ error: 'Origine non consentita.' });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Verifica ID token Firebase (senza firebase-admin: Identity Toolkit REST)
// ---------------------------------------------------------------------------
export interface StaffUser {
  uid: string;
  email: string;
}

const staffAllowlist = (process.env.ALLOWED_STAFF_EMAILS ?? '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const tokenCache = new Map<string, { user: StaffUser; expiresAt: number }>();
const TOKEN_CACHE_MS = 5 * 60_000;

export async function verifyFirebaseIdToken(idToken: string): Promise<StaffUser | null> {
  if (!idToken || idToken.length > 4096) return null;
  const cacheKey = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.email || !u.emailVerified || u.disabled) return null;
    const email = u.email.toLowerCase();
    if (staffAllowlist.length > 0 && !staffAllowlist.includes(email)) return null;

    const user: StaffUser = { uid: u.localId, email };
    tokenCache.set(cacheKey, { user, expiresAt: Date.now() + TOKEN_CACHE_MS });
    if (tokenCache.size > 500) {
      const now = Date.now();
      for (const [k, v] of tokenCache) if (v.expiresAt <= now) tokenCache.delete(k);
    }
    return user;
  } catch {
    return null;
  }
}

export function requireStaff(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const user = await verifyFirebaseIdToken(token);
    if (!user) {
      res.status(401).json({ error: 'Autenticazione richiesta. Accedi con un account staff verificato.' });
      return;
    }
    (req as Request & { staff?: StaffUser }).staff = user;
    next();
  };
}

export function tokenFromUpgrade(request: IncomingMessage): string {
  try {
    const url = new URL(request.url ?? '', 'http://local');
    return url.searchParams.get('token') ?? '';
  } catch {
    return '';
  }
}
