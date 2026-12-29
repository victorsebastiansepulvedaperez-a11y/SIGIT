import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { AuthAccessError, syncFirebaseUserProfile } from '../db/seed.ts';
import type { UserProfile, UserRole } from '../domain/types.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  user?: UserProfile;
}

export async function verifyAndSyncBearer(token: string): Promise<{
  decoded: DecodedIdToken;
  profile: UserProfile;
}> {
  const decoded = await adminAuth.verifyIdToken(token);
  const profile = await syncFirebaseUserProfile(
    decoded.uid,
    decoded.email ?? '',
    typeof decoded.name === 'string' ? decoded.name : undefined
  );
  return { decoded, profile };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión con Google para continuar.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de sesión vacío.' });
    return;
  }

  try {
    const { decoded, profile } = await verifyAndSyncBearer(token);
    req.firebaseUser = decoded;
    req.user = profile;
    next();
  } catch (error) {
    if (error instanceof AuthAccessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    const errCode = (error as { code?: string })?.code ?? '';
    if (errCode.startsWith('auth/')) {
      res.status(401).json({ error: 'Sesión de Google expirada o inválida.' });
      return;
    }
    console.error('Authentication or database sync failed:', error);
    res.status(500).json({ error: 'Error al validar la sesión con el servidor.' });
  }
};

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'No tienes permisos suficientes para esta operación.' });
      return;
    }
    next();
  };
}
