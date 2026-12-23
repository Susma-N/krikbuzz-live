import { NextResponse } from 'next/server';
import { askTheMatch } from '@/server/ai/ask';
import { ensureBootstrapped } from '@/server/bootstrap';
import {
  getInningsHighlights,
  getMatchById,
  getRecentCycleBalls,
} from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { askSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

export async function POST(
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

    const body = await req.json();
    const input = askSchema.parse(body);

    const [balls, highlights] = await Promise.all([
      getRecentCycleBalls(id, match.cycleNumber, 400),
      getInningsHighlights(id, match.cycleNumber),
    ]);

    const result = await askTheMatch(input.question, match, balls, highlights);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, 'POST /api/matches/:id/ask');
  }
}
