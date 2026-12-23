import type { AskResponse, BallEvent, InningsHighlight, MatchSummary } from '../../lib/types.js';
import { callGemini, isGeminiConfigured } from './gemini.js';

interface MatchFactSheet {
  matchId: string;
  title: string;
  venue: string;
  status: string;
  tossSummary: string;
  currentInnings: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultSummary: string | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  totalBallsRecorded: number;
  innings1: {
    team: string;
    score: string;
    overs: string;
    runRate: number;
    fours: number;
    sixes: number;
    extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
    topBatters: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; out: boolean }>;
    topBowlers: Array<{ name: string; wickets: number; runs: number; overs: string; economy: number }>;
  };
  innings2: MatchFactSheet['innings1'] | null;
  bestOver: { innings: number; overNumber: number; runs: number; wickets: number } | null;
  recentBalls: Array<{ seq: number; over: string; event: string; striker: string; bowler: string; runs: number; wicket: boolean }>;
  highlights: Array<{ innings: number; title: string; summary: string }>;
}

// Explicit guard against questions clearly outside stored match data
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain forecast|temperature|humidity|wind speed)\b/i,
  /\b(birthdate|birthday|age|wife|husband|salary|net worth|contract|instagram|twitter|height)\b/i,
  /\b(world cup|ipl \d{4}|last season|career runs|career wickets|head[- ]to[- ]head|all[- ]time)\b/i,
  /\b(next match|schedule tomorrow|ticket price|who will win|predict the winner|betting|odds|dream11|fantasy)\b/i,
  /\b(virat|rohit|dhoni|bumrah|sachin|kohli|sharma|hardik|pandya|babar|stokes|cummins)\b/i,
  /\b(prime minister|president|stock price|bitcoin|movie|recipe|capital of)\b/i,
];

function isClearlyOutOfScope(question: string, match: MatchSummary): boolean {
  const lower = question.toLowerCase();
  const knownNames = [
    ...match.state.innings1.batters.map((b) => b.name.toLowerCase()),
    ...match.state.innings1.bowlers.map((b) => b.name.toLowerCase()),
    ...(match.state.innings2?.batters.map((b) => b.name.toLowerCase()) ?? []),
    ...(match.state.innings2?.bowlers.map((b) => b.name.toLowerCase()) ?? []),
  ];
  for (const pat of OUT_OF_SCOPE_PATTERNS) {
    if (pat.test(lower)) {
      // Allow if user somehow named an actual player in this match for non-bio questions
      if (pat.source.includes('virat|rohit') && knownNames.some((n) => lower.includes(n))) {
        continue;
      }
      return true;
    }
  }
  return false;
}

function buildFactSheet(
  match: MatchSummary,
  balls: BallEvent[],
  highlights: InningsHighlight[]
): MatchFactSheet {
  const i1 = match.state.innings1;
  const i2 = match.state.innings2;

  const summarizeInnings = (inn: typeof i1): MatchFactSheet['innings1'] => ({
    team: `${inn.battingTeam.name} (${inn.battingTeam.code})`,
    score: `${inn.runs}/${inn.wickets}`,
    overs: inn.overs,
    runRate: inn.runRate,
    fours: inn.fours,
    sixes: inn.sixes,
    extras: inn.extras,
    topBatters: [...inn.batters]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 6)
      .map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        out: b.isOut,
      })),
    topBowlers: [...inn.bowlers]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 6)
      .map((b) => ({
        name: b.name,
        wickets: b.wickets,
        runs: b.runs,
        overs: b.overs,
        economy: b.economy,
      })),
  });

  const bestOver =
    match.state.overTotals.length > 0
      ? [...match.state.overTotals].sort((a, b) => b.runs - a.runs)[0]
      : null;

  return {
    matchId: match.id,
    title: match.title,
    venue: `${match.venue}, ${match.city}`,
    status: match.status,
    tossSummary: match.tossSummary,
    currentInnings: match.currentInnings,
    target: match.state.target,
    runsNeeded: match.state.runsNeeded,
    ballsRemaining: match.state.ballsRemaining,
    requiredRunRate: match.state.requiredRunRate,
    resultSummary: match.resultSummary,
    striker: match.state.striker,
    nonStriker: match.state.nonStriker,
    bowler: match.state.bowler,
    totalBallsRecorded: balls.length,
    innings1: summarizeInnings(i1),
    innings2: i2 ? summarizeInnings(i2) : null,
    bestOver,
    recentBalls: balls.slice(-12).map((b) => ({
      seq: b.seq,
      over: b.overLabel,
      event: b.eventLabel,
      striker: b.striker,
      bowler: b.bowler,
      runs: b.totalRuns,
      wicket: b.isWicket,
    })),
    highlights: highlights.map((h) => ({
      innings: h.innings,
      title: h.title,
      summary: h.summary,
    })),
  };
}

