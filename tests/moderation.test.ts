import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { moderateChatMessage } from '../src/server/ai/moderation.js';
import { resetConfigCache } from '../src/server/config.js';

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_GEMINI_KEY = process.env.GEMINI_API_KEY;

function mockGeminiResponse(handler: typeof globalThis.fetch) {
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  resetConfigCache();
  globalThis.fetch = handler;
}

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  if (ORIGINAL_GEMINI_KEY === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = ORIGINAL_GEMINI_KEY;
  }
  resetConfigCache();
});

describe('Chat Moderation (Deterministic Local Rules & Safe Gemini Fallback)', () => {
  it('rejects personal insults including "You are an idiot and I hate you" without Gemini', async () => {
    delete process.env.GEMINI_API_KEY;
    resetConfigCache();

    const blockedMessages = [
      'You are an idiot and I hate you',
      'you are such a loser',
      'What a total mor0n',
      'idiiiioooot go away',
      'I really hate u',
      'you are pathetic and useless',
    ];

    for (const msg of blockedMessages) {
      const res = await moderateChatMessage(msg);
      assert.equal(res.allowed, false, `Expected message to be blocked: "${msg}"`);
      assert.equal(res.source, 'rule-filter');
      assert.ok(res.reason && res.reason.length > 0);
    }
  });

  it('rejects clear profanity, threats, Indian English, Tamil-English abuse, and betting spam', async () => {
    delete process.env.GEMINI_API_KEY;
    resetConfigCache();

    const blockedMessages = [
      'what the fuck man',
      'f*ck off',
      'I will kill you after the match',
      'go die already',
      'bomb threat at the stadium',
      'madarchod umpire',
      'dei thevdiya paiya',
      'punda bowler',
      'loosu fan',
      'DM for tips guaranteed profit fixed match',
      'check https://bet365.example/bonus for free cash',
    ];

    for (const msg of blockedMessages) {
      const res = await moderateChatMessage(msg);
      assert.equal(res.allowed, false, `Expected message to be blocked: "${msg}"`);
      assert.equal(res.source, 'rule-filter');
    }
  });

  it('allows normal fan messages, friendly cricket banter, and harmless criticism', async () => {
    delete process.env.GEMINI_API_KEY;
    resetConfigCache();

    const allowedMessages = [
      'What a fantastic match! Come on Mumbai!',
      'Bengaluru got lucky with that edge! Still our game!',
      'That was a loose delivery and he smashed a massive chakka!',
      'Mumbai will kill it in the death overs today!',
      'I hate losing wickets in the powerplay, come on batters!',
      'Bad fielding there, need to tighten up the bowling.',
      'Prize pool looks huge for the finals!',
      'Class shot through the covers, pure timing!',
      'Dei what a catch! Unbelievable energy!',
      'Tough loss today, no losers in a game this close.',
    ];

    for (const msg of allowedMessages) {
      const res = await moderateChatMessage(msg);
      assert.equal(res.allowed, true, `Expected message to be allowed: "${msg}"`);
    }
  });

  it('does not bypass local moderation when Gemini is unavailable, errors, or returns malformed JSON', async () => {
    // 1. Gemini returns HTTP 500 -> local filter still blocks abusive message & fallback catches borderline hostility
    mockGeminiResponse(async () => new Response('Server error', { status: 500 }));
    const blockedOnError = await moderateChatMessage('You are an idiot and I hate you');
    assert.equal(blockedOnError.allowed, false);
    assert.equal(blockedOnError.source, 'rule-filter');

    const borderlineOnError = await moderateChatMessage('Shut up bro, you are so dumb');
    assert.equal(borderlineOnError.allowed, false);
    assert.equal(borderlineOnError.source, 'rule-filter');
    assert.equal(borderlineOnError.fallbackUsed, true);

    const safeOnError = await moderateChatMessage('What a fantastic match! Come on Mumbai!');
    assert.equal(safeOnError.allowed, true);
    assert.equal(safeOnError.fallbackUsed, true);

    // 2. Gemini returns malformed JSON -> safe local fallback runs instead of silently allowing
    mockGeminiResponse(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'not valid json {{{' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const borderlineMalformed = await moderateChatMessage('stupid fan, go away');
    assert.equal(borderlineMalformed.allowed, false);
    assert.equal(borderlineMalformed.source, 'rule-filter');
    assert.equal(borderlineMalformed.fallbackUsed, true);

    const safeMalformed = await moderateChatMessage('What a fantastic match! Come on Mumbai!');
    assert.equal(safeMalformed.allowed, true);
    assert.equal(safeMalformed.fallbackUsed, true);

    // 3. Gemini returns valid JSON with wrong schema (missing boolean `allowed`) -> safe local fallback runs
    mockGeminiResponse(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"allowed":"yes","reason":"bad schema"}' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const borderlineInvalidSchema = await moderateChatMessage('you are so awful');
    assert.equal(borderlineInvalidSchema.allowed, false);
    assert.equal(borderlineInvalidSchema.source, 'rule-filter');
    assert.equal(borderlineInvalidSchema.fallbackUsed, true);

    // 4. Even if Gemini wrongly replies { allowed: true }, local rule filter already blocked the abuse
    mockGeminiResponse(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"allowed":true,"reason":""}' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const stillBlocked = await moderateChatMessage('You are an idiot and I hate you');
    assert.equal(stillBlocked.allowed, false);
    assert.equal(stillBlocked.source, 'rule-filter');
  });

  it('honors valid Gemini rejection when local filter passes', async () => {
    mockGeminiResponse(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: '{"allowed":false,"reason":"Subtle targeted harassment."}' }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const res = await moderateChatMessage('We are watching your address after the game');
    assert.equal(res.allowed, false);
    assert.equal(res.source, 'gemini');
    assert.equal(res.reason, 'Subtle targeted harassment.');
  });
});
