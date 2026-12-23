import { NextResponse } from 'next/server';
import { buildClearCookieHeader } from '@/server/auth/jwt';

export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', buildClearCookieHeader());
  return res;
}
