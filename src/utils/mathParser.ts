import { evaluate, format } from "mathjs";

/** Voice commands understood while dictating. */
export type VoiceCommand = "clear" | "undo" | "copy" | null;

export interface ParsedSpeech {
  /** Canonical expression using + - * / ^ % ( ) and digits. */
  expression: string;
  /** A command contained in the utterance, if any. */
  command: VoiceCommand;
  /** True when at least one number or operator was recognised. */
  recognized: boolean;
}

export interface Evaluation {
  /** Numeric value when the (possibly partial) expression is valid. */
  value: number | null;
  /** Display-ready result. Empty when there is nothing valid to show. */
  text: string;
  /** Expression actually evaluated after removing incomplete trailing tokens. */
  expression: string | null;
}

const GROUP_MARKER = "\u0001";
const GROUP_DIVIDE = "groupdivide";
const GROUP_MULTIPLY = "groupmultiply";

const UNIT_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_WORDS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALE_WORDS: Record<string, number> = {
  hundred: 100,
  thousand: 1_000,
  million: 1_000_000,
  billion: 1_000_000_000,
  trillion: 1_000_000_000_000,
};

const DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
};

/**
 * Multi-word phrases are matched before single words. Longest phrases win.
 */
const OPERATOR_PHRASES: Array<{ words: string[]; tokens: string[] }> = [
  { words: ["to", "the", "power", "of"], tokens: ["^"] },
  { words: ["open", "parentheses"], tokens: ["("] },
  { words: ["open", "parenthesis"], tokens: ["("] },
  { words: ["close", "parentheses"], tokens: [")"] },
  { words: ["close", "parenthesis"], tokens: [")"] },
  { words: ["open", "brackets"], tokens: ["("] },
  { words: ["open", "bracket"], tokens: ["("] },
  { words: ["close", "brackets"], tokens: [")"] },
  { words: ["close", "bracket"], tokens: [")"] },
  { words: ["left", "bracket"], tokens: ["("] },
  { words: ["left", "parenthesis"], tokens: ["("] },
  { words: ["right", "bracket"], tokens: [")"] },
  { words: ["right", "parenthesis"], tokens: [")"] },
  { words: ["open", "paren"], tokens: ["("] },
  { words: ["close", "paren"], tokens: [")"] },
  { words: ["multiplied", "by"], tokens: ["*"] },
  { words: ["multiply", "by"], tokens: ["*"] },
  { words: ["divided", "by"], tokens: ["/"] },
  { words: ["divide", "by"], tokens: ["/"] },
  { words: ["percent", "of"], tokens: ["%", "*"] },
  { words: ["percentage", "of"], tokens: ["%", "*"] },
  { words: ["plus"], tokens: ["+"] },
  { words: ["add"], tokens: ["+"] },
  { words: ["minus"], tokens: ["-"] },
  { words: ["subtract"], tokens: ["-"] },
  { words: ["negative"], tokens: ["-"] },
  { words: ["times"], tokens: ["*"] },
  { words: ["multiply"], tokens: ["*"] },
  { words: ["multiplied"], tokens: ["*"] },
  { words: ["into"], tokens: ["*"] },
  { words: ["x"], tokens: ["*"] },
  { words: ["divided"], tokens: ["/"] },
  { words: ["divide"], tokens: ["/"] },
  { words: ["over"], tokens: ["/"] },
  { words: ["by"], tokens: ["/"] },
  { words: ["percent"], tokens: ["%"] },
  { words: ["percentage"], tokens: ["%"] },
  { words: ["squared"], tokens: ["^", "2"] },
  { words: ["cubed"], tokens: ["^", "3"] },
];

