import { NextResponse } from 'next/server';
import { buildAuthCookieHeader, signAuthToken } from '@/server/auth/jwt';
import { verifyPassword } from '@/server/auth/password';
import { ensureBootstrapped } from '@/server/bootstrap';
import { findUserByEmail } from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { loginSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const input = loginSchema.parse(body);

    const record = await findUserByEmail(input.email);
    if (!record) {
      return NextResponse.json(
        { error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' },
        { status: 401 }
      );
    }

    const ok = await verifyPassword(input.password, record.passwordHash);
    if (!ok) {
      return NextResponse.json(
        { error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' },
        { status: 401 }
      );
    }

    const user = {
      id: record.id,
      email: record.email,
      displayName: record.displayName,
      role: record.role,
      avatarColor: record.avatarColor,
      createdAt: record.createdAt,
    };

    const token = await signAuthToken(user);
    const res = NextResponse.json({ user, token }, { status: 200 });
    res.headers.set('Set-Cookie', buildAuthCookieHeader(token));
    return res;
  } catch (err) {
    return handleApiError(err, 'POST /api/auth/login');
  }
}
