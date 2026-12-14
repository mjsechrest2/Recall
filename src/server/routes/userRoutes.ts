import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  familyGroups,
  familyMemberships,
  notificationPreferences,
  notifications,
  savedProducts,
  sessions,
  users,
} from '../../db/schema.ts';
import {
  clearSessionCookie,
  createRateLimiter,
  createUserSession,
  ensureNotificationPreferences,
  hashPassword,
  hashSessionToken,
  logAuditEvent,
  optionalAuth,
  OWNER_ADMIN_EMAIL,
  requireAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
} from '../auth.ts';
import { evaluateAndNotifySavedProduct } from '../matchingService.ts';

export const userRouter = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  keyPrefix: 'auth',
});

// --- AUTHENTICATION ---

const registerSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  fullName: z.string().min(2, 'Full name is required').max(120),
  region: z.string().max(80).optional(),
});

userRouter.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const [{ adminCount }] = await db
      .select({ adminCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));

    const role = email === OWNER_ADMIN_EMAIL || adminCount === 0 ? 'admin' : 'consumer';
    const uid = `local:${crypto.randomUUID()}`;
    const passwordHash = hashPassword(parsed.data.password);

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        passwordHash,
        fullName: parsed.data.fullName.trim(),
        role,
        region: parsed.data.region?.trim() || null,
      })
      .returning();

    await ensureNotificationPreferences(created.id);

    // Automatically activate any pending family invitations matching this email
    await db
      .update(familyMemberships)
      .set({ userId: created.id, status: 'active' })
      .where(and(eq(familyMemberships.invitedEmail, email), eq(familyMemberships.status, 'invited')));

    const session = await createUserSession(created.id, req.headers['user-agent']);
    setSessionCookie(res, session.rawToken);

    await logAuditEvent({
      actorUserId: created.id,
      actorEmail: created.email,
      action: 'user.registered',
      entityType: 'user',
      entityId: created.id,
      details: { role: created.role },
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
        region: created.region,
        phone: created.phone,
      },
      csrfToken: session.csrfToken,
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Unable to complete account registration.' });
  }
});

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

userRouter.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = await createUserSession(user.id, req.headers['user-agent']);
    setSessionCookie(res, session.rawToken);

    await logAuditEvent({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'user.login',
      entityType: 'session',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        region: user.region,
        phone: user.phone,
      },
      csrfToken: session.csrfToken,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

userRouter.post('/auth/logout', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (rawCookie) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(rawCookie)));
    }
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Sign out failed.' });
  }
});

userRouter.get('/auth/me', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const [{ adminCount }] = await db
      .select({ adminCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));

    if (!req.authUser) {
      res.json({
        user: null,
        unreadNotifications: 0,
        canClaimInitialAdmin: adminCount === 0,
        adminCodeConfigured: Boolean(process.env.ADMIN_SETUP_CODE?.trim()),
      });
      return;
    }

    const [{ unreadCount }] = await db
      .select({ unreadCount: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, req.authUser.id), eq(notifications.isRead, false)));

    await ensureNotificationPreferences(req.authUser.id);
    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, req.authUser.id))
      .limit(1);

    res.json({
      user: req.authUser,
      unreadNotifications: unreadCount,
      preferences: prefs ?? null,
      canClaimInitialAdmin: adminCount === 0,
      adminCodeConfigured: Boolean(process.env.ADMIN_SETUP_CODE?.trim()),
    });
  } catch (error) {
    console.error('Auth/me error:', error);
    res.status(500).json({ error: 'Failed to inspect session.' });
  }
});

const profileSchema = z.object({
  fullName: z.string().min(2).max(120),
  region: z.string().max(80).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
});

userRouter.patch('/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName.trim(),
        region: parsed.data.region?.trim() || null,
        phone: parsed.data.phone?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role,
        region: updated.region,
        phone: updated.phone,
      },
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

