import {
  backspaceExpression,
  formatExpression,
  formatNumber,
  safeEvaluate,
} from "./calculator.js";

const STORAGE_KEYS = {
  history: "calcflow.history.v1",
  scientific: "calcflow.scientific.v1",
  angle: "calcflow.angle.v1",
};

const MAX_HISTORY = 40;

const expressionEl = document.querySelector("#expression");
const resultEl = document.querySelector("#result");
const statusEl = document.querySelector("#status");
const copyButton = document.querySelector("#copyButton");
const scientificToggle = document.querySelector("#scientificToggle");
const scientificPad = document.querySelector("#scientificPad");
const historyToggle = document.querySelector("#historyToggle");
const historyPanel = document.querySelector("#historyPanel");
const historyList = document.querySelector("#historyList");
const historyEmpty = document.querySelector("#historyEmpty");
const clearHistoryButton = document.querySelector("#clearHistory");
const angleToggle = document.querySelector("#angleToggle");
const ansButton = document.querySelector("#ansButton");
const toastEl = document.querySelector("#toast");

let expression = "";
let justEvaluated = false;
let currentResultRaw = "";
let lastAnswer = null;
let history = loadHistory();
let historyOpen = false;
let scientific = loadBoolean(STORAGE_KEYS.scientific, false);
let angleMode = loadAngle();
let toastTimer = null;
let copiedTimer = null;

lastAnswer = history.length > 0 ? Number(history[0].result) : null;

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The calculator still works if storage is blocked.
  }
}

function loadBoolean(key, fallback) {
  const value = readStorage(key);
  if (value === null) return fallback;
  return value === "true";
}

function loadAngle() {
  return readStorage(STORAGE_KEYS.angle) === "RAD" ? "RAD" : "DEG";
}

function loadHistory() {
  try {
    const raw = readStorage(STORAGE_KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry) =>
          entry &&
          typeof entry.expression === "string" &&
          typeof entry.result === "string" &&
          typeof entry.display === "string" &&
          Number.isFinite(Number(entry.result)),
      )
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveHistory() {
  writeStorage(STORAGE_KEYS.history, JSON.stringify(history));
}

function savePreference(key, value) {
  writeStorage(key, String(value));
}

function openCount(value) {
  let count = 0;
  for (const character of value) {
    if (character === "(") count += 1;
    if (character === ")") count -= 1;
  }
  return count;
}

function endsWithOperator(value) {
  return /[+\-*/^]\s*$/.test(value);
}

function lastVisibleCharacter(value) {
  return value.trimEnd().slice(-1);
}

function isValueEnd(value) {
  return /[0-9)!%]/.test(lastVisibleCharacter(value)) ||
    /(?:pi|e)$/.test(value.trimEnd());
}

function clearStatus() {
  statusEl.textContent = "";
  statusEl.classList.remove("error");
  resultEl.classList.remove("error");
}

function setStatus(message) {
  statusEl.textContent = message;
  statusEl.classList.add("error");
}

function updateControls() {
  scientificToggle.setAttribute("aria-pressed", String(scientific));
  historyToggle.setAttribute("aria-expanded", String(historyOpen));
  angleToggle.textContent = angleMode;
  scientificPad.hidden = !scientific;
  historyPanel.hidden = !historyOpen;
}

function refresh() {
  clearStatus();
  expressionEl.textContent = expression ? formatExpression(expression) : "";

  if (!expression) {
    resultEl.textContent = "0";
    currentResultRaw = "";
    copyButton.disabled = true;
    return;
  }

  const preview = safeEvaluate(expression, {
    angleMode,
    partial: true,
  });

  if (preview.ok && preview.value !== null) {
    currentResultRaw = formatNumber(preview.value, { group: false });
    resultEl.textContent = formatNumber(preview.value);
    copyButton.disabled = false;
  } else {
    currentResultRaw = "";
    resultEl.textContent = "";
    copyButton.disabled = true;
  }
}

function showError() {
  currentResultRaw = "";
  resultEl.textContent = "Error";
  resultEl.classList.add("error");
  copyButton.disabled = true;
  setStatus("That expression can’t be calculated.");
}

