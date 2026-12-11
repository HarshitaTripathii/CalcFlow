import { describe, expect, test } from "bun:test";
import {
  detectVoiceCommand,
  evaluateExpression,
  formatNumber,
  normalizeExpression,
  parseSpokenMath,
  prepareExpressionForEvaluation,
  removeLastToken,
  toDisplayExpression,
} from "../../src/utils/mathParser";

function spoken(input: string): string {
  return parseSpokenMath(input).expression;
}

function value(input: string): string {
  return evaluateExpression(parseSpokenMath(input).expression).text;
}

describe("spoken number words", () => {
  test("converts units and tens", () => {
    expect(spoken("seven")).toBe("7");
    expect(spoken("twenty five")).toBe("25");
    expect(spoken("thirty two")).toBe("32");
    expect(spoken("ninety nine")).toBe("99");
    expect(spoken("twenty-five")).toBe("25");
  });

  test("converts hundreds and thousands with and without 'and'", () => {
    expect(spoken("one hundred")).toBe("100");
    expect(spoken("one hundred and five")).toBe("105");
    expect(spoken("one hundred and twenty three")).toBe("123");
    expect(spoken("four hundred twenty")).toBe("420");
    expect(spoken("one thousand two hundred and fifty")).toBe("1250");
    expect(spoken("two million three hundred thousand")).toBe("2300000");
  });

  test("converts spoken decimals", () => {
    expect(spoken("point five")).toBe("0.5");
    expect(spoken("two point five")).toBe("2.5");
    expect(spoken("zero point zero five")).toBe("0.05");
    expect(spoken("three point one four")).toBe("3.14");
    expect(spoken("one hundred point five")).toBe("100.5");
    expect(value("three point one four")).toBe("3.14");
  });

  test("accepts dictation and reduces them to a single number", () => {
    expect(spoken("forty two")).toBe("42");
    expect(value("forty two")).toBe("42");
  });

  test("keeps typed decimals", () => {
    expect(spoken("32.5 plus 0.5")).toBe("32.5 + 0.5");
    expect(value("32.5 plus 0.5")).toBe("33");
  });
});

describe("spoken operators", () => {
  test("maps every required operator phrase to symbols", () => {
    expect(spoken("twelve plus eight")).toBe("12 + 8");
    expect(spoken("twelve add eight")).toBe("12 + 8");
    expect(spoken("twelve minus eight")).toBe("12 - 8");
    expect(spoken("twelve subtract eight")).toBe("12 - 8");
    expect(spoken("twelve times eight")).toBe("12 * 8");
    expect(spoken("twelve into eight")).toBe("12 * 8");
    expect(spoken("twelve multiplied by eight")).toBe("12 * 8");
    expect(spoken("twelve multiplied eight")).toBe("12 * 8");
    expect(spoken("twelve divided by eight")).toBe("12 / 8");
    expect(spoken("twelve divide by eight")).toBe("12 / 8");
    expect(spoken("twelve over eight")).toBe("12 / 8");
    expect(spoken("twelve by eight")).toBe("12 / 8");
    expect(spoken("twelve x eight")).toBe("12 * 8");
  });

  test("maps brackets and powers", () => {
    expect(spoken("open bracket two plus three close bracket times four")).toBe(
      "(2 + 3) * 4",
    );
    expect(spoken("open parenthesis two plus three close parenthesis")).toBe(
      "(2 + 3)",
    );
    expect(spoken("five squared")).toBe("5^2");
    expect(spoken("two to the power of eight")).toBe("2^8");
    expect(spoken("four cubed")).toBe("4^3");
    expect(value("open bracket 2 plus 3 close bracket times open bracket 4 minus 1 close bracket")).toBe(
      "15",
    );
  });

  test("maps percentages", () => {
    expect(spoken("twenty percent of 50")).toBe("20% * 50");
    expect(value("twenty percent of 50")).toBe("10");
    expect(spoken("five percent")).toBe("5%");
    expect(value("five percent")).toBe("0.05");
  });

  test("never leaves English operator words in the expression", () => {
    const expression = spoken(
      "thirty two plus forty seven minus sixty four times two divided by three squared",
    );
    expect(expression).not.toMatch(/plus|minus|times|divide|divided|multiplied|over|by\b/i);
    expect(expression).toContain("+");
    expect(expression).toContain("-");
    expect(expression).toContain("*");
    expect(expression).toContain("/");
    expect(expression).toContain("^2");
  });

  test("honours BODMAS", () => {
    expect(value("two plus three times four")).toBe("14");
    expect(value("two times three plus four")).toBe("10");
    expect(value("open bracket two plus three close bracket times four")).toBe("20");
    expect(value("two plus three to the power of two")).toBe("11");
  });

  test("ignores filler words and trailing punctuation", () => {
    expect(spoken("what is twelve plus eight?")).toBe("12 + 8");
    expect(spoken("please calculate sixty divided by four")).toBe("60 / 4");
  });

  test("supports negative numbers", () => {
    expect(value("negative five plus two")).toBe("-3");
  });

  test("keeps literal operator symbols from speech engines", () => {
    expect(spoken("5 + 5")).toBe("5 + 5");
    expect(spoken("5+5")).toBe("5 + 5");
    expect(spoken("(5+5)*2")).toBe("(5 + 5) * 2");
    expect(spoken("5 − 2")).toBe("5 - 2");
    expect(spoken("20%")).toBe("20%");
    expect(value("5 + 5 + 10")).toBe("20");
    expect(value("(5+5)*2")).toBe("20");
  });
});

