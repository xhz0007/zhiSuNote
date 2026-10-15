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

export const authRouter = Router();

// Local auth routes
authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.get('/me', requireAuth, me);
authRouter.get('/users', requireAuth, searchUsers);

// Microsoft Entra ID SSO routes
authRouter.get('/microsoft', microsoftLogin);
authRouter.get('/microsoft/login', microsoftLogin);
authRouter.get('/microsoft/callback', microsoftCallback);
authRouter.post('/microsoft/logout', microsoftLogout);