/** Lowercase, strip fillers/punctuation and normalise spoken symbols. */
export function normalizeSpoken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[×✕✖]/g, " times ")
    .replace(/[÷∕]/g, " divided by ")
    .replace(/[−–—]/g, " minus ")
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    .replace(/(\d)-(\d)/g, "$1 minus $2")
    .replace(/[,]/g, "")
    .replace(/\b(?:what\s+is|what's|calculate|compute|evaluate|the\s+answer\s+to)\b/g, " ")
    .replace(/\bplease\b/g, " ")
    .replace(/[?!;:]/g, " ")
    .replace(/\.(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function applyGroupPhrases(text: string): string {
  return text
    .replace(
      /\b(?:(?:all|whole|and)\s+)?(?:divide|divided|dividing)\s+(?:(?:that|this|it)\s+by|by\s+(?:that|this|it))\b/g,
      ` ${GROUP_DIVIDE} `,
    )
    .replace(
      /\b(?:all|whole)\s+(?:divide|divided|dividing)\s+by\b/g,
      ` ${GROUP_DIVIDE} `,
    )
    .replace(
      /\b(?:(?:all|whole|and)\s+)?(?:multiply|multiplied|multiplying)\s+(?:(?:that|this|it)\s+by|by\s+(?:that|this|it))\b/g,
      ` ${GROUP_MULTIPLY} `,
    )
    .replace(
      /\b(?:all|whole)\s+(?:multiply|multiplied|multiplying)\s+by\b/g,
      ` ${GROUP_MULTIPLY} `,
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function detectVoiceCommand(input: string): VoiceCommand {
  const text = normalizeSpoken(input);
  if (!text) return null;
  if (/^(?:clear|reset)(?:\s+(?:all|it|everything))?$/.test(text)) return "clear";
  if (/^(?:undo|backspace)(?:\s+(?:that|it|one))?$/.test(text)) return "undo";
  if (/^copy(?:\s+(?:that|it|the\s+result|result))?$/.test(text)) return "copy";
  return null;
}

interface NumberMatch {
  text: string;
  next: number;
}

function readIntegerWords(
  words: string[],
  start: number,
): { value: number; next: number; saw: boolean } {
  let total = 0;
  let current = 0;
  let saw = false;
  let i = start;

  while (i < words.length) {
    const word = words[i]!;
    if (word === "and") {
      if (!saw) break;
      i += 1;
      continue;
    }
    if (word in UNIT_WORDS) {
      current += UNIT_WORDS[word]!;
      saw = true;
      i += 1;
      continue;
    }
    if (word in TENS_WORDS) {
      current += TENS_WORDS[word]!;
      saw = true;
      i += 1;
      continue;
    }
    if (word in SCALE_WORDS) {
      const scale = SCALE_WORDS[word]!;
      if (scale === 100) {
        current = (current || 1) * 100;
      } else {
        total += (current || 1) * scale;
        current = 0;
      }
      saw = true;
      i += 1;
      continue;
    }
    break;
  }

  return { value: total + current, next: i, saw };
}

function readNumberAt(words: string[], start: number): NumberMatch | null {
  const first = words[start];
  if (first === undefined) return null;

  let integerPart: number | null = null;
  let next = start;

  if (/^\d+(?:\.\d+)?$/.test(first)) {
    const value = Number(first);
    // A trailing percent is a separate operator token, so leave it alone.
    integerPart = Math.trunc(value);
    if (Number.isInteger(value)) {
      next = start + 1;
      // Spoken decimals can arrive as "3 point 5".
      if (words[next] === "point") {
        integerPart = Math.trunc(value);
      } else {
        return { text: first, next };
      }
    } else {
      return { text: first, next: start + 1 };
    }
  } else if (first in UNIT_WORDS || first in TENS_WORDS) {
    const parsed = readIntegerWords(words, start);
    if (!parsed.saw) return null;
    integerPart = parsed.value;
    next = parsed.next;
  } else if (first === "point") {
    integerPart = 0;
    next = start;
  } else {
    return null;
  }

  if (words[next] !== "point") {
    return integerPart === null ? null : { text: String(integerPart), next };
  }

  next += 1;
  let fraction = "";
  // Consume single digit words, plus bare digit strings, as decimals.
  while (next < words.length) {
    const word = words[next]!;
    if (word in DIGIT_WORDS) {
      fraction += DIGIT_WORDS[word]!;
      next += 1;
      continue;
    }
    if (/^\d+$/.test(word)) {
      fraction += word;
      next += 1;
      continue;
    }
    break;
  }

  if (!fraction) {
    return integerPart === null ? null : { text: String(integerPart), next };
  }

  return { text: `${integerPart}.${fraction}`, next };
}

function matchPhrase(
  words: string[],
  start: number,
): { tokens: string[]; next: number } | null {
  for (const phrase of OPERATOR_PHRASES) {
    let matches = true;
    for (let offset = 0; offset < phrase.words.length; offset += 1) {
      if (words[start + offset] !== phrase.words[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return { tokens: phrase.tokens, next: start + phrase.words.length };
    }
  }
  return null;
}

function cleanJoin(parts: string[]): string {
  return parts
    .join(" ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+%/g, "%")
    .replace(/\s*\^\s*/g, "^")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Convert spoken math into a canonical expression.
 * Phrases such as "divide that by" wrap everything before them in parentheses.
 */
export function parseSpokenMath(input: string): ParsedSpeech {
  const normalized = normalizeSpoken(input);
  if (!normalized) {
    return { expression: "", command: null, recognized: false };
  }

  const command = detectVoiceCommand(normalized);
  if (command) {
    return { expression: "", command, recognized: true };
  }

  const words = applyGroupPhrases(normalized).split(" ").filter(Boolean);
  const parts: string[] = [];
  let recognized = false;

  for (let i = 0; i < words.length; ) {
    const word = words[i]!;

    if (word === GROUP_DIVIDE || word === GROUP_MULTIPLY) {
      const operator = word === GROUP_DIVIDE ? "/" : "*";
      const preceding = cleanJoin(parts);
      if (preceding) {
        parts.length = 0;
        parts.push(`(${stripTrailingOperators(preceding)})`, operator);
      } else {
        parts.push(operator);
      }
      recognized = true;
      i += 1;
      continue;
    }

    const number = readNumberAt(words, i);
    if (number) {
      parts.push(number.text);
      recognized = true;
      i = number.next;
      continue;
    }

    const phrase = matchPhrase(words, i);
    if (phrase) {
      parts.push(...phrase.tokens);
      recognized = true;
      i = phrase.next;
      continue;
    }

    // Unknown words are ignored so a stray filler never breaks dictation.
    i += 1;
  }

  return { expression: cleanJoin(parts), command: null, recognized };
}

function stripTrailingOperators(expression: string): string {
  return expression
    .replace(/\s+/g, " ")
    .replace(/[\s+\-*/^]+$/, "")
    .trim();
}

/**
 * Normalise any user- or speech-provided expression to the canonical alphabet.
 */
export function normalizeExpression(raw: string): string {
  return raw
    .replace(/[×✕✖]/g, "*")
    .replace(/[÷∕]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(/[^0-9.+\-*/^%()\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pretty symbols for display in the expression field. */
export function toDisplayExpression(expression: string): string {
  return normalizeExpression(expression)
    .replace(/\*/g, "×")
    .replace(/\//g, "÷")
    .replace(/-/g, "−");
}

/**
 * Strip trailing incomplete operators/brackets and close open brackets so a
 * half-spoken sentence still has a live, flicker-free result.
 */
export function prepareExpressionForEvaluation(raw: string): string | null {
  let expression = normalizeExpression(raw);
  if (!expression) return null;

  for (let guard = 0; guard < 100; guard += 1) {
    const before = expression;
    expression = expression
      .replace(/[\s+\-*/^]+$/, "")
      .replace(/\(\s*$/, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (expression === before) break;
  }

  if (!expression) return null;

  let open = 0;
  for (const char of expression) {
    if (char === "(") open += 1;
    if (char === ")") {
      open -= 1;
      if (open < 0) return null;
    }
  }
  if (open > 0) expression += ")".repeat(open);

  if (!/^[0-9.+\-*/^%() ]+$/.test(expression)) return null;
  if (/^[+*/^%]/.test(expression)) return null;
  if (/^[+\-*/^%]+$/.test(expression)) return null;

  return expression;
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return format(value, { precision: 14, notation: "auto" });
}

export function evaluateExpression(raw: string): Evaluation {
  const prepared = prepareExpressionForEvaluation(raw);
  if (!prepared) return { value: null, text: "", expression: null };

  try {
    const result = evaluate(prepared) as unknown;
    if (typeof result !== "number" || !Number.isFinite(result)) {
      return { value: null, text: "", expression: null };
    }
    return { value: result, text: formatNumber(result), expression: prepared };
  } catch {
    return { value: null, text: "", expression: null };
  }
}

/** Remove the last logical token (number, bracket group, or operator). */
export function removeLastToken(raw: string): string {
  let expression = normalizeExpression(raw);
  if (!expression) return "";

  const withoutGroup = expression.replace(/\([^()]*\)\s*$/, "");
  if (withoutGroup !== expression) {
    return withoutGroup.trim();
  }

  expression = expression.replace(/\s+$/, "");

  const withoutNumber = expression.replace(/\^?\s*\d*\.?\d+%?$/, "");
  if (withoutNumber !== expression) {
    return withoutNumber.trim();
  }

  expression = expression.replace(/[()+\-*/^%]\s*$/, "");
  return expression.trim();
}