userRouter.delete('/auth/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const email = req.authUser!.email;
    await db.delete(users).where(eq(users.id, userId));
    clearSessionCookie(res);
    await logAuditEvent({
      actorEmail: email,
      action: 'user.deleted_self',
      entityType: 'user',
      entityId: userId,
      ipAddress: req.ip,
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Account deletion error:', error);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

userRouter.post('/auth/claim-admin', requireAuth, authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.role === 'admin') {
      res.json({ role: 'admin' });
      return;
    }

    const configuredCode = process.env.ADMIN_SETUP_CODE?.trim();
    const submittedCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    const [{ adminCount }] = await db
      .select({ adminCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));

    const isOwner = user.email.toLowerCase() === OWNER_ADMIN_EMAIL;
    const matchesSecret = Boolean(configuredCode && submittedCode && configuredCode === submittedCode);
    const isFirstBootstrap = !configuredCode && adminCount === 0;

    if (!isOwner && !matchesSecret && !isFirstBootstrap) {
      res.status(403).json({
        error: 'Administrator access is already claimed. Provide the configured ADMIN_SETUP_CODE or ask an existing administrator.',
      });
      return;
    }

    await db.update(users).set({ role: 'admin', updatedAt: new Date() }).where(eq(users.id, user.id));
    await logAuditEvent({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'admin.claimed',
      entityType: 'user',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({ role: 'admin' });
  } catch (error) {
    console.error('Claim admin error:', error);
    res.status(500).json({ error: 'Failed to claim administrator access.' });
  }
});

// --- MY PRODUCTS ---

const productSchema = z.object({
  productName: z.string().min(2, 'Product name is required').max(180),
  brand: z.string().max(120).optional().nullable(),
  manufacturer: z.string().max(150).optional().nullable(),
  modelNumber: z.string().max(100).optional().nullable(),
  upc: z.string().max(50).optional().nullable(),
  serialNumber: z.string().max(100).optional().nullable(),
  lotNumber: z.string().max(100).optional().nullable(),
  purchaseDate: z.string().max(30).optional().nullable(),
  category: z.string().min(2).max(80),
  monitoringEnabled: z.boolean().optional(),
  familyGroupId: z.number().int().positive().optional().nullable(),
  sharedWithFamily: z.boolean().optional(),
});

userRouter.get('/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(savedProducts)
      .where(eq(savedProducts.userId, req.authUser!.id))
      .orderBy(desc(savedProducts.createdAt));

    res.json({ products: items });
  } catch (error) {
    console.error('List saved products error:', error);
    res.status(500).json({ error: 'Failed to load saved products.' });
  }
});

userRouter.post('/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product details.' });
      return;
    }

    const d = parsed.data;
    // Verify family group membership if sharing with family
    let validFamilyGroupId: number | null = null;
    if (d.sharedWithFamily && d.familyGroupId) {
      const member = await db
        .select({ id: familyMemberships.id })
        .from(familyMemberships)
        .where(
          and(
            eq(familyMemberships.familyGroupId, d.familyGroupId),
            eq(familyMemberships.userId, req.authUser!.id),
            eq(familyMemberships.status, 'active'),
          ),
        )
        .limit(1);
      if (member.length > 0) validFamilyGroupId = d.familyGroupId;
    }

    const [created] = await db
      .insert(savedProducts)
      .values({
        userId: req.authUser!.id,
        productName: d.productName.trim(),
        brand: d.brand?.trim() || null,
        manufacturer: d.manufacturer?.trim() || null,
        modelNumber: d.modelNumber?.trim() || null,
        upc: d.upc?.trim() || null,
        serialNumber: d.serialNumber?.trim() || null,
        lotNumber: d.lotNumber?.trim() || null,
        purchaseDate: d.purchaseDate?.trim() || null,
        category: d.category,
        monitoringEnabled: d.monitoringEnabled ?? true,
        familyGroupId: validFamilyGroupId,
        sharedWithFamily: Boolean(validFamilyGroupId && d.sharedWithFamily),
      })
      .returning();

    const checkResult = await evaluateAndNotifySavedProduct(created.id);
    const [refreshed] = await db
      .select()
      .from(savedProducts)
      .where(eq(savedProducts.id, created.id))
      .limit(1);

    res.status(201).json({ product: refreshed, matchResult: checkResult });
  } catch (error) {
    console.error('Create saved product error:', error);
    res.status(500).json({ error: 'Failed to save product.' });
  }
});

