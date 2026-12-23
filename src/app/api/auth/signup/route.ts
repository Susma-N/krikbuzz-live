import { NextResponse } from 'next/server';
import { buildAuthCookieHeader, signAuthToken } from '@/server/auth/jwt';
import { hashPassword } from '@/server/auth/password';
import { ensureBootstrapped } from '@/server/bootstrap';
import { createUser } from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { signupSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const input = signupSchema.parse(body);

    // Server-side role enforcement: public signup ALWAYS assigns 'fan' role
    const passwordHash = await hashPassword(input.password);
    const user = await createUser({
      email: input.email,
      displayName: input.displayName,
      passwordHash,
      role: 'fan',
    });

    const token = await signAuthToken(user);
    const res = NextResponse.json(
      { user, token },
      { status: 201 }
    );
    res.headers.set('Set-Cookie', buildAuthCookieHeader(token));
    return res;
  } catch (err) {
    return handleApiError(err, 'POST /api/auth/signup');
  }
}
