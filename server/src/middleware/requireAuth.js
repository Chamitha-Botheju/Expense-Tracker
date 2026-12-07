import { fromNodeHeaders } from 'better-auth/node';
import auth from '../config/auth.js';
import { ensureDefaultFinancialSpace } from '../services/onboardingService.js';

export async function requireAuth(req, res, next) {
  try {
    const sessionData = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionData || !sessionData.user || !sessionData.session) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required',
      });
    }

    const defaultSpace = await ensureDefaultFinancialSpace(sessionData.user.id);

    req.user = sessionData.user;
    req.session = sessionData.session;
    req.defaultSpace = defaultSpace;

    return next();
  } catch (error) {
    console.error('Authentication middleware error:', error.message);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to verify authentication session',
    });
  }
}

export default requireAuth;
