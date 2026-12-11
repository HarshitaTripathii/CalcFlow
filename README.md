# CalcFlow

A fast, minimal calculator built with plain HTML, CSS, and JavaScript. No
framework, no build step, no backend, and no dependencies.

## Features

- Standard calculator with live results
- Scientific mode: sin, cos, tan, √, ln, log, powers, π, e, factorial, abs
- Degree / radian toggle
- Calculation history saved in the browser
- Copy result
- Keyboard support
- Responsive dark interface

## Run

Serve the folder (browser modules do not load from `file://` in Chrome):

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Test

The calculator engine has no DOM dependencies and is tested with Node's built-in
test runner:

```bash
npm test
# or: node --test "tests/**/*.test.js"
```

No install step is required.

## Files

```text
index.html                  Page structure
styles.css                  All styles
js/calculator.js            Safe expression parser and formatter
js/app.js                   Calculator UI and history
tests/calculator.test.js    Engine tests
favicon.svg
```

## Keyboard

| Key | Action |
| --- | --- |
| `0-9`, `.` | Numbers |
| `+`, `-`, `*`, `/`, `^` | Operators |
| `(`, `)` | Brackets |
| `%` | Percent |
| `!` | Factorial |
| `Enter` or `=` | Calculate |
| `Backspace` | Delete last character |
| `Esc` / `Delete` | Clear |
| `x` | Multiply |

The expression is evaluated by a small recursive-descent parser. It never uses
`eval()`.

## Deploy

Upload these files to any static host:

```text
index.html
styles.css
js/
favicon.svg
```

No server configuration is required.
