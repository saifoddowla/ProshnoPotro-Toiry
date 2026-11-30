import crypto from 'crypto';
import { Router } from 'express';
import { PaymentRecord } from '../../../shared/types';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  pushNotification,
  recordAuditLog,
  requireAuth,
} from '../../middleware/auth';

export interface IPaymentProvider {
  readonly id: string;
  readonly displayName: string;
  submitPayment(input: {
    userId: string;
    userName: string;
    userMobile: string;
    purpose: PaymentRecord['purpose'];
    targetId: string;
    targetTitle: string;
    senderMobile: string;
    transactionId: string;
    amount: number;
    paymentDate?: string;
  }): PaymentRecord;
}

class ManualBkashPaymentProvider implements IPaymentProvider {
  readonly id = 'manual-personal-bkash';
  readonly displayName = 'Personal bKash (Manual Verification)';

  submitPayment(input: {
    userId: string;
    userName: string;
    userMobile: string;
    purpose: PaymentRecord['purpose'];
    targetId: string;
    targetTitle: string;
    senderMobile: string;
    transactionId: string;
    amount: number;
    paymentDate?: string;
  }): PaymentRecord {
    const cleanTrx = input.transactionId.trim().toUpperCase();
    const state = db.read();
    const duplicate = state.payments.find(
      (p) => p.transactionId.toUpperCase() === cleanTrx && p.status !== 'rejected'
    );
    if (duplicate) {
      throw new Error('এই ট্রানজেকশন আইডি (TrxID) ইতিমধ্যে ব্যবহৃত হয়েছে। ডুপ্লিকেট TrxID গ্রহণযোগ্য নয়।');
    }

    const record: PaymentRecord = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      userId: input.userId,
      userName: input.userName,
      userMobile: input.userMobile,
      purpose: input.purpose,
      targetId: input.targetId,
      targetTitle: input.targetTitle,
      senderMobile: input.senderMobile.trim(),
      transactionId: cleanTrx,
      amount: Number(input.amount),
      paymentDate: input.paymentDate || new Date().toISOString().slice(0, 10),
      status: 'pending', // Never auto-approved
      createdAt: new Date().toISOString(),
    };

    db.write((draft) => {
      draft.payments.unshift(record);
    });

    return record;
  }
}

export const activePaymentProvider: IPaymentProvider = new ManualBkashPaymentProvider();

export const paymentsRouter = Router();

paymentsRouter.get('/config', (_req, res) => {
  const state = db.read();
  const s = state.settings;
  res.json({
    provider: activePaymentProvider.id,
    bkashPersonalNumber: s.bkashPersonalNumber,
    bkashAccountHolderName: s.bkashAccountHolderName,
    bkashInstructionsBn: s.bkashInstructionsBn,
    bkashInstructionsEn: s.bkashInstructionsEn,
    pricing: s.pricing,
  });
});

paymentsRouter.get('/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const payments = state.payments.filter((p) => p.userId === req.user!.id);
  res.json({ payments });
});

paymentsRouter.post('/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { purpose, targetId, senderMobile, transactionId, amount, paymentDate } = req.body || {};

    if (!senderMobile || !/^(\+?88)?01[3-9]\d{8}$/.test(String(senderMobile).replace(/\s|-/g, ''))) {
      res.status(400).json({ error: 'সঠিক প্রেরকের বিকাশ মোবাইল নম্বর দিন।' });
      return;
    }
    if (!transactionId || String(transactionId).trim().length < 6) {
      res.status(400).json({ error: 'সঠিক বিকাশ ট্রানজেকশন আইডি (TrxID) প্রদান করুন।' });
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      res.status(400).json({ error: 'সঠিক টাকার পরিমাণ লিখুন।' });
      return;
    }

    const state = db.read();
    let targetTitle = 'প্রিমিয়াম সাবস্ক্রিপশন';
    if (purpose === 'subscription_monthly') {
      targetTitle = `প্রিমিয়াম মাসিক প্ল্যান (৳${state.settings.pricing.premiumMonthlyBdt})`;
    } else if (purpose === 'subscription_yearly') {
      targetTitle = `প্রিমিয়াম বাৎসরিক প্ল্যান (৳${state.settings.pricing.premiumYearlyBdt})`;
    } else if (purpose === 'exam_access') {
      const paper = state.papers.find((p) => p.id === targetId);
      if (!paper) {
        res.status(404).json({ error: 'নির্বাচিত পরীক্ষা পাওয়া যায়নি।' });
        return;
      }
      targetTitle = `পরীক্ষা ফি: ${paper.metadata.title}`;
    } else {
      res.status(400).json({ error: 'সঠিক পেমেন্ট উদ্দেশ্য (purpose) নির্বাচন করুন।' });
      return;
    }

    const record = activePaymentProvider.submitPayment({
      userId: req.user!.id,
      userName: req.user!.fullName,
      userMobile: req.user!.mobile,
      purpose,
      targetId: targetId || purpose,
      targetTitle,
      senderMobile: String(senderMobile),
      transactionId: String(transactionId),
      amount: numAmount,
      paymentDate,
    });

    pushNotification(
      req.user!.id,
      'payment_submitted',
      'পেমেন্ট তথ্য জমা হয়েছে (Pending)',
      `TrxID: ${record.transactionId} (৳${record.amount}) যাচাইয়ের জন্য জমা দেওয়া হয়েছে। অ্যাডমিন অনুমোদনের পর অ্যাক্সেস চালু হবে।`
    );

    // Notify admins
    state.users
      .filter((u) => u.role === 'super_admin' || u.role === 'admin')
      .forEach((adminUser) => {
        pushNotification(
          adminUser.id,
          'payment_submitted',
          'নতুন বিকাশ পেমেন্ট যাচাই প্রয়োজন',
          `${req.user!.fullName} (${record.senderMobile}) — ৳${record.amount}, TrxID: ${record.transactionId}`
        );
      });

    recordAuditLog(
      req.user!,
      'PAYMENT_SUBMITTED',
      'payment',
      `TrxID ${record.transactionId}, ৳${record.amount}`,
      record.id
    );

    res.status(201).json({ payment: record });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'পেমেন্ট জমা দিতে সমস্যা হয়েছে।';
    res.status(400).json({ error: message });
  }
});
