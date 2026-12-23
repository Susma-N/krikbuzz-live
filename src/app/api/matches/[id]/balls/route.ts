import { NextResponse } from 'next/server';
import { ensureBootstrapped } from '@/server/bootstrap';
import { getBallsSince, getMatchById } from '@/server/db/repository';
import { handleApiError } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureBootstrapped();
    const { id } = await context.params;
    const match = await getMatchById(id);
    if (!match) {
      return NextResponse.json(
        { error: `Match '${id}' not found`, code: 'MATCH_NOT_FOUND' },
        { status: 404 }
      );
    }

    const url = new URL(req.url);
    const sinceRaw = url.searchParams.get('since') ?? '0';
    const since = Number(sinceRaw);
    if (!Number.isFinite(since) || since < 0) {
      return NextResponse.json(
        { error: 'Query parameter "since" must be a non-negative integer.', code: 'INVALID_SINCE' },
        { status: 400 }
      );
    }

    const limitRaw = Number(url.searchParams.get('limit') ?? '500');
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(2000, limitRaw)) : 500;
    const balls = await getBallsSince(id, Math.floor(since), limit);

    return NextResponse.json({
      matchId: id,
      since: Math.floor(since),
      latestSeq: match.lastSeq,
      count: balls.length,
      balls,
    });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches/:id/balls');
  }
}
