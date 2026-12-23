import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser, UserRole } from '../../lib/types.js';
import { getConfig } from '../config.js';

export const AUTH_COOKIE_NAME = 'kb_token';
const TOKEN_TTL = '7d';

export interface TokenPayload {
  sub: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarColor: string;
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getConfig().jwtSecret);
}

export async function signAuthToken(user: Pick<AuthUser, 'id' | 'email' | 'displayName' | 'role' | 'avatarColor'>): Promise<string> {
  return new SignJWT({
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    avatarColor: user.avatarColor,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(getSecretKey());
}

export async function verifyAuthToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ['HS256'],
    });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.displayName !== 'string' ||
      (payload.role !== 'fan' && payload.role !== 'admin')
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      email: payload.email,
      displayName: payload.displayName,
      role: payload.role,
      avatarColor: typeof payload.avatarColor === 'string' ? payload.avatarColor : '#C8FF00',
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

export function buildAuthCookieHeader(token: string): string {
  const isProd = getConfig().isProduction;
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearCookieHeader(): string {
  return `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
