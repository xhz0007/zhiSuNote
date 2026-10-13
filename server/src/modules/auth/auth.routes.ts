import { Router } from 'express';
import {
  register,
  login,
  me,
  microsoftLogin,
  microsoftCallback,
  microsoftLogout,
  mockSsoLogin,
} from './auth.controller';
import { requireAuth } from '../../middleware/auth';

export const authRouter = Router();

// Local auth routes
authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.get('/me', requireAuth, me);

// Microsoft Entra ID SSO routes
authRouter.get('/microsoft', microsoftLogin);
authRouter.get('/microsoft/callback', microsoftCallback);
authRouter.post('/microsoft/logout', microsoftLogout);

// Test / Automated Verification route for SSO account linking
authRouter.post('/mock-sso', mockSsoLogin);
