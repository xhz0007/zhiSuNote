import { Router } from 'express';
import {
  register,
  login,
  me,
  microsoftLogin,
  microsoftCallback,
  microsoftLogout,
  searchUsers,
} from './auth.controller';
import { requireAuth } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/rateLimit';

export const authRouter = Router();

// Local auth routes (brute-force protected)
authRouter.post('/register', authRateLimiter, register);
authRouter.post('/login', authRateLimiter, login);
authRouter.get('/me', requireAuth, me);
authRouter.get('/users', requireAuth, searchUsers);

// Microsoft Entra ID SSO routes
authRouter.get('/microsoft', microsoftLogin);
authRouter.get('/microsoft/login', microsoftLogin);
authRouter.get('/microsoft/callback', microsoftCallback);
authRouter.post('/microsoft/logout', microsoftLogout);
