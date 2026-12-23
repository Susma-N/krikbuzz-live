import { NextResponse } from 'next/server';
import { requireAuth } from '@/server/auth/middleware';
import { ensureBootstrapped } from '@/server/bootstrap';
import {
  createPrediction,
  getMatchById,
  getNextOpenOver,
  getUserPredictions,
} from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { predictionSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureBootstrapped();
    const auth = await requireAuth(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const match = await getMatchById(id);
    if (!match) {
      return NextResponse.json(
        { error: `Match '${id}' not found`, code: 'MATCH_NOT_FOUND' },
        { status: 404 }
      );
    }

    const predictions = await getUserPredictions(id, auth.user.id);
    return NextResponse.json({
      matchId: id,
      nextOpenOver: getNextOpenOver(match),
      predictions,
    });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches/:id/predictions');
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureBootstrapped();
    const auth = await requireAuth(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const body = await req.json();
    const input = predictionSchema.parse(body);

    const prediction = await createPrediction({
      matchId: id,
      userId: auth.user.id,
      bucket: input.bucket,
      overNumber: input.overNumber,
      innings: input.innings,
    });

    return NextResponse.json({ prediction }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'POST /api/matches/:id/predictions');
  }
}