function answerLocallyGrounded(
  question: string,
  match: MatchSummary,
  facts: MatchFactSheet
): AskResponse {
  const q = question.toLowerCase();
  const activeInnings = match.currentInnings === 2 && match.state.innings2
    ? match.state.innings2
    : match.state.innings1;

  if (isClearlyOutOfScope(question, match)) {
    return {
      question,
      answer:
        "I can't answer that from the stored match data for Krikbuzz Live. I only answer questions grounded in recorded ball-by-ball events, scoreboard stats, players, and highlights from this match.",
      grounded: true,
      refused: true,
      source: 'local-grounded',
      evidence: [`Stored deliveries: ${facts.totalBallsRecorded}`, `Match: ${match.title}`],
    };
  }

  if (facts.totalBallsRecorded === 0 && !/toss|venue|where|teams|title|playing/.test(q)) {
    return {
      question,
      answer:
        'No deliveries have been bowled yet in this match cycle, so match statistics are not available yet. Once balls are recorded, ask me about scores, run rates, batters, bowlers, extras, or overs!',
      grounded: true,
      refused: true,
      source: 'local-grounded',
      evidence: [`Match status: ${match.status}`, '0 deliveries recorded'],
    };
  }

  // Venue / Toss
  if (/toss|venue|stadium|where|city/.test(q)) {
    return {
      question,
      answer: `${match.title} is being played at ${facts.venue}. ${match.tossSummary}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Venue: ${facts.venue}`, `Toss: ${match.tossSummary}`],
    };
  }

  // Target / chase
  if (/target|need|required|rrr|chase/.test(q)) {
    if (match.state.target === null) {
      return {
        question,
        answer: `The first innings is still in progress (${facts.innings1.team} ${facts.innings1.score} in ${facts.innings1.overs} overs), so a target has not been set yet.`,
        grounded: true,
        refused: false,
        source: 'local-grounded',
        evidence: [`Innings 1: ${facts.innings1.score} (${facts.innings1.overs})`],
      };
    }
    return {
      question,
      answer: `The target is ${match.state.target}. ${activeInnings.battingTeam.name} need ${match.state.runsNeeded ?? 0} runs from ${match.state.ballsRemaining ?? 0} balls (RRR ${match.state.requiredRunRate?.toFixed(2) ?? '0.00'}).`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [
        `Target: ${match.state.target}`,
        `Current score: ${activeInnings.runs}/${activeInnings.wickets}`,
      ],
    };
  }

  // Extras (wides, no-balls, byes, leg-byes)
  if (/extra|wide|no[- ]?ball|bye|leg[- ]?bye/.test(q)) {
    const e = activeInnings.extras;
    return {
      question,
      answer: `In innings ${activeInnings.innings}, ${activeInnings.battingTeam.name} have ${e.total} total extras: ${e.wides} wides, ${e.noBalls} no-balls, ${e.byes} byes, and ${e.legByes} leg-byes.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Extras total: ${e.total}`, `WD ${e.wides}, NB ${e.noBalls}, B ${e.byes}, LB ${e.legByes}`],
    };
  }

  // Boundaries
  if (/four|six|boundar|4s|6s/.test(q)) {
    return {
      question,
      answer: `In innings ${activeInnings.innings}, ${activeInnings.battingTeam.name} have hit ${activeInnings.fours} fours and ${activeInnings.sixes} sixes so far.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Fours: ${activeInnings.fours}`, `Sixes: ${activeInnings.sixes}`],
    };
  }

  // Top scorer / batter
  if (/top scorer|highest scorer|most runs|leading batter|best batter|bat/.test(q)) {
    const allBatters = [
      ...match.state.innings1.batters,
      ...(match.state.innings2?.batters ?? []),
    ].sort((a, b) => b.runs - a.runs);
    const top = allBatters[0];
    if (!top) {
      return {
        question,
        answer: 'No batting figures are available yet from the stored match data.',
        grounded: true,
        refused: true,
        source: 'local-grounded',
        evidence: [],
      };
    }
    return {
      question,
      answer: `${top.name} is the leading run-scorer with ${top.runs} runs off ${top.balls} balls (SR ${top.strikeRate.toFixed(1)}, ${top.fours} fours, ${top.sixes} sixes). Currently at the crease: ${match.state.striker}* and ${match.state.nonStriker}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Top batter: ${top.name} ${top.runs}(${top.balls})`],
    };
  }

  // Top bowler / wickets
  if (/bowler|wicket|bowling|most wickets|economy/.test(q)) {
    const allBowlers = [
      ...match.state.innings1.bowlers,
      ...(match.state.innings2?.bowlers ?? []),
    ].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
    const top = allBowlers[0];
    if (!top) {
      return {
        question,
        answer: 'No bowling figures are available yet from the stored match data.',
        grounded: true,
        refused: true,
        source: 'local-grounded',
        evidence: [],
      };
    }
    return {
      question,
      answer: `${top.name} leads the bowling figures with ${top.wickets}/${top.runs} in ${top.overs} overs (economy ${top.economy.toFixed(2)}). ${activeInnings.wickets} wicket${activeInnings.wickets === 1 ? '' : 's'} have fallen in the current innings. Current bowler: ${match.state.bowler}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Top bowler: ${top.name} ${top.wickets}/${top.runs} (${top.overs})`],
    };
  }

  // Best / biggest over
  if (/best over|biggest over|highest over|most expensive/.test(q)) {
    if (!facts.bestOver) {
      return {
        question,
        answer: 'No full over has completed yet, so I cannot determine the highest-scoring over from stored data.',
        grounded: true,
        refused: true,
        source: 'local-grounded',
        evidence: [`Current overs: ${activeInnings.overs}`],
      };
    }
    return {
      question,
      answer: `The highest-scoring completed over so far is Over ${facts.bestOver.overNumber} of Innings ${facts.bestOver.innings}, which yielded ${facts.bestOver.runs} runs and ${facts.bestOver.wickets} wicket${facts.bestOver.wickets === 1 ? '' : 's'}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`Over ${facts.bestOver.overNumber} (Inn ${facts.bestOver.innings}): ${facts.bestOver.runs} runs`],
    };
  }

  // Last ball / recent balls
  if (/last ball|recent|latest|previous ball|what just happened/.test(q)) {
    const recent = facts.recentBalls.slice(-5);
    const summary = recent
      .map((b) => `${b.over}: ${b.event} (${b.striker} off ${b.bowler})`)
      .join('; ');
    return {
      question,
      answer: `Latest deliveries recorded: ${summary}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: recent.map((b) => `#${b.seq} ${b.over} → ${b.event}`),
    };
  }

  // Highlights
  if (/highlight|summary|recap|turning point/.test(q)) {
    if (facts.highlights.length > 0) {
      const text = facts.highlights.map((h) => `• ${h.title}: ${h.summary}`).join(' ');
      return {
        question,
        answer: `Stored innings highlights: ${text}`,
        grounded: true,
        refused: false,
        source: 'local-grounded',
        evidence: facts.highlights.map((h) => h.title),
      };
    }
    return {
      question,
      answer: `No innings highlights have been generated yet because the first innings is still live. Current score: ${activeInnings.battingTeam.name} ${activeInnings.runs}/${activeInnings.wickets} (${activeInnings.overs} overs, RR ${activeInnings.runRate.toFixed(2)}).`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [`${activeInnings.battingTeam.code} ${activeInnings.runs}/${activeInnings.wickets} (${activeInnings.overs})`],
    };
  }

  // Specific player stats lookup grounded strictly in stored batting/bowling records
  const allBatters = [
    ...match.state.innings1.batters,
    ...(match.state.innings2?.batters ?? []),
  ];
  const allBowlers = [
    ...match.state.innings1.bowlers,
    ...(match.state.innings2?.bowlers ?? []),
  ];
  const matchedBatter = allBatters.find((b) => q.includes(b.name.toLowerCase()));
  const matchedBowler = allBowlers.find((b) => q.includes(b.name.toLowerCase()));
  if (matchedBatter || matchedBowler) {
    const parts: string[] = [];
    const evidence: string[] = [];
    if (matchedBatter) {
      parts.push(
        `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (SR ${matchedBatter.strikeRate.toFixed(1)}, ${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, ${matchedBatter.isOut ? matchedBatter.dismissal || 'out' : 'not out'}).`
      );
      evidence.push(`${matchedBatter.name}: ${matchedBatter.runs}(${matchedBatter.balls})`);
    }
    if (matchedBowler) {
      parts.push(
        `${matchedBowler.name} has bowled ${matchedBowler.overs} overs taking ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'} for ${matchedBowler.runs} runs (economy ${matchedBowler.economy.toFixed(2)}).`
      );
      evidence.push(`${matchedBowler.name}: ${matchedBowler.wickets}/${matchedBowler.runs} (${matchedBowler.overs})`);
    }
    return {
      question,
      answer: parts.join(' '),
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence,
    };
  }

  // Score / run rate / status
  if (/score|run rate|crr|over|status|who is batting|who is bowling|creese|crease/.test(q)) {
    const extraLine =
      match.state.target !== null
        ? ` Chasing ${match.state.target}, needing ${match.state.runsNeeded ?? 0} off ${match.state.ballsRemaining ?? 0} balls.`
        : '';
    return {
      question,
      answer: `${activeInnings.battingTeam.name} are ${activeInnings.runs}/${activeInnings.wickets} in ${activeInnings.overs} overs (CRR ${activeInnings.runRate.toFixed(2)}).${extraLine} Batters: ${match.state.striker}* and ${match.state.nonStriker}. Bowler: ${match.state.bowler}.`,
      grounded: true,
      refused: false,
      source: 'local-grounded',
      evidence: [
        `${activeInnings.battingTeam.code} ${activeInnings.runs}/${activeInnings.wickets}`,
        `Overs: ${activeInnings.overs}`,
        `CRR: ${activeInnings.runRate.toFixed(2)}`,
      ],
    };
  }

  // Default: explicitly refuse rather than fabricating!
  return {
    question,
    answer:
      "I can't answer that from the available match data. Try asking about the current score, run rate, target, batters, bowlers, extras (wides/no-balls/byes/leg-byes), boundaries, best over, recent deliveries, or innings highlights.",
    grounded: true,
    refused: true,
    source: 'local-grounded',
    evidence: [`Stored deliveries: ${facts.totalBallsRecorded}`],
  };
}

