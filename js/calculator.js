const FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "sqrt",
  "ln",
  "log",
  "abs",
]);

const FUNCTION_PREFIXES = [
  "sqrt(",
  "asin(",
  "acos(",
  "atan(",
  "sin(",
  "cos(",
  "tan(",
  "log(",
  "ln(",
  "abs(",
];

class PercentValue {
  constructor(value) {
    this.value = value;
  }
}

function isPercent(value) {
  return value instanceof PercentValue;
}

function toNumber(value) {
  return isPercent(value) ? value.value / 100 : value;
}

function addValues(left, right, sign) {
  if (isPercent(left) && isPercent(right)) {
    return toNumber(left) + sign * toNumber(right);
  }
  if (isPercent(right)) {
    const base = toNumber(left);
    return base + (sign * base * right.value) / 100;
  }
  return toNumber(left) + sign * toNumber(right);
}

function multiplyValues(left, right) {
  return toNumber(left) * toNumber(right);
}

function divideValues(left, right) {
  return toNumber(left) / toNumber(right);
}

function powerValues(left, right) {
  return Math.pow(toNumber(left), toNumber(right));
}

function negateValue(value) {
  return isPercent(value) ? new PercentValue(-value.value) : -value;
}

function percentValue(value) {
  return new PercentValue(toNumber(value));
}

function factorialValue(value) {
  const number = toNumber(value);
  if (!Number.isInteger(number) || number < 0 || number > 170) {
    throw new Error("Factorial needs a whole number from 0 to 170");
  }
  let result = 1;
  for (let index = 2; index <= number; index += 1) {
    result *= index;
  }
  return result;
}

function toRadians(value, angleMode) {
  return angleMode === "DEG" ? (value * Math.PI) / 180 : value;
}

function fromRadians(value, angleMode) {
  return angleMode === "DEG" ? (value * 180) / Math.PI : value;
}

function applyFunction(name, value, angleMode) {
  const number = toNumber(value);
  switch (name) {
    case "sin":
      return Math.sin(toRadians(number, angleMode));
    case "cos":
      return Math.cos(toRadians(number, angleMode));
    case "tan":
      return Math.tan(toRadians(number, angleMode));
    case "asin":
      if (number < -1 || number > 1) throw new Error("asin needs a value from -1 to 1");
      return fromRadians(Math.asin(number), angleMode);
    case "acos":
      if (number < -1 || number > 1) throw new Error("acos needs a value from -1 to 1");
      return fromRadians(Math.acos(number), angleMode);
    case "atan":
      return fromRadians(Math.atan(number), angleMode);
    case "sqrt":
      if (number < 0) throw new Error("Square root needs a non-negative number");
      return Math.sqrt(number);
    case "ln":
      if (number <= 0) throw new Error("ln needs a positive number");
      return Math.log(number);
    case "log":
      if (number <= 0) throw new Error("log needs a positive number");
      return Math.log10(number);
    case "abs":
      return Math.abs(number);
    default:
      throw new Error(`Unknown function: ${name}`);
  }
}

function normalizeSymbols(input) {
  return String(input)
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/π/g, "pi")
    .replace(/,/g, "");
}

function isDigit(character) {
  return character >= "0" && character <= "9";
}

export function tokenize(input) {
  const source = normalizeSymbols(input);
  const tokens = [];
  let index = 0;

  while (index < source.length) {
    const character = source[index];

    if (/\s/.test(character)) {
      index += 1;
      continue;
    }

    if (isDigit(character) || character === ".") {
      const start = index;
      let digits = 0;
      let dot = false;

      while (index < source.length) {
        const next = source[index];
        if (isDigit(next)) {
          digits += 1;
          index += 1;
          continue;
        }
        if (next === "." && !dot) {
          dot = true;
          index += 1;
          continue;
        }
        break;
      }

      if (digits === 0) throw new Error("Invalid number");
      if (source[index] === ".") throw new Error("Invalid number");

      // Support scientific notation such as 1e3, but leave a lone "e" as the
      // Euler constant for expressions like "2e".
      if (source[index] === "e" || source[index] === "E") {
        let lookahead = index + 1;
        if (source[lookahead] === "+" || source[lookahead] === "-") {
          lookahead += 1;
        }
        if (isDigit(source[lookahead])) {
          lookahead += 1;
          while (isDigit(source[lookahead])) lookahead += 1;
          index = lookahead;
        }
      }

      const raw = source.slice(start, index);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error("Invalid number");
      tokens.push({ type: "number", value });
      continue;
    }

    if (/[a-zA-Z]/.test(character)) {
      const start = index;
      while (index < source.length && /[a-zA-Z]/.test(source[index])) {
        index += 1;
      }
      tokens.push({
        type: "name",
        value: source.slice(start, index).toLowerCase(),
      });
      continue;
    }

    if ("+-*/^%!".includes(character)) {
      tokens.push({ type: "operator", value: character });
      index += 1;
      continue;
    }

    if (character === "(") {
      tokens.push({ type: "leftParen" });
      index += 1;
      continue;
    }

    if (character === ")") {
      tokens.push({ type: "rightParen" });
      index += 1;
      continue;
    }

    throw new Error(`Unknown character: ${character}`);
  }

  return tokens;
}

class Parser {
  constructor(tokens, angleMode) {
    this.tokens = tokens;
    this.position = 0;
    this.angleMode = angleMode;
  }

  peek() {
    return this.tokens[this.position];
  }

  matchOperator(value) {
    const token = this.peek();
    if (token?.type === "operator" && token.value === value) {
      this.position += 1;
      return true;
    }
    return false;
  }

