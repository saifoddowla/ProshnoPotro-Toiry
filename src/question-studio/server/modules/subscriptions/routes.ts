import { Router } from 'express';
import { db } from '../../database/adapter';
import { FREE_PROMO_DEADLINE_ISO, isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const subscriptionsRouter = Router();

subscriptionsRouter.get('/plans', (_req, res) => {
  const state = db.read();
  const { freePlanLimits, pricing } = state.settings;
  const promoFreeActive = isFreeAccessPromoActive();
  res.json({
    promoFreeActive,
    promoDeadlineIso: promoFreeActive ? FREE_PROMO_DEADLINE_ISO : null,
    free: {
      id: 'free',
      nameBn: 'ফ্রি অ্যাকাউন্ট',
      nameEn: 'Free Account',
      priceBdt: 0,
      limits: freePlanLimits,
    },
    premiumMonthly: {
      id: 'subscription_monthly',
      nameBn: 'প্রিমিয়াম মাসিক',
      nameEn: 'Premium Monthly',
      priceBdt: pricing.premiumMonthlyBdt,
      durationDays: 30,
    },
    premiumYearly: {
      id: 'subscription_yearly',
      nameBn: 'প্রিমিয়াম বাৎসরিক',
      nameEn: 'Premium Yearly',
      priceBdt: pricing.premiumYearlyBdt,
      durationDays: 365,
    },
  });
});
