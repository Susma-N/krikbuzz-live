import type { BallEvent, InningsSnapshot, MatchSummary } from '../../lib/types.js';
import { callGemini, isGeminiConfigured } from './gemini.js';

export interface GeneratedHighlight {
  title: string;
  summary: string;
  statBadge: string;
  source: 'template' | 'gemini';
}

function buildTemplateHighlights(
  innings: InningsSnapshot,
  balls: BallEvent[]
): GeneratedHighlight[] {
  const inningsBalls = balls.filter((b) => b.innings === innings.innings);
  const topBatter = [...innings.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...innings.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs
  )[0];

  // Find biggest over
  const overRunsMap = new Map<number, number>();
  for (const b of inningsBalls) {
    overRunsMap.set(b.overNumber, (overRunsMap.get(b.overNumber) ?? 0) + b.totalRuns);
  }
  let bestOverNum = 1;
  let bestOverRuns = 0;
  for (const [over, runs] of overRunsMap.entries()) {
    if (runs > bestOverRuns) {
      bestOverRuns = runs;
      bestOverNum = over;
    }
  }

  const h1: GeneratedHighlight = {
    title: `${innings.battingTeam.code} posted ${innings.runs}/${innings.wickets}`,
    summary: `Finished at ${innings.runRate.toFixed(2)} runs per over across ${innings.overs} overs with ${innings.fours} fours and ${innings.sixes} sixes.`,
    statBadge: `${innings.runs}/${innings.wickets} (${innings.overs})`,
    source: 'template',
  };

  const h2: GeneratedHighlight = topBatter
    ? {
        title: `${topBatter.name} led the charge`,
        summary: `Top-scored for ${innings.battingTeam.name} with ${topBatter.runs} off ${topBatter.balls} balls (SR ${topBatter.strikeRate.toFixed(1)}, ${topBatter.fours}x4, ${topBatter.sixes}x6).`,
        statBadge: `${topBatter.runs} (${topBatter.balls})`,
        source: 'template',
      }
    : {
        title: `Biggest over swung momentum`,
        summary: `Over ${bestOverNum} produced ${bestOverRuns} runs to shift the innings tempo.`,
        statBadge: `OV ${bestOverNum}: ${bestOverRuns}r`,
        source: 'template',
      };

  const h3: GeneratedHighlight =
    topBowler && topBowler.wickets > 0
      ? {
          title: `${topBowler.name} struck key blows`,
          summary: `Returned ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (Econ ${topBowler.economy.toFixed(2)}) for ${innings.bowlingTeam.name}. Over ${bestOverNum} was the costliest (${bestOverRuns} runs).`,
          statBadge: `${topBowler.wickets}/${topBowler.runs}`,
          source: 'template',
        }
      : {
          title: `Over ${bestOverNum} lit up the scoreboard`,
          summary: `${innings.battingTeam.name} exploded for ${bestOverRuns} runs in Over ${bestOverNum}. Extras contributed ${innings.extras.total} runs overall.`,
          statBadge: `${bestOverRuns} RUNS`,
          source: 'template',
        };

  return [h1, h2, h3];
}

/**
 * Generates strictly 3 data-grounded highlights when an innings concludes.
 */
export async function generateInningsHighlights(
  match: MatchSummary,
  inningsNum: 1 | 2,
  balls: BallEvent[]
): Promise<GeneratedHighlight[]> {
  const innings = inningsNum === 1 ? match.state.innings1 : match.state.innings2;
  if (!innings) {
    return [
      { title: 'Innings complete', summary: 'Match state saved.', statBadge: 'END', source: 'template' },
      { title: 'Ready for next phase', summary: 'Transitioning innings.', statBadge: 'LIVE', source: 'template' },
      { title: 'Stats recorded', summary: 'All deliveries persisted.', statBadge: 'DB', source: 'template' },
    ];
  }

  const fallback = buildTemplateHighlights(innings, balls);
  if (!isGeminiConfigured()) return fallback;

  const topBatters = [...innings.batters]
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 3)
    .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes }));
  const topBowlers = [...innings.bowlers]
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 3)
    .map((b) => ({ name: b.name, wickets: b.wickets, runs: b.runs, overs: b.overs }));

  const raw = await callGemini({
    systemInstruction:
      'You generate exactly 3 crisp cricket innings highlights strictly from provided JSON facts. ' +
      'Never invent numbers or players. Return ONLY JSON array of 3 objects with keys: title, summary, statBadge.',
    prompt: JSON.stringify({
      innings: inningsNum,
      battingTeam: innings.battingTeam.name,
      bowlingTeam: innings.bowlingTeam.name,
      score: `${innings.runs}/${innings.wickets}`,
      overs: innings.overs,
      runRate: innings.runRate,
      fours: innings.fours,
      sixes: innings.sixes,
      extras: innings.extras,
      topBatters,
      topBowlers,
    }),
    jsonMode: true,
    maxOutputTokens: 320,
    temperature: 0.4,
    timeoutMs: 6000,
  });

  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Array<{ title?: string; summary?: string; statBadge?: string }>;
    if (Array.isArray(parsed) && parsed.length === 3) {
      return parsed.map((item, idx) => ({
        title: String(item.title || fallback[idx].title).slice(0, 80),
        summary: String(item.summary || fallback[idx].summary).slice(0, 220),
        statBadge: String(item.statBadge || fallback[idx].statBadge).slice(0, 24),
        source: 'gemini' as const,
      }));
    }
  } catch {
    // Use grounded fallback
  }

  return fallback;
}
