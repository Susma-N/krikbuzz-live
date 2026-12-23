import type { BallEvent } from '../../lib/types.js';
import { callGemini, isGeminiConfigured } from './gemini.js';

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(seed) % items.length];
}

/**
 * Instant, zero-latency one-line commentary used when committing every ball
 * so live ball broadcasting is NEVER blocked by external AI latency.
 */
export function buildTemplateCommentary(ball: Omit<BallEvent, 'commentary' | 'commentarySource' | 'createdAt' | 'id' | 'seq' | 'match'> & { seq?: number }): string {
  const seed = (ball.seq ?? 0) + ball.inningsLegalBalls + ball.inningsRuns + ball.overNumber * 7;
  const { striker, bowler, runsOffBat, extraType, extraRuns, isWicket, wicketType, batterOut, isFreeHit } = ball;

  if (isWicket) {
    const outName = batterOut ?? striker;
    if (wicketType === 'bowled') {
      return pick([
        `Timber! ${bowler} crashes through ${outName}'s defence and lights up the stumps!`,
        `Clean bowled! ${bowler} beats ${outName} on the inside edge — absolute seed!`,
        `Middle stump flattened! ${outName} walks back as ${bowler} roars in celebration.`,
      ], seed);
    }
    if (wicketType === 'lbw') {
      return pick([
        `Plumb in front! ${bowler} traps ${outName} right in front of the pegs — finger goes up!`,
        `Given LBW! ${outName} misses the flick and ${bowler} strikes immediately.`,
      ], seed);
    }
    if (wicketType === 'run out') {
      return pick([
        `Direct hit! ${outName} is caught miles short of the crease — chaotic running!`,
        `Run out! Smart glovework ends ${outName}'s stay right when pressure was building.`,
      ], seed);
    }
    if (wicketType === 'stumped') {
      return pick([
        `Lightning fast hands! ${outName} dances down, misses, and is stumped by a mile!`,
        `Stumped! ${bowler} drags ${outName} out of the crease and the bails fly off.`,
      ], seed);
    }
    return pick([
      `Gone! ${outName} skies ${bowler} straight to the fielder — massive breakthrough!`,
      `In the air... and taken! ${bowler} sends ${outName} packing with a slick catch.`,
      `Edged and snaffled! ${bowler} gets the big fish as ${outName} departs.`,
    ], seed);
  }

  if (extraType === 'wide') {
    return extraRuns > 1
      ? `Wide down the leg side from ${bowler}, and they sneak extra runs too — ${extraRuns} added.`
      : pick([
          `Wide ball! ${bowler} strays outside the tramline, gift run to the batting side.`,
          `Drifted too wide from ${bowler}; umpire stretches the arms wide.`,
          `Slightly off radar from ${bowler}, called wide — extra delivery coming up.`,
        ], seed);
  }

  if (extraType === 'noball') {
    const batNote = runsOffBat > 0 ? ` and ${striker} punches it for ${runsOffBat}!` : '!';
    return `No-ball! ${bowler} oversteps${batNote} Free hit coming up next delivery!`;
  }

  if (extraType === 'bye') {
    return `Beats batter and keeper! They alertly steal ${extraRuns} bye${extraRuns > 1 ? 's' : ''}.`;
  }

  if (extraType === 'legbye') {
    return `Clips the pad off ${bowler} and rolls square — ${extraRuns} leg-bye${extraRuns > 1 ? 's' : ''} taken.`;
  }

  const fhPrefix = isFreeHit ? 'FREE HIT! ' : '';

  if (runsOffBat === 6) {
    return `${fhPrefix}${pick([
      `MASSIVE SIX! ${striker} launches ${bowler} high into the night sky and over the ropes!`,
      `Into the stands! ${striker} picks the length early and dispatches ${bowler} for six!`,
      `Maximum! Crisp bat swing from ${striker} — the crowd erupts after that towering strike!`,
    ], seed)}`;
  }

  if (runsOffBat === 4) {
    return `${fhPrefix}${pick([
      `Cracking four! ${striker} threads the gap off ${bowler} — pure timing.`,
      `FOUR! Short and punished by ${striker}, racing across the turf to the fence.`,
      `Glorious stroke! ${striker} leans into ${bowler} and finds the rope with ease.`,
    ], seed)}`;
  }

  if (runsOffBat === 3) {
    return `${fhPrefix}Superb placement by ${striker} into the deep pocket — hard running yields three!`;
  }

  if (runsOffBat === 2) {
    return `${fhPrefix}${pick([
      `Driven into the gap by ${striker}, brisk sprint between the wickets for a couple.`,
      `Tucked nicely off the hip by ${striker} — two runs added to the total.`,
    ], seed)}`;
  }

  if (runsOffBat === 1) {
    return `${fhPrefix}${pick([
      `Neat nudge into the off side by ${striker}, rotates the strike smoothly.`,
      `Worked away off the pads by ${striker} for a controlled single.`,
      `Smart tap and run from ${striker} to keep the scoreboard ticking.`,
    ], seed)}`;
  }

  return `${fhPrefix}${pick([
    `Dot ball! Tight line from ${bowler}, ${striker} respects it back down the pitch.`,
    `Good bounce and carry from ${bowler} — beaten outside off! No run.`,
    `Solid defence from ${striker}; ${bowler} builds pressure with a dot.`,
  ], seed)}`;
}

/**
 * Asynchronously upgrades a committed ball's commentary using Gemini AI.
 * Strictly non-blocking — called in the background after the ball is saved & broadcast.
 */
export async function generateGeminiCommentary(ball: BallEvent): Promise<string | null> {
  if (!isGeminiConfigured()) return null;

  const prompt = [
    `Write ONE vivid, punchy cricket commentary sentence (max 22 words, no hashtags, no emojis, no invented stats).`,
    `Facts:`,
    `- Over: ${ball.overLabel} (Innings ${ball.innings})`,
    `- Striker: ${ball.striker}`,
    `- Bowler: ${ball.bowler}`,
    `- Event: ${ball.eventLabel}`,
    `- Total runs on ball: ${ball.totalRuns} (bat: ${ball.runsOffBat}, extra: ${ball.extraType ?? 'none'} ${ball.extraRuns})`,
    `- Wicket: ${ball.isWicket ? `${ball.wicketType} (${ball.batterOut})` : 'no'}`,
    `- Free hit: ${ball.isFreeHit ? 'yes' : 'no'}`,
    `- Team score after ball: ${ball.battingTeamCode} ${ball.inningsRuns}/${ball.inningsWickets}`,
  ].join('\n');

  const raw = await callGemini({
    systemInstruction:
      'You are an original Indian T20 cricket broadcaster. Return only a single crisp commentary line grounded strictly in the provided facts.',
    prompt,
    maxOutputTokens: 70,
    temperature: 0.7,
    timeoutMs: 4500,
  });

  if (!raw) return null;
  // Ensure strictly one concise line
  return raw.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').slice(0, 220);
}
