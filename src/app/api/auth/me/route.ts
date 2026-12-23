import { NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/server/auth/middleware';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await getAuthUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  return NextResponse.json({ user }, { status: 200 });
}
