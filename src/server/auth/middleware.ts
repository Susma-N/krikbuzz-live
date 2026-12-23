import { NextResponse } from 'next/server';
import type { AuthUser, UserRole } from '../../lib/types.js';
import { AUTH_COOKIE_NAME, extractBearerToken, verifyAuthToken } from './jwt.js';

function parseCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    if (name === AUTH_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getAuthUserFromRequest(req: Request): Promise<AuthUser | null> {
  const bearer = extractBearerToken(req.headers.get('authorization'));
  const token = bearer || parseCookieToken(req.headers.get('cookie'));
  if (!token) return null;

  const payload = await verifyAuthToken(token);
  if (!payload) return null;

  return {
    id: payload.sub,
    email: payload.email,
    displayName: payload.displayName,
    role: payload.role,
    avatarColor: payload.avatarColor,
    createdAt: '',
  };
}

export type AuthGuardResult =
  | { user: AuthUser; error: null }
  | { user: null; error: NextResponse };

export async function requireAuth(req: Request): Promise<AuthGuardResult> {
  const user = await getAuthUserFromRequest(req);
  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: 'Authentication required. Please sign in to continue.', code: 'UNAUTHORIZED' },
        { status: 401 }
      ),
    };
  }
  return { user, error: null };
}

export async function requireRole(
  req: Request,
  role: UserRole
): Promise<AuthGuardResult> {
  const result = await requireAuth(req);
  if (result.error) return result;
  if (result.user.role !== role) {
    return {
      user: null,
      error: NextResponse.json(
        { error: `Forbidden: ${role} role required for this action.`, code: 'FORBIDDEN' },
        { status: 403 }
      ),
    };
  }
  return result;
}