export async function askTheMatch(
  question: string,
  match: MatchSummary,
  balls: BallEvent[],
  highlights: InningsHighlight[]
): Promise<AskResponse> {
  const facts = buildFactSheet(match, balls, highlights);

  if (isClearlyOutOfScope(question, match)) {
    return answerLocallyGrounded(question, match, facts);
  }

  if (isGeminiConfigured()) {
    const raw = await callGemini({
      systemInstruction:
        'You are "Ask the Match" inside Krikbuzz Live. ' +
        'STRICT RULES:\n' +
        '1. Answer ONLY using the exact stored match JSON facts provided.\n' +
        '2. NEVER invent, guess, or recall external statistics, players, schedules, biographies, weather, or predictions.\n' +
        '3. If the question cannot be answered strictly from the JSON facts, set "refused": true and clearly say you cannot answer from available match data.\n' +
        '4. Respond ONLY as JSON: {"answer": string, "refused": boolean, "evidence": string[]}.',
      prompt: `Question: ${question}\n\nStored Match Facts JSON:\n${JSON.stringify(facts)}`,
      jsonMode: true,
      maxOutputTokens: 260,
      temperature: 0.1,
      timeoutMs: 6500,
    });

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as {
          answer?: string;
          refused?: boolean;
          evidence?: string[];
        };
        if (
          parsed !== null &&
          typeof parsed === 'object' &&
          typeof parsed.answer === 'string' &&
          parsed.answer.trim().length > 0 &&
          typeof parsed.refused === 'boolean'
        ) {
          return {
            question,
            answer: parsed.answer.trim(),
            grounded: true,
            refused: parsed.refused,
            source: 'gemini',
            evidence: Array.isArray(parsed.evidence)
              ? parsed.evidence.slice(0, 4).map(String)
              : [],
          };
        }
      } catch {
        // Fall through to deterministic grounded responder
      }
    }
  }

  return answerLocallyGrounded(question, match, facts);
}