describe("contextual grouping", () => {
  test("wraps the preceding expression for 'divide that by'", () => {
    expect(spoken("32 plus 47 minus 64 divide that by 5")).toBe(
      "(32 + 47 - 64) / 5",
    );
    expect(value("32 plus 47 minus 64 divide that by 5")).toBe("3");
  });

  test("wraps for 'divided by this'", () => {
    expect(spoken("32 plus 47 minus 64 divided by this 5")).toBe(
      "(32 + 47 - 64) / 5",
    );
    expect(value("10 plus 20 divided by this 5")).toBe("6");
  });

  test("wraps for 'all divided by' and 'whole divided by'", () => {
    expect(spoken("2 plus 3 all divided by 5")).toBe("(2 + 3) / 5");
    expect(spoken("2 plus 3 whole divided by 5")).toBe("(2 + 3) / 5");
    expect(value("2 plus 3 all divided by 5")).toBe("1");
  });

  test("wraps for 'multiply that by' and 'multiplied by this'", () => {
    expect(spoken("2 plus 3 multiply that by 4")).toBe("(2 + 3) * 4");
    expect(value("2 plus 3 multiply that by 4")).toBe("20");
    expect(spoken("2 plus 3 multiplied by this 4")).toBe("(2 + 3) * 4");
    expect(value("2 plus 3 multiplied by this 4")).toBe("20");
  });

  test("keeps operations after a grouped phrase outside the group", () => {
    expect(spoken("32 plus 47 minus 64 divide that by 5 plus 10")).toBe(
      "(32 + 47 - 64) / 5 + 10",
    );
    expect(value("32 plus 47 minus 64 divide that by 5 plus 10")).toBe("13");
  });
});

describe("Hindi dictation", () => {
  test("converts Devanagari operators and numbers", () => {
    expect(spoken("पाँच जमा दस")).toBe("5 + 10");
    expect(value("पाँच जमा दस")).toBe("15");
    expect(value("पांच प्लस दस")).toBe("15");
    expect(value("दस माइनस तीन")).toBe("7");
    expect(value("दो गुणा तीन")).toBe("6");
    expect(value("दस भाग दो")).toBe("5");
  });

  test("converts Romanised Hindi from smaller offline models", () => {
    expect(spoken("panch jama das")).toBe("5 + 10");
    expect(value("panch jama das")).toBe("15");
    expect(value("battis jama saintalis")).toBe("79");
    expect(value("das ghata teen")).toBe("7");
    expect(value("do guna teen")).toBe("6");
    expect(value("das bhag do")).toBe("5");
  });

  test("handles Hindi compounds, scales, decimals, and digits", () => {
    expect(spoken("बत्तीस जमा सैंतालीस")).toBe("32 + 47");
    expect(value("बत्तीस जमा सैंतालीस")).toBe("79");
    expect(spoken("एक सौ पच्चीस")).toBe("125");
    expect(spoken("दो हज़ार पच्चीस")).toBe("2025");
    expect(spoken("पाँच दशमलव पाँच")).toBe("5.5");
    expect(value("पाँच दशमलव पाँच")).toBe("5.5");
    expect(value("५ जमा १०")).toBe("15");
  });

  test("handles Hindi brackets, percentages, and powers", () => {
    expect(
      spoken("खुला ब्रैकेट दो जमा तीन बंद ब्रैकेट गुणा चार"),
    ).toBe("(2 + 3) * 4");
    expect(value("बीस प्रतिशत का 50")).toBe("10");
    expect(spoken("पाँच वर्ग")).toBe("5^2");
    expect(value("पाँच वर्ग")).toBe("25");
  });

  test("recognises Hindi voice commands", () => {
    expect(detectVoiceCommand("साफ करो")).toBe("clear");
    expect(detectVoiceCommand("साफ़")).toBe("clear");
    expect(detectVoiceCommand("रीसेट करो")).toBe("clear");
    expect(detectVoiceCommand("अंडू")).toBe("undo");
    expect(detectVoiceCommand("पीछे")).toBe("undo");
    expect(detectVoiceCommand("कॉपी करो")).toBe("copy");
    expect(detectVoiceCommand("प्रतिलिपि")).toBe("copy");
  });
});

