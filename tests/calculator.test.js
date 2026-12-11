import test from "node:test";
import assert from "node:assert/strict";
import {
  backspaceExpression,
  evaluateExpression,
  formatExpression,
  formatNumber,
  prepareExpression,
  safeEvaluate,
  tokenize,
} from "../js/calculator.js";

function close(actual, expected, epsilon = 1e-10) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${actual} to be close to ${expected}`,
  );
}

test("empty input has no value", () => {
  assert.equal(evaluateExpression(""), null);
  assert.equal(evaluateExpression("   "), null);
  assert.equal(evaluateExpression("", { partial: true }), null);
});

test("respects operator precedence", () => {
  assert.equal(evaluateExpression("2+3*4"), 14);
  assert.equal(evaluateExpression("(2+3)*4"), 20);
  assert.equal(evaluateExpression("10-6/2"), 7);
  assert.equal(evaluateExpression("8/4/2"), 1);
});

test("supports decimals and scientific notation", () => {
  close(evaluateExpression("0.1+0.2"), 0.30000000000000004);
  assert.equal(evaluateExpression(".5+.25"), 0.75);
  assert.equal(evaluateExpression("1e3+2"), 1002);
  assert.equal(evaluateExpression("2e3"), 2000);
  close(evaluateExpression("2e"), 2 * Math.E);
});

test("supports unary signs and powers", () => {
  assert.equal(evaluateExpression("-2^2"), -4);
  assert.equal(evaluateExpression("2^-3"), 0.125);
  assert.equal(evaluateExpression("2^3^2"), 512);
  assert.equal(evaluateExpression("(-2)^2"), 4);
  assert.equal(evaluateExpression("3--2"), 5);
});

test("auto-closes brackets", () => {
  assert.equal(evaluateExpression("2*(3+4"), 14);
  assert.equal(evaluateExpression("((2+3)"), 5);
  assert.equal(prepareExpression("2*(3+4"), "2*(3+4)");
});

test("evaluates partial expressions without flicker", () => {
  assert.equal(evaluateExpression("5 +", { partial: true }), 5);
  assert.equal(evaluateExpression("2*(3+", { partial: true }), 6);
  assert.equal(evaluateExpression("5 *", { partial: true }), 5);
  assert.equal(evaluateExpression("5 ^", { partial: true }), 5);
  assert.equal(prepareExpression("2*(3+", { partial: true }), "2*(3)");
});

test("handles percentages like a calculator", () => {
  assert.equal(evaluateExpression("50%"), 0.5);
  assert.equal(evaluateExpression("200 + 10%"), 220);
  assert.equal(evaluateExpression("200 - 10%"), 180);
  assert.equal(evaluateExpression("200 * 10%"), 20);
  assert.equal(evaluateExpression("200 / 10%"), 2000);
  assert.equal(evaluateExpression("200 + (10%)"), 220);
  assert.equal(evaluateExpression("200 + -10%"), 180);
  close(evaluateExpression("10% + 10%"), 0.2);
});

test("supports factorials", () => {
  assert.equal(evaluateExpression("0!"), 1);
  assert.equal(evaluateExpression("5!"), 120);
  assert.equal(evaluateExpression("3!^2"), 36);
  assert.equal(evaluateExpression("2^3!"), 64);
  assert.throws(() => evaluateExpression("(-1)!"));
  assert.throws(() => evaluateExpression("4.5!"));
});

test("supports functions in degrees and radians", () => {
  assert.equal(evaluateExpression("sqrt(9)"), 3);
  close(evaluateExpression("sin(30)", { angleMode: "DEG" }), 0.5);
  close(evaluateExpression("sin(90)", { angleMode: "DEG" }), 1);
  close(evaluateExpression("sin(pi/2)", { angleMode: "RAD" }), 1);
  close(evaluateExpression("cos(0)"), 1);
  close(evaluateExpression("asin(0.5)", { angleMode: "DEG" }), 30);
  close(evaluateExpression("atan(1)", { angleMode: "DEG" }), 45);
  assert.equal(evaluateExpression("log(100)"), 2);
  close(evaluateExpression("ln(e)"), 1);
  assert.equal(evaluateExpression("abs(-7)"), 7);
  assert.throws(() => evaluateExpression("sqrt(-1)"));
  assert.throws(() => evaluateExpression("log(0)"));
  assert.throws(() => evaluateExpression("asin(2)"));
});

test("supports constants and implicit multiplication", () => {
  assert.equal(evaluateExpression("2(3+4)"), 14);
  assert.equal(evaluateExpression("(2+3)(4)"), 20);
  assert.equal(evaluateExpression("2pi"), 2 * Math.PI);
  assert.equal(evaluateExpression("2e"), 2 * Math.E);
  close(evaluateExpression("2sin(30)", { angleMode: "DEG" }), 1);
});

test("rejects invalid expressions and non-finite results", () => {
  assert.throws(() => evaluateExpression("2+*3"));
  assert.throws(() => evaluateExpression(")"));
  assert.throws(() => evaluateExpression("1/0"));
  assert.throws(() => evaluateExpression("unknown(2)"));
  assert.throws(() => evaluateExpression("sin"));
  assert.throws(() => evaluateExpression("2..3"));
});

test("accepts unary plus", () => {
  assert.equal(evaluateExpression("2++3"), 5);
});

test("safeEvaluate returns a result object", () => {
  assert.deepEqual(safeEvaluate("2+2"), { ok: true, value: 4 });
  const failed = safeEvaluate("2+*2");
  assert.equal(failed.ok, false);
  assert.equal(typeof failed.error, "string");
});

test("tokenizer handles numbers, names, and operators", () => {
  const tokens = tokenize("2.5*pi + sin(30)");
  assert.deepEqual(
    tokens.map((token) => token.type),
    [
      "number",
      "operator",
      "name",
      "operator",
      "name",
      "leftParen",
      "number",
      "rightParen",
    ],
  );
});

test("formats results cleanly", () => {
  assert.equal(formatNumber(0.30000000000000004), "0.3");
  assert.equal(formatNumber(1 / 3), "0.333333333333");
  assert.equal(formatNumber(1234567.89), "1,234,567.89");
  assert.equal(formatNumber(1234567.89, { group: false }), "1234567.89");
  assert.equal(formatNumber(1e20), "1e20");
  assert.equal(formatNumber(1e-10), "1e-10");
  assert.equal(formatNumber(-0), "0");
  assert.equal(formatNumber(Number.POSITIVE_INFINITY), "Error");
});

test("formats expressions with real symbols", () => {
  assert.equal(formatExpression("2*3+sqrt(9)-pi"), "2×3+√(9)−π");
  assert.equal(formatExpression("10/4"), "10÷4");
});

test("backspace removes the last token", () => {
  assert.equal(backspaceExpression("5 + 10"), "5 + 1");
  assert.equal(backspaceExpression("5 +"), "5");
  assert.equal(backspaceExpression("sin("), "");
  assert.equal(backspaceExpression("sqrt("), "");
  assert.equal(backspaceExpression(""), "");
});
