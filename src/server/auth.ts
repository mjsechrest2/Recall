import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditEvents, notificationPreferences, sessions, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export const SESSION_COOKIE_NAME = 'ri_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const OWNER_ADMIN_EMAIL = 'mjsechrest2@gmail.com';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'consumer' | 'business' | 'admin';
  region: string | null;
  phone: string | null;
  csrfToken?: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export async function createUserSession(
  userId: number,
  userAgent: string | undefined,
): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    tokenHash,
    userId,
    csrfToken,
    expiresAt,
    userAgent: userAgent?.slice(0, 250) ?? null,
  });

  return { rawToken, csrfToken, expiresAt };
}

export async function ensureNotificationPreferences(userId: number): Promise<void> {
  await db
    .insert(notificationPreferences)
    .values({
      userId,
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
      watchedCategories: [],
      includePossibleMatches: true,
      familyAlertsEnabled: true,
    })
    .onConflictDoNothing({ target: notificationPreferences.userId });
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  fullName?: string;
}): Promise<AuthenticatedUser> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName = params.fullName?.trim() || normalizedEmail.split('@')[0] || 'User';
  const defaultRole = normalizedEmail === OWNER_ADMIN_EMAIL ? 'admin' : 'consumer';

  // Check existing user by uid or email to preserve role upgrades
  const existingByUid = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
  if (existingByUid.length > 0) {
    const u = existingByUid[0];
    const nextRole = normalizedEmail === OWNER_ADMIN_EMAIL ? 'admin' : u.role;
    const [updated] = await db
      .update(users)
      .set({ email: normalizedEmail, role: nextRole, updatedAt: new Date() })
      .where(eq(users.id, u.id))
      .returning();
    await ensureNotificationPreferences(updated.id);
    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      fullName: updated.fullName,
      role: updated.role as AuthenticatedUser['role'],
      region: updated.region,
      phone: updated.phone,
    };
  }

  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (existingByEmail.length > 0) {
    const u = existingByEmail[0];
    const nextRole = normalizedEmail === OWNER_ADMIN_EMAIL ? 'admin' : u.role;
    const [updated] = await db
      .update(users)
      .set({ uid: params.uid, role: nextRole, updatedAt: new Date() })
      .where(eq(users.id, u.id))
      .returning();
    await ensureNotificationPreferences(updated.id);
    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      fullName: updated.fullName,
      role: updated.role as AuthenticatedUser['role'],
      region: updated.region,
      phone: updated.phone,
    };
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: normalizedEmail,
      fullName: displayName,
      role: defaultRole,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: normalizedEmail, updatedAt: new Date() },
    })
    .returning();

  await ensureNotificationPreferences(created.id);
  return {
    id: created.id,
    uid: created.uid,
    email: created.email,
    fullName: created.fullName,
    role: created.role as AuthenticatedUser['role'],
    region: created.region,
    phone: created.phone,
  };
}

function validateCsrfOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  // Custom header check (SPA sends X-Requested-With: RecallIntelligence)
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'RecallIntelligence') return true;

  // Origin / Host match check
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function resolveAuthUser(req: AuthRequest): Promise<{
  user: AuthenticatedUser | null;
  viaCookie: boolean;
}> {
  // 1. Check Firebase Bearer token first
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (idToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const user = await upsertFirebaseUser({
          uid: decoded.uid,
          email: decoded.email ?? `${decoded.uid}@firebase.local`,
          fullName: decoded.name,
        });
        return { user, viaCookie: false };
      } catch {
        return { user: null, viaCookie: false };
      }
    }
  }

  // 2. Check HttpOnly session cookie
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!rawCookie) return { user: null, viaCookie: false };

  const tokenHash = hashSessionToken(rawCookie);
  const rows = await db
    .select({
      sessionId: sessions.id,
      csrfToken: sessions.csrfToken,
      expiresAt: sessions.expiresAt,
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      region: users.region,
      phone: users.phone,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (rows.length === 0) return { user: null, viaCookie: true };
  const row = rows[0];
  return {
    user: {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: row.role as AuthenticatedUser['role'],
      region: row.region,
      phone: row.phone,
      csrfToken: row.csrfToken,
    },
    viaCookie: true,
  };
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { user } = await resolveAuthUser(req);
    if (user) req.authUser = user;
  } catch (error) {
    console.error('Optional auth lookup failed:', error);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { user, viaCookie } = await resolveAuthUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    if (viaCookie && !validateCsrfOrigin(req)) {
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    next();
  });
};

// Sliding-window in-memory rate limiter for auth and AI endpoints
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const timestamps = (rateBuckets.get(key) ?? []).filter((t) => t > windowStart);

    if (timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

export async function logAuditEvent(params: {
  actorUserId?: number | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    await db.insert(auditEvents).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit event:', error);
  }
}
