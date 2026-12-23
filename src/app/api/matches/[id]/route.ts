import { NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/server/auth/middleware';
import { ensureBootstrapped } from '@/server/bootstrap';
import {
  getInningsHighlights,
  getLeaderboard,
  getMatchById,
  getNextOpenOver,
  getRecentChatMessages,
  getUserPredictions,
} from '@/server/db/repository';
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

    const user = await getAuthUserFromRequest(req);
    const [highlights, leaderboard, chat, userPredictions] = await Promise.all([
      getInningsHighlights(id, match.cycleNumber),
      getLeaderboard(id, 25),
      getRecentChatMessages(id, 50),
      user ? getUserPredictions(id, user.id) : Promise.resolve([]),
    ]);

    return NextResponse.json({
      match,
      nextOpenOver: getNextOpenOver(match),
      highlights,
      leaderboard,
      chat,
      myPredictions: userPredictions,
    });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches/:id');
  }
}
