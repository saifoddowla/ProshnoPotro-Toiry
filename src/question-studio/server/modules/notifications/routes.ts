import { Router } from 'express';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, requireAuth } from '../../middleware/auth';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const items = state.notifications.filter((n) => n.userId === req.user!.id);
  res.json({ notifications: items });
});

notificationsRouter.post('/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.write((draft) => {
    const target = draft.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.user!.id
    );
    if (target) target.read = true;
  });
  res.json({ ok: true });
});

notificationsRouter.post('/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.write((draft) => {
    draft.notifications.forEach((n) => {
      if (n.userId === req.user!.id) n.read = true;
    });
  });
  res.json({ ok: true });
});
