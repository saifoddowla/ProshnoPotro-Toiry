import { Router } from 'express';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, requireAuth, sanitizeUser } from '../../middleware/auth';
import { FREE_PROMO_DEADLINE_ISO, isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const usersRouter = Router();

usersRouter.get('/usage', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const user = state.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const myPapers = state.papers.filter((p) => p.ownerId === user.id);
  const promoActive = isFreeAccessPromoActive();
  res.json({
    tier: promoActive ? 'premium' : user.tier,
    papersCount: myPapers.length,
    papersCreatedThisMonth: user.papersCreatedCount,
    storageUsedBytes: user.storageUsedBytes,
    limits: state.settings.freePlanLimits,
    subscriptionExpiresAt: user.subscriptionExpiresAt,
    promoFreeActive: promoActive,
    promoDeadlineIso: promoActive ? FREE_PROMO_DEADLINE_ISO : null,
  });
});

usersRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { fullName, email } = req.body || {};
  let updatedUser = req.user!;
  db.write((draft) => {
    const target = draft.users.find((u) => u.id === req.user!.id);
    if (target) {
      if (typeof fullName === 'string' && fullName.trim().length >= 2) {
        target.fullName = fullName.trim();
      }
      if (typeof email === 'string') {
        target.email = email.trim() || undefined;
      }
      updatedUser = sanitizeUser(target);
    }
  });
  res.json({ user: updatedUser });
});
