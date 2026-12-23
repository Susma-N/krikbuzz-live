import { NextResponse } from 'next/server';
import { moderateChatMessage } from '@/server/ai/moderation';
import { requireAuth } from '@/server/auth/middleware';
import { ensureBootstrapped } from '@/server/bootstrap';
import {
  getMatchById,
  getRecentChatMessages,
  saveChatMessage,
} from '@/server/db/repository';
import { handleApiError } from '@/server/http';
import { getRealtimeBus } from '@/server/realtime/bus';
import { checkChatRateLimit } from '@/server/security/rate-limit';
import { chatSchema } from '@/server/validation/schemas';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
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
    const messages = await getRecentChatMessages(id, 60);
    return NextResponse.json({ matchId: id, messages });
  } catch (err) {
    return handleApiError(err, 'GET /api/matches/:id/chat');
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
    const match = await getMatchById(id);
    if (!match) {
      return NextResponse.json(
        { error: `Match '${id}' not found`, code: 'MATCH_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Rate limit: strictly max 5 messages per 10 seconds per user
    const rate = checkChatRateLimit(auth.user.id);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Rate limit exceeded: max 5 messages every 10 seconds. Please wait ${rate.retryAfterSeconds}s.`,
          code: 'RATE_LIMITED',
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const input = chatSchema.parse(body);

    // AI + deterministic moderation — abusive content MUST return HTTP 422
    const mod = await moderateChatMessage(input.message);
    if (!mod.allowed) {
      return NextResponse.json(
        {
          error: mod.reason || 'Message blocked by moderation policy.',
          code: 'MODERATION_BLOCKED',
          moderationSource: mod.source,
        },
        { status: 422 }
      );
    }

    const saved = await saveChatMessage({
      matchId: id,
      user: auth.user,
      message: input.message,
    });

    getRealtimeBus().publish(id, saved);

    return NextResponse.json({ message: saved }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'POST /api/matches/:id/chat');
  }
}