describe("live partial evaluation", () => {
  test("ignores trailing operators", () => {
    expect(evaluateExpression("32 + 47 +")).toMatchObject({
      value: 79,
      text: "79",
      expression: "32 + 47",
    });
    expect(evaluateExpression("32 + 47 -").text).toBe("79");
    expect(evaluateExpression("32 + 47 *").text).toBe("79");
    expect(evaluateExpression("32 + 47 /").text).toBe("79");
    expect(evaluateExpression("32 +").text).toBe("32");
  });

  test("closes open brackets while speaking", () => {
    expect(prepareExpressionForEvaluation("32 + (47")).toBe("32 + (47)");
    expect(evaluateExpression("32 + (47").text).toBe("79");
    expect(evaluateExpression("(32 + 47").text).toBe("79");
    expect(evaluateExpression("32 + (").text).toBe("32");
  });

  test("returns no result instead of throwing on empty or invalid input", () => {
    expect(evaluateExpression("").text).toBe("");
    expect(evaluateExpression("(").text).toBe("");
    expect(evaluateExpression(")").text).toBe("");
    expect(evaluateExpression("1 / 0").text).toBe("");
    expect(evaluateExpression("hello world").text).toBe("");
  });

  test("formats floating point noise cleanly", () => {
    expect(value("0.1 plus 0.2")).toBe("0.3");
    expect(formatNumber(-0)).toBe("0");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("");
  });

  test("formats large and fractional results", () => {
    expect(evaluateExpression("1 / 3").text).toBe("0.33333333333333");
    expect(value("2 to the power of 10")).toBe("1024");
  });
});

describe("voice commands", () => {
  test("detects clear and reset", () => {
    expect(detectVoiceCommand("clear")).toBe("clear");
    expect(detectVoiceCommand("reset")).toBe("clear");
    expect(detectVoiceCommand("clear everything")).toBe("clear");
    expect(detectVoiceCommand("please clear")).toBe("clear");
  });

  test("detects undo and backspace", () => {
    expect(detectVoiceCommand("undo")).toBe("undo");
    expect(detectVoiceCommand("backspace")).toBe("undo");
    expect(detectVoiceCommand("undo that")).toBe("undo");
  });

  test("detects copy", () => {
    expect(detectVoiceCommand("copy")).toBe("copy");
    expect(detectVoiceCommand("copy the result")).toBe("copy");
    expect(detectVoiceCommand("copy that")).toBe("copy");
  });

  test("does not treat a maths sentence as a command", () => {
    expect(detectVoiceCommand("copy plus five")).toBeNull();
    expect(detectVoiceCommand("clear thirty plus two")).toBeNull();
  });

  test("parseSpokenMath exposes commands separately", () => {
    expect(parseSpokenMath("clear")).toEqual({
      expression: "",
      command: "clear",
      recognized: true,
    });
    expect(parseSpokenMath("copy")).toEqual({
      expression: "",
      command: "copy",
      recognized: true,
    });
  });
});

describe("expression utilities", () => {
  test("normalises display symbols back to an expression", () => {
    expect(normalizeExpression("2 × 3 ÷ 4 − 1")).toBe("2 * 3 / 4 - 1");
    expect(normalizeExpression("  2  +   3 ")).toBe("2 + 3");
    expect(normalizeExpression("2 × nope 3")).toBe("2 * 3");
  });

  test("renders real symbols for display", () => {
    expect(toDisplayExpression("(32 + 47 - 64) / 5")).toBe(
      "(32 + 47 − 64) ÷ 5",
    );
    expect(toDisplayExpression("2*3")).toBe("2×3");
    expect(toDisplayExpression("20% * 50")).toBe("20% × 50");
  });

  test("removes the last token for undo", () => {
    expect(removeLastToken("32 + 47")).toBe("32 +");
    expect(removeLastToken("32 +")).toBe("32");
    expect(removeLastToken("2 + (3 + 4)")).toBe("2 +");
    expect(removeLastToken("5^2")).toBe("5");
    expect(removeLastToken("")).toBe("");
  });
});