function insertText(text) {
  if (justEvaluated) {
    if (text === "%" || text === "!" || text === "^2") {
      expression = currentResultRaw || formatNumber(lastAnswer ?? 0, { group: false });
    } else {
      expression = "";
    }
    justEvaluated = false;
  }

  if (text === ")") {
    if (openCount(expression) <= 0) return;
    expression += text;
    refresh();
    return;
  }

  if (text === "%" || text === "!") {
    if (!isValueEnd(expression)) return;
    expression += text;
    refresh();
    return;
  }

  if (text === ".") {
    const lastNumber = expression.split(/[^0-9.]/).pop() ?? "";
    if (lastNumber.includes(".")) return;
    if (
      !expression ||
      endsWithOperator(expression) ||
      /[(*]$/.test(expression)
    ) {
      expression += "0.";
    } else if (/[0-9]$/.test(expression)) {
      expression += ".";
    } else if (
      /[)!%]$/.test(expression) ||
      /(?:pi|e)$/.test(expression.trimEnd())
    ) {
      return;
    } else {
      expression += ".";
    }
    refresh();
    return;
  }

  if (/^[0-9]$/.test(text)) {
    if (/[)!%]$/.test(expression) || /(?:pi|e)$/.test(expression.trimEnd())) {
      expression += "*";
    }
    expression += text;
    refresh();
    return;
  }

  if (text === "(") {
    if (isValueEnd(expression)) expression += "*";
    expression += "(";
    refresh();
    return;
  }

  if (/^[a-zA-Z]/.test(text)) {
    if (isValueEnd(expression)) expression += "*";
    expression += text;
    refresh();
    return;
  }

  if (text === "^2") {
    expression += text;
    refresh();
    return;
  }

  expression += text;
  refresh();
}

function insertOperator(operator) {
  if (justEvaluated) {
    expression = `${currentResultRaw || formatNumber(lastAnswer ?? 0, { group: false })} ${operator} `;
    justEvaluated = false;
    refresh();
    return;
  }

  if (!expression) {
    if (operator === "-") {
      expression = "-";
      refresh();
    }
    return;
  }

  if (endsWithOperator(expression)) {
    expression = expression.replace(/[+\-*/^]\s*$/, operator);
    expression = `${expression.trimEnd()} `;
    refresh();
    return;
  }

  if (expression.endsWith("(")) {
    if (operator === "-") {
      expression += "-";
      refresh();
    }
    return;
  }

  expression = `${expression.trimEnd()} ${operator} `;
  refresh();
}

function calculate() {
  if (!expression || justEvaluated) return;

  const evaluation = safeEvaluate(expression, { angleMode });
  if (!evaluation.ok || evaluation.value === null) {
    showError();
    return;
  }

  lastAnswer = evaluation.value;
  currentResultRaw = formatNumber(evaluation.value, { group: false });
  resultEl.textContent = formatNumber(evaluation.value);
  copyButton.disabled = false;
  justEvaluated = true;
  clearStatus();
  addHistory(expression.trim(), evaluation.value);
}

function clearAll() {
  expression = "";
  justEvaluated = false;
  currentResultRaw = "";
  refresh();
}

function backspace() {
  if (justEvaluated) justEvaluated = false;
  expression = backspaceExpression(expression);
  refresh();
}

function addHistory(entryExpression, value) {
  const result = formatNumber(value, { group: false });
  const display = formatNumber(value);
  if (
    history[0] &&
    history[0].expression === entryExpression &&
    history[0].result === result
  ) {
    return;
  }
  history.unshift({ expression: entryExpression, result, display });
  history = history.slice(0, MAX_HISTORY);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  historyList.replaceChildren();
  historyEmpty.hidden = history.length > 0;

  for (const entry of history) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-entry";
    button.title = `Load ${formatExpression(entry.expression)}`;

    const expressionSpan = document.createElement("span");
    expressionSpan.className = "history-expression";
    expressionSpan.textContent = formatExpression(entry.expression);

    const resultSpan = document.createElement("span");
    resultSpan.className = "history-result";
    resultSpan.textContent = entry.display;

    button.append(expressionSpan, resultSpan);
    button.addEventListener("click", () => {
      expression = entry.expression;
      justEvaluated = false;
      setHistoryOpen(false);
      refresh();
    });

    item.append(button);
    historyList.append(item);
  }
}

