import { NextResponse } from 'next/server';
import { ensureBootstrapped } from '@/server/bootstrap';
import { listMatches } from '@/server/db/repository';
import { handleApiError } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureBootstrapped();
    const matches = await listMatches();
    return NextResponse.json({ matches }, { status: 200 });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches');
  }
}
