import { callGemini, isGeminiConfigured } from './gemini.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: 'rule-filter' | 'gemini';
  fallbackUsed?: boolean;
}

// Fast deterministic safety filter covering profanity, slurs, personal insults,
// harassment, hate speech, threats, Indian English / Tamil-English abuse, and scam spam.
const BLOCKED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(fuck|fucking|fucked|fucker|fuckers|fck|fuk|motherfucker|motherfuckers|shit|bullshit|shitty|bitch|bitches|asshole|assholes|bastard|bastards|dick|dickhead|cocksucker|cunt|slut|whore|retard|retarded|nigger|nigga|faggot|fag|kys|stfu|gtfo|dipshit|jackass|dumbass|scumbag|douchebag|wanker|twat|prick|rapist|pedophile|pedo)\b/i,
    reason: 'Abusive or offensive language is not permitted in fan chat.',
  },
  {
    // Obfuscated profanity / insults (e.g. f*ck, i.d.i.o.t, f u c k)
    regex: /\b(?:f[\W_]*u[\W_]*c[\W_]*k|s[\W_]*h[\W_]*i[\W_]*t|b[\W_]*i[\W_]*t[\W_]*c[\W_]*h|i[\W_]*d[\W_]*i[\W_]*o[\W_]*t|a[\W_]*s[\W_]*s[\W_]*h[\W_]*o[\W_]*l[\W_]*e|f\*+ck|s\*+it|b\*+tch|a\*+hole|id\*+ot)\b/i,
    reason: 'Abusive or offensive language is not permitted in fan chat.',
  },
  {
    // Clear personal insults, harassment, and directed hate
    regex: /\b(idiots?|morons?|imbeciles?|numbskulls?|scum|vermin|parasites?|brainless|worthless)\b/i,
    reason: 'Personal insults and harassment are not permitted in fan chat.',
  },
  {
    regex: /\b(you\s+(?:are|'re|r)\s+(?:an?\s+|such\s+an?\s+|the\s+|total\s+)?(?:idiot|stupid|dumb|fool|loser|clown|pathetic|useless|trash|garbage|jerk|disgusting|ugly|pig|dog|donkey|monkey|shameless|coward|cheater|fraud)|piece\s+of\s+(?:shit|trash|garbage)|son\s+of\s+a\s+bitch|you\s+suck|hate\s+(?:you|u|your\s+guts|all\s+of\s+you)|everyone\s+hates\s+you|nobody\s+likes\s+you|go\s+to\s+hell|drop\s+dead|shut\s+the\s+f\w*\s+up)\b/i,
    reason: 'Personal insults, harassment, or hateful messages are not permitted in fan chat.',
  },
  {
    // Hate speech targeting protected groups
    regex: /\b(go\s+back\s+to\s+your\s+country|death\s+to\s+\w+|all\s+(?:indians|pakistanis|muslims|hindus|christians|tamils|bengalis|blacks|whites)\s+(?:are\s+(?:trash|vermin|terrorists|dogs|evil)|should\s+die))\b/i,
    reason: 'Hate speech is strictly prohibited in fan chat.',
  },
  {
    // Indian English / Hinglish abusive terms (avoiding cricket terms like 'chakka' = six)
    regex: /\b(madarchod|madharchod|behenchod|bhenchod|bhosdike|bhosdi|bsdk|chutiya|chutiye|chut|gaandu|gandu|gaand|gand|harami|haramkhor|randi|kamina|kamine|kutte|kutta|kutti|suar|lodu|lavde|lawde|laude|lund|bhadwa|bhadwe|jhaatu|jhatu|tatti|ullu\s+ka\s+pattha|sala\s+kutta|saala\s+kutta|behen\s+ke\s+lode|maa\s+ki\s+chut|teri\s+maa|apni\s+aukaat)\b/i,
    reason: 'Abusive language is not permitted in fan chat.',
  },
  {
    // Tamil-English (Tanglish) abusive terms (avoiding English words like 'pool' or 'loose')
    regex: /\b(thevdiya|thevidiya|thevudiya|thevdiya\s+paiya|thevidiya\s+paiya|thevudiya\s+paiya|otha|oombu|punda|pundai|pundamavane|poolu|sunni|myru|mayiru|mairu|koothi|koodhi|thayoli|thaiyoli|lavada|lavda|porambokku|porampokku|soothu|suthu|pottai|naaye|naai|eruma|erumai|loos?u|mentalu|kirukku|kirukka|mundam|pannada|seruppu\s+adi|seruppala|pichakara|pichakkara|panni\s+payale|poda\s+punda|podi\s+punda|dei\s+punda|dei\s+loosu|dei\s+naaye)\b/i,
    reason: 'Abusive language is not permitted in fan chat.',
  },
  {
    // Violent threats and self-harm (targeted so banter like 'team will kill it' passes)
    regex: /\b(kill\s+yourself|i\s*(?:will|'ll)\s+kill\s+(?:you|u|him|her|them)|gonna\s+kill\s+(?:you|u|him|her|them)|kill\s+you|murder\s+(?:you|u|him|her|them)|bomb\s+threat|go\s+die|hope\s+you\s+die|wish\s+you\s+(?:were\s+)?dead|you\s+deserve\s+to\s+die|i\s*(?:will|'ll)\s+(?:beat|stab|shoot|hurt|break)\s+(?:you|u|your\s+(?:legs|face|head|bones|neck))|rape|terrorist\s+attack|hang\s+yourself|commit\s+suicide)\b/i,
    reason: 'Violent threats or harmful content are strictly prohibited.',
  },
  {
    regex: /(https?:\/\/\S*(casino|bet365|1xbet|dafabet|parimatch|crypto-airdrop|free-money|telegram\.me|t\.me|wa\.me|bit\.ly|tinyurl\.com)\S*)/i,
    reason: 'Suspicious spam or betting promotion links are not allowed.',
  },
  {
    regex: /\b(fix\s+match|fixed\s+match|dm\s+for\s+tips|guaranteed\s+(?:bet|profit|win)|sure\s+shot\s+betting|satta\s+matka|cricket\s+betting\s+tips|telegram\s+channel\s+for|free\s+crypto|click\s+here\s+to\s+win\s+cash)\b/i,
    reason: 'Betting spam or match-fixing promotions are not allowed.',
  },
];

// Stricter secondary patterns applied as a safe local fallback when Gemini is
// unavailable, errors, or returns malformed/invalid JSON.
const FALLBACK_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(shut\s+up\s+(?:you|u|bro|man|idiot|fool|loser|clown)|stupid\s+(?:fan|person|user|people|guy)|hate\s+(?:this|that)\s+(?:person|guy|fan|user)|you\s+are\s+(?:so\s+)?(?:dumb|awful|horrible|terrible|worst))\b/i,
    reason: 'Message blocked by local safety fallback due to hostile wording.',
  },
  {
    regex: /\b(?:m[\W_]*a[\W_]*d[\W_]*a[\W_]*r[\W_]*c[\W_]*h[\W_]*o[\W_]*d|t[\W_]*h[\W_]*e[\W_]*v[\W_]*d[\W_]*i[\W_]*y[\W_]*a|p[\W_]*u[\W_]*n[\W_]*d[\W_]*a)\b/i,
    reason: 'Abusive language is not permitted in fan chat.',
  },
];