function setHistoryOpen(open) {
  historyOpen = open;
  updateControls();
  if (open) renderHistory();
}

function toggleScientific() {
  scientific = !scientific;
  savePreference(STORAGE_KEYS.scientific, scientific);
  updateControls();
}

function toggleAngle() {
  angleMode = angleMode === "DEG" ? "RAD" : "DEG";
  savePreference(STORAGE_KEYS.angle, angleMode);
  updateControls();
  refresh();
}

function insertAnswer() {
  const answer = Number.isFinite(lastAnswer)
    ? formatNumber(lastAnswer, { group: false })
    : "0";

  if (justEvaluated) {
    expression = answer;
    justEvaluated = false;
    refresh();
    return;
  }

  if (isValueEnd(expression)) expression += "*";
  expression += answer;
  refresh();
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("show");
  }, 1400);
}

function fallbackCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try {
    document.execCommand("copy");
  } finally {
    area.remove();
  }
}

async function copyResult() {
  if (!currentResultRaw) return;

  try {
    await navigator.clipboard.writeText(currentResultRaw);
  } catch {
    fallbackCopy(currentResultRaw);
  }

  copyButton.classList.add("copied");
  copyButton.setAttribute("aria-label", "Copied");
  showToast("Copied");
  if (copiedTimer) window.clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => {
    copyButton.classList.remove("copied");
    copyButton.setAttribute("aria-label", "Copy result");
  }, 1400);
}

function handleAction(button) {
  const action = button.dataset.action;
  const insert = button.dataset.insert;

  if (insert) {
    if (insert === "^") {
      insertOperator("^");
    } else {
      insertText(insert);
    }
    return;
  }

  if (action === "clear") {
    clearAll();
    return;
  }

  if (action === "backspace") {
    backspace();
    return;
  }

  if (action === "operator") {
    insertOperator(button.dataset.value);
    return;
  }

  if (action === "equals") {
    calculate();
  }
}

document.querySelectorAll(".keypad, .scientific-grid").forEach((pad) => {
  pad.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) handleAction(button);
  });
});

scientificToggle.addEventListener("click", toggleScientific);
historyToggle.addEventListener("click", () => setHistoryOpen(!historyOpen));
clearHistoryButton.addEventListener("click", () => {
  history = [];
  saveHistory();
  renderHistory();
  showToast("History cleared");
});
angleToggle.addEventListener("click", toggleAngle);
ansButton.addEventListener("click", insertAnswer);
copyButton.addEventListener("click", copyResult);

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const target = event.target;
  if (
    target instanceof HTMLElement &&
    target.closest("button") &&
    (event.key === " " || event.key === "Enter")
  ) {
    return;
  }

  let handled = true;

  if (/^[0-9]$/.test(event.key)) {
    insertText(event.key);
  } else if (event.key === ".") {
    insertText(".");
  } else if (event.key === "+" || event.key === "-" || event.key === "*" || event.key === "/" || event.key === "^") {
    insertOperator(event.key);
  } else if (event.key === "(") {
    insertText("(");
  } else if (event.key === ")") {
    insertText(")");
  } else if (event.key === "%") {
    insertText("%");
  } else if (event.key === "!") {
    insertText("!");
  } else if (event.key === "=" || event.key === "Enter") {
    calculate();
  } else if (event.key === "Backspace") {
    backspace();
  } else if (event.key === "Escape") {
    if (historyOpen) {
      setHistoryOpen(false);
    } else {
      clearAll();
    }
  } else if (event.key === "Delete") {
    clearAll();
  } else if (event.key === "x" || event.key === "X") {
    insertOperator("*");
  } else {
    handled = false;
  }

  if (handled) event.preventDefault();
});

updateControls();
renderHistory();
refresh();