  matchLeftParen() {
    if (this.peek()?.type === "leftParen") {
      this.position += 1;
      return true;
    }
    return false;
  }

  matchRightParen() {
    if (this.peek()?.type === "rightParen") {
      this.position += 1;
      return true;
    }
    return false;
  }

  startsPrimary() {
    const token = this.peek();
    return Boolean(
      token &&
        (token.type === "number" ||
          token.type === "name" ||
          token.type === "leftParen"),
    );
  }

  parse() {
    const value = this.parseExpression();
    if (this.position < this.tokens.length) {
      throw new Error("Unexpected input");
    }
    return value;
  }

  parseExpression() {
    let value = this.parseTerm();
    while (true) {
      if (this.matchOperator("+")) {
        value = addValues(value, this.parseTerm(), 1);
      } else if (this.matchOperator("-")) {
        value = addValues(value, this.parseTerm(), -1);
      } else {
        return value;
      }
    }
  }

  parseTerm() {
    let value = this.parseUnary();
    while (true) {
      if (this.matchOperator("*")) {
        value = multiplyValues(value, this.parseUnary());
      } else if (this.matchOperator("/")) {
        value = divideValues(value, this.parseUnary());
      } else if (this.startsPrimary()) {
        // Implicit multiplication: 2(3 + 4), 2pi, sin(30)cos(30).
        value = multiplyValues(value, this.parseUnary());
      } else {
        return value;
      }
    }
  }

  parseUnary() {
    if (this.matchOperator("+")) return this.parseUnary();
    if (this.matchOperator("-")) return negateValue(this.parseUnary());
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.matchOperator("^")) {
      return powerValues(base, this.parseUnary());
    }
    return base;
  }

  parsePostfix() {
    let value = this.parsePrimary();
    while (true) {
      if (this.matchOperator("!")) {
        value = factorialValue(value);
      } else if (this.matchOperator("%")) {
        value = percentValue(value);
      } else {
        return value;
      }
    }
  }

  parsePrimary() {
    const token = this.peek();
    if (!token) throw new Error("Missing value");

    if (token.type === "number") {
      this.position += 1;
      return token.value;
    }

    if (token.type === "leftParen") {
      this.position += 1;
      const value = this.parseExpression();
      if (!this.matchRightParen()) throw new Error("Missing closing bracket");
      return value;
    }

    if (token.type === "name") {
      this.position += 1;
      if (token.value === "pi") return Math.PI;
      if (token.value === "e") return Math.E;
      if (!FUNCTIONS.has(token.value)) {
        throw new Error(`Unknown name: ${token.value}`);
      }
      if (!this.matchLeftParen()) {
        throw new Error(`${token.value} needs brackets`);
      }
      const argument = this.parseExpression();
      if (!this.matchRightParen()) throw new Error("Missing closing bracket");
      return applyFunction(token.value, argument, this.angleMode);
    }

    throw new Error("Unexpected input");
  }
}

export function prepareExpression(input, { partial = false } = {}) {
  let expression = normalizeSymbols(input).trim();
  if (!expression) return null;

  if (partial) {
    let previous = "";
    while (expression !== previous) {
      previous = expression;
      expression = expression
        .replace(/\s+$/, "")
        .replace(/[+\-*/^]\s*$/, "")
        .replace(/\(\s*$/, "")
        .trim();
    }
  }

  let open = 0;
  for (const character of expression) {
    if (character === "(") open += 1;
    if (character === ")") {
      open -= 1;
      if (open < 0) throw new Error("Extra closing bracket");
    }
  }
  expression += ")".repeat(open);

  return expression || null;
}

export function evaluateExpression(
  input,
  { angleMode = "DEG", partial = false } = {},
) {
  const prepared = prepareExpression(input, { partial });
  if (!prepared) return null;

  const tokens = tokenize(prepared);
  const parser = new Parser(tokens, angleMode);
  const value = toNumber(parser.parse());

  if (!Number.isFinite(value)) {
    throw new Error("Result is not a finite number");
  }
  return value;
}

export function safeEvaluate(input, options) {
  try {
    return { ok: true, value: evaluateExpression(input, options) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid expression",
    };
  }
}

export function formatNumber(value, { group = true } = {}) {
  if (!Number.isFinite(value)) return "Error";

  let number = Number(value.toPrecision(12));
  if (Object.is(number, -0)) number = 0;

  const absolute = Math.abs(number);
  if (absolute !== 0 && (absolute >= 1e12 || absolute < 1e-9)) {
    return number
      .toExponential(6)
      .replace(/\.?0+e/, "e")
      .replace("e+", "e");
  }

  let text = String(number);
  if (text.includes("e")) return text;
  if (!group) return text;

  const negative = text.startsWith("-");
  if (negative) text = text.slice(1);
  const [whole, fraction] = text.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${
    fraction !== undefined ? `.${fraction}` : ""
  }`;
}

export function formatExpression(expression) {
  return String(expression)
    .replace(/sqrt\(/g, "√(")
    .replace(/\bpi\b/g, "π")
    .replace(/\*/g, "×")
    .replace(/\//g, "÷")
    .replace(/-/g, "−");
}

export function backspaceExpression(expression) {
  let value = String(expression).replace(/\s+$/, "");
  if (!value) return "";

  const functionPrefix = FUNCTION_PREFIXES.find((prefix) =>
    value.endsWith(prefix),
  );
  if (functionPrefix) {
    return value.slice(0, -functionPrefix.length).replace(/\s+$/, "");
  }

  return value.slice(0, -1).replace(/\s+$/, "");
}