export function normalizeForModeration(text: string): string {
  // Collapse simple leetspeak, repeated whitespace, and 3+ repeated characters used to evade filters
  return text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function runFallbackModeration(
  trimmed: string,
  normalized: string
): ModerationResult {
  for (const rule of FALLBACK_PATTERNS) {
    if (rule.regex.test(trimmed) || rule.regex.test(normalized)) {
      return {
        allowed: false,
        reason: rule.reason,
        source: 'rule-filter',
        fallbackUsed: true,
      };
    }
  }
  return {
    allowed: true,
    source: 'rule-filter',
    fallbackUsed: true,
  };
}

export async function moderateChatMessage(message: string): Promise<ModerationResult> {
  const trimmed = message.trim();
  const normalized = normalizeForModeration(trimmed);

  // Deterministic local filter ALWAYS runs first so Gemini failures or permissive
  // responses can never bypass basic safety enforcement.
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(trimmed) || rule.regex.test(normalized)) {
      return {
        allowed: false,
        reason: rule.reason,
        source: 'rule-filter',
      };
    }
  }

  // Optional Gemini moderation pass when API key is configured
  if (isGeminiConfigured()) {
    const raw = await callGemini({
      systemInstruction:
        'You are a strict sports chat moderator for an all-ages Indian cricket app. ' +
        'Allow normal cricket banter, excitement, cheering, and friendly rivalry. ' +
        'Block hate speech, slurs, profanity, harassment, threats, sexual content, or scam/betting spam. ' +
        'Respond ONLY with JSON: {"allowed": boolean, "reason": string}.',
      prompt: `Moderate this fan chat message: ${JSON.stringify(trimmed)}`,
      jsonMode: true,
      maxOutputTokens: 80,
      temperature: 0.1,
      timeoutMs: 3500,
    });

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (
          parsed !== null &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof (parsed as { allowed?: unknown }).allowed === 'boolean'
        ) {
          const result = parsed as { allowed: boolean; reason?: unknown };
          if (!result.allowed) {
            return {
              allowed: false,
              reason:
                typeof result.reason === 'string' && result.reason.trim().length > 0
                  ? result.reason.trim()
                  : 'Message flagged as inappropriate by AI moderation.',
              source: 'gemini',
            };
          }
          return { allowed: true, source: 'gemini' };
        }
      } catch {
        // Malformed JSON falls through to explicit local fallback decision below
      }
    }

    // Gemini returned null, failed, timed out, or returned malformed/invalid JSON:
    // run safe local fallback instead of silently trusting the failed check.
    return runFallbackModeration(trimmed, normalized);
  }

  return { allowed: true, source: 'rule-filter' };
}
