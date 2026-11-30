import { Router } from 'express';
import { SERVER_ENV } from './config/env';
import { ensureDatabaseSeeded } from './database/seed';
import { adminRouter, supportRouter } from './modules/admin/routes';
import { authRouter } from './modules/authentication/routes';
import { ssoRouter } from './modules/authentication/centralSsoDirectory';
import { exportRouter } from './modules/document-export/routes';
import { examinationsRouter } from './modules/examinations/routes';
import { institutionsRouter } from './modules/institutions/routes';
import { integrationsRouter } from './modules/integrations/routes';
import { notificationsRouter } from './modules/notifications/routes';
import { offlineExamRouter } from './modules/offline-exam/routes';
import { onlineExamRouter } from './modules/online-exam/routes';
import { paymentsRouter } from './modules/payments/routes';
import { questionBankRouter } from './modules/question-bank/routes';
import { editorRouter } from './modules/question-editor/routes';
import { generatorRouter } from './modules/question-generator/routes';
import { resultsRouter } from './modules/results/routes';
import { subscriptionsRouter } from './modules/subscriptions/routes';
import { syllabusRouter } from './modules/syllabus/routes';
import { systemConfigRouter } from './modules/system-config/routes';
import { usersRouter } from './modules/users/routes';

export function createQuestionStudioApiRouter(): Router {
  const api = Router();
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/institutions', institutionsRouter);
  api.use('/generator', generatorRouter);
  api.use('/papers', editorRouter);
  api.use('/question-bank', questionBankRouter);
  api.use('/syllabus', syllabusRouter);
  api.use('/export', exportRouter);
  api.use('/subscriptions', subscriptionsRouter);
  api.use('/payments', paymentsRouter);
  api.use('/examinations', examinationsRouter);
  api.use('/online-exam', onlineExamRouter);
  api.use('/offline-exam', offlineExamRouter);
  api.use('/results', resultsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/admin', adminRouter);
  api.use('/support', supportRouter);
  api.use('/integrations', integrationsRouter);
  return api;
}

export { ensureDatabaseSeeded, SERVER_ENV, ssoRouter, systemConfigRouter };
