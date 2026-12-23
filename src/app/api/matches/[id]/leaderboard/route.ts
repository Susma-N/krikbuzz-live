import { NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/server/auth/middleware';
import { ensureBootstrapped } from '@/server/bootstrap';
import { getLeaderboard, getMatchById } from '@/server/db/repository';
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

    const [entries, user] = await Promise.all([
      getLeaderboard(id, 50),
      getAuthUserFromRequest(req),
    ]);

    const me = user ? entries.find((e) => e.userId === user.id) ?? null : null;

    return NextResponse.json({
      matchId: id,
      scoringRules: {
        exact: 10,
        adjacent: 3,
        miss: 0,
        buckets: ['0-5', '6-10', '11+'],
      },
      leaderboard: entries,
      me,
    });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches/:id/leaderboard');
  }
}