userRouter.patch('/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(savedProducts)
      .where(and(eq(savedProducts.id, id), eq(savedProducts.userId, req.authUser!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Saved product not found.' });
      return;
    }

    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update fields.' });
      return;
    }

    const d = parsed.data;
    let nextFamilyGroupId = existing.familyGroupId;
    let nextSharedWithFamily = existing.sharedWithFamily;

    if (d.familyGroupId !== undefined || d.sharedWithFamily !== undefined) {
      const requestedGroupId = d.familyGroupId !== undefined ? d.familyGroupId : existing.familyGroupId;
      const requestedShared =
        d.sharedWithFamily !== undefined ? d.sharedWithFamily : existing.sharedWithFamily;

      if (requestedShared && requestedGroupId) {
        const member = await db
          .select({ id: familyMemberships.id })
          .from(familyMemberships)
          .where(
            and(
              eq(familyMemberships.familyGroupId, requestedGroupId),
              eq(familyMemberships.userId, req.authUser!.id),
              eq(familyMemberships.status, 'active'),
            ),
          )
          .limit(1);
        if (member.length === 0) {
          res.status(403).json({ error: 'You are not an active member of the selected family group.' });
          return;
        }
        nextFamilyGroupId = requestedGroupId;
        nextSharedWithFamily = true;
      } else {
        nextFamilyGroupId = null;
        nextSharedWithFamily = false;
      }
    }

    await db
      .update(savedProducts)
      .set({
        ...(d.productName !== undefined ? { productName: d.productName.trim() } : {}),
        ...(d.brand !== undefined ? { brand: d.brand?.trim() || null } : {}),
        ...(d.manufacturer !== undefined ? { manufacturer: d.manufacturer?.trim() || null } : {}),
        ...(d.modelNumber !== undefined ? { modelNumber: d.modelNumber?.trim() || null } : {}),
        ...(d.upc !== undefined ? { upc: d.upc?.trim() || null } : {}),
        ...(d.serialNumber !== undefined ? { serialNumber: d.serialNumber?.trim() || null } : {}),
        ...(d.lotNumber !== undefined ? { lotNumber: d.lotNumber?.trim() || null } : {}),
        ...(d.purchaseDate !== undefined ? { purchaseDate: d.purchaseDate?.trim() || null } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.monitoringEnabled !== undefined ? { monitoringEnabled: d.monitoringEnabled } : {}),
        ...(d.sharedWithFamily !== undefined || d.familyGroupId !== undefined
          ? { sharedWithFamily: nextSharedWithFamily, familyGroupId: nextFamilyGroupId }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(savedProducts.id, id));

    const matchResult = await evaluateAndNotifySavedProduct(id);
    const [refreshed] = await db.select().from(savedProducts).where(eq(savedProducts.id, id)).limit(1);
    res.json({ product: refreshed, matchResult });
  } catch (error) {
    console.error('Update saved product error:', error);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

userRouter.post('/products/:id/check', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(savedProducts)
      .where(and(eq(savedProducts.id, id), eq(savedProducts.userId, req.authUser!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Saved product not found.' });
      return;
    }

    const matchResult = await evaluateAndNotifySavedProduct(id);
    const [refreshed] = await db.select().from(savedProducts).where(eq(savedProducts.id, id)).limit(1);
    res.json({ product: refreshed, matchResult });
  } catch (error) {
    console.error('Recheck product error:', error);
    res.status(500).json({ error: 'Failed to check product against recalls.' });
  }
});

userRouter.delete('/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const deleted = await db
      .delete(savedProducts)
      .where(and(eq(savedProducts.id, id), eq(savedProducts.userId, req.authUser!.id)))
      .returning({ id: savedProducts.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Saved product not found.' });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Delete saved product error:', error);
    res.status(500).json({ error: 'Failed to remove product.' });
  }
});

// --- FAMILY SAFETY ---

userRouter.get('/family', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const memberships = await db
      .select()
      .from(familyMemberships)
      .where(and(eq(familyMemberships.userId, userId), eq(familyMemberships.status, 'active')));

    if (memberships.length === 0) {
      res.json({ groups: [] });
      return;
    }

    const groupIds = memberships.map((m) => m.familyGroupId);
    const groups = await db
      .select()
      .from(familyGroups)
      .where(inArray(familyGroups.id, groupIds))
      .orderBy(desc(familyGroups.createdAt));

    const allMembers = await db
      .select({
        id: familyMemberships.id,
        familyGroupId: familyMemberships.familyGroupId,
        userId: familyMemberships.userId,
        invitedEmail: familyMemberships.invitedEmail,
        memberRole: familyMemberships.memberRole,
        status: familyMemberships.status,
        receiveAlerts: familyMemberships.receiveAlerts,
        canShareProducts: familyMemberships.canShareProducts,
        fullName: users.fullName,
      })
      .from(familyMemberships)
      .leftJoin(users, eq(familyMemberships.userId, users.id))
      .where(inArray(familyMemberships.familyGroupId, groupIds));

    // Only return products explicitly marked sharedWithFamily=true for these groups!
    const sharedProducts = await db
      .select({
        id: savedProducts.id,
        familyGroupId: savedProducts.familyGroupId,
        productName: savedProducts.productName,
        brand: savedProducts.brand,
        modelNumber: savedProducts.modelNumber,
        category: savedProducts.category,
        matchStatus: savedProducts.matchStatus,
        matchedRecallCount: savedProducts.matchedRecallCount,
        ownerName: users.fullName,
      })
      .from(savedProducts)
      .innerJoin(users, eq(savedProducts.userId, users.id))
      .where(
        and(
          inArray(savedProducts.familyGroupId, groupIds),
          eq(savedProducts.sharedWithFamily, true),
        ),
      );

    res.json({
      groups: groups.map((g) => ({
        ...g,
        isOwner: g.ownerId === userId,
        members: allMembers.filter((m) => m.familyGroupId === g.id),
        sharedProducts: sharedProducts.filter((p) => p.familyGroupId === g.id),
      })),
    });
  } catch (error) {
    console.error('Load family groups error:', error);
    res.status(500).json({ error: 'Failed to load family safety groups.' });
  }
});

userRouter.post('/family', requireAuth, async (req: AuthRequest, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Family group name must be between 2 and 80 characters.' });
      return;
    }

    const inviteCode = `FAM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const group = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(familyGroups)
        .values({
          name,
          ownerId: req.authUser!.id,
          inviteCode,
        })
        .returning();

      await tx.insert(familyMemberships).values({
        familyGroupId: created.id,
        userId: req.authUser!.id,
        invitedEmail: req.authUser!.email,
        memberRole: 'owner',
        status: 'active',
        receiveAlerts: true,
        canShareProducts: true,
      });

      return created;
    });

    res.status(201).json({ group });
  } catch (error) {
    console.error('Create family group error:', error);
    res.status(500).json({ error: 'Failed to create family group.' });
  }
});

userRouter.post('/family/:groupId/invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groupId = Number.parseInt(req.params.groupId, 10);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!Number.isFinite(groupId) || !email.includes('@')) {
      res.status(400).json({ error: 'Valid group ID and email address are required.' });
      return;
    }

    const [group] = await db
      .select()
      .from(familyGroups)
      .where(and(eq(familyGroups.id, groupId), eq(familyGroups.ownerId, req.authUser!.id)))
      .limit(1);

    if (!group) {
      res.status(403).json({ error: 'Only the family group owner can invite members.' });
      return;
    }

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const [membership] = await db
      .insert(familyMemberships)
      .values({
        familyGroupId: groupId,
        userId: existingUser?.id ?? null,
        invitedEmail: email,
        memberRole: 'member',
        status: existingUser ? 'active' : 'invited',
        receiveAlerts: true,
        canShareProducts: true,
      })
      .onConflictDoNothing({
        target: [familyMemberships.familyGroupId, familyMemberships.invitedEmail],
      })
      .returning();

    if (!membership) {
      res.status(409).json({ error: 'This email is already in or invited to this family group.' });
      return;
    }

    res.status(201).json({ membership });
  } catch (error) {
    console.error('Family invite error:', error);
    res.status(500).json({ error: 'Failed to invite family member.' });
  }
});

userRouter.post('/family/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const inviteCode =
      typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    if (!inviteCode) {
      res.status(400).json({ error: 'Enter a valid family invite code.' });
      return;
    }

    const [group] = await db
      .select()
      .from(familyGroups)
      .where(eq(familyGroups.inviteCode, inviteCode))
      .limit(1);

    if (!group) {
      res.status(404).json({ error: 'No family group matches that invite code.' });
      return;
    }

    await db
      .insert(familyMemberships)
      .values({
        familyGroupId: group.id,
        userId: req.authUser!.id,
        invitedEmail: req.authUser!.email,
        memberRole: 'member',
        status: 'active',
        receiveAlerts: true,
        canShareProducts: true,
      })
      .onConflictDoUpdate({
        target: [familyMemberships.familyGroupId, familyMemberships.invitedEmail],
        set: { userId: req.authUser!.id, status: 'active' },
      });

    res.json({ group });
  } catch (error) {
    console.error('Join family group error:', error);
    res.status(500).json({ error: 'Failed to join family group.' });
  }
});

userRouter.patch('/family/members/:memberId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const memberId = Number.parseInt(req.params.memberId, 10);
    if (!Number.isFinite(memberId)) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }

    const [membership] = await db
      .select()
      .from(familyMemberships)
      .where(eq(familyMemberships.id, memberId))
      .limit(1);

    if (!membership) {
      res.status(404).json({ error: 'Membership not found.' });
      return;
    }

    const [group] = await db
      .select()
      .from(familyGroups)
      .where(eq(familyGroups.id, membership.familyGroupId))
      .limit(1);

    const isOwner = group?.ownerId === req.authUser!.id;
    const isSelf = membership.userId === req.authUser!.id;
    if (!isOwner && !isSelf) {
      res.status(403).json({ error: 'Not authorized to modify this membership.' });
      return;
    }

    const receiveAlerts =
      typeof req.body?.receiveAlerts === 'boolean'
        ? req.body.receiveAlerts
        : membership.receiveAlerts;
    const canShareProducts =
      isOwner && typeof req.body?.canShareProducts === 'boolean'
        ? req.body.canShareProducts
        : membership.canShareProducts;

    const [updated] = await db
      .update(familyMemberships)
      .set({ receiveAlerts, canShareProducts })
      .where(eq(familyMemberships.id, memberId))
      .returning();

    res.json({ membership: updated });
  } catch (error) {
    console.error('Update family member error:', error);
    res.status(500).json({ error: 'Failed to update notification permissions.' });
  }
});

userRouter.delete('/family/members/:memberId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const memberId = Number.parseInt(req.params.memberId, 10);
    if (!Number.isFinite(memberId)) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }

    const [membership] = await db
      .select()
      .from(familyMemberships)
      .where(eq(familyMemberships.id, memberId))
      .limit(1);

    if (!membership) {
      res.status(404).json({ error: 'Membership not found.' });
      return;
    }

    const [group] = await db
      .select()
      .from(familyGroups)
      .where(eq(familyGroups.id, membership.familyGroupId))
      .limit(1);

    if (group?.ownerId !== req.authUser!.id && membership.userId !== req.authUser!.id) {
      res.status(403).json({ error: 'Not authorized to remove this member.' });
      return;
    }
    if (membership.memberRole === 'owner') {
      res.status(400).json({ error: 'Group owner cannot be removed from their own group.' });
      return;
    }

    await db.delete(familyMemberships).where(eq(familyMemberships.id, memberId));
    res.json({ success: true });
  } catch (error) {
    console.error('Remove family member error:', error);
    res.status(500).json({ error: 'Failed to remove family member.' });
  }
});

// --- NOTIFICATIONS & DELIVERY PREFERENCES ---

userRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);

    await ensureNotificationPreferences(req.authUser!.id);
    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, req.authUser!.id))
      .limit(1);

    res.json({
      notifications: rows,
      preferences: prefs,
      deliveryChannels: {
        inApp: {
          configured: true,
          status: 'Active',
          detail: 'Stored in PostgreSQL with strict deduplication keys.',
        },
        email: {
          configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM),
          status:
            process.env.SMTP_HOST && process.env.SMTP_FROM
              ? 'SMTP Configured'
              : 'Not Configured',
          detail:
            process.env.SMTP_HOST && process.env.SMTP_FROM
              ? 'SMTP provider credentials detected in server environment.'
              : 'Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in server secrets to enable email delivery.',
        },
        browserPush: {
          configured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
          status:
            process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
              ? 'VAPID Configured'
              : 'Not Configured',
          detail:
            process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
              ? 'Web Push VAPID keys detected.'
              : 'Configure VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in server secrets to enable browser push notifications.',
        },
      },
    });
  } catch (error) {
    console.error('List notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

userRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));

    res.json({ success: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

userRouter.post('/notifications/mark-all-read', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ success: true });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

const prefSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  watchedCategories: z.array(z.string().max(80)).max(14).optional(),
  includePossibleMatches: z.boolean().optional(),
  familyAlertsEnabled: z.boolean().optional(),
});

userRouter.patch('/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = prefSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preference settings.' });
      return;
    }

    await ensureNotificationPreferences(req.authUser!.id);
    const d = parsed.data;

    // Never pretend email or push works without configured credentials
    const emailConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
    const pushConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

    const [updated] = await db
      .update(notificationPreferences)
      .set({
        ...(d.inAppEnabled !== undefined ? { inAppEnabled: d.inAppEnabled } : {}),
        ...(d.emailEnabled !== undefined
          ? { emailEnabled: emailConfigured ? d.emailEnabled : false }
          : {}),
        ...(d.pushEnabled !== undefined
          ? { pushEnabled: pushConfigured ? d.pushEnabled : false }
          : {}),
        ...(d.watchedCategories !== undefined ? { watchedCategories: d.watchedCategories } : {}),
        ...(d.includePossibleMatches !== undefined
          ? { includePossibleMatches: d.includePossibleMatches }
          : {}),
        ...(d.familyAlertsEnabled !== undefined
          ? { familyAlertsEnabled: d.familyAlertsEnabled }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(notificationPreferences.userId, req.authUser!.id))
      .returning();

    res.json({ preferences: updated });
  } catch (error) {
    console.error('Update preferences error:', error);
    res.status(500).json({ error: 'Failed to update notification preferences.' });
  }
});
