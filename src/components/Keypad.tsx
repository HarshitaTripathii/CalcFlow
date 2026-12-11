import type { CalcFlowModel } from "../hooks/useCalcFlow";
import { cn } from "../utils/cn";

const KEYS: Array<{ key: string; label: string; aria: string; tone?: "op" | "wide" }> = [
  { key: "C", label: "C", aria: "Clear" },
  { key: "(", label: "(", aria: "Open bracket", tone: "op" },
  { key: ")", label: ")", aria: "Close bracket", tone: "op" },
  { key: "backspace", label: "⌫", aria: "Backspace", tone: "op" },
  { key: "7", label: "7", aria: "7" },
  { key: "8", label: "8", aria: "8" },
  { key: "9", label: "9", aria: "9" },
  { key: "/", label: "÷", aria: "Divide", tone: "op" },
  { key: "4", label: "4", aria: "4" },
  { key: "5", label: "5", aria: "5" },
  { key: "6", label: "6", aria: "6" },
  { key: "*", label: "×", aria: "Multiply", tone: "op" },
  { key: "1", label: "1", aria: "1" },
  { key: "2", label: "2", aria: "2" },
  { key: "3", label: "3", aria: "3" },
  { key: "-", label: "−", aria: "Minus", tone: "op" },
  { key: "%", label: "%", aria: "Percent", tone: "op" },
  { key: "0", label: "0", aria: "0" },
  { key: ".", label: ".", aria: "Decimal point" },
  { key: "+", label: "+", aria: "Plus", tone: "op" },
];

interface KeypadProps {
  model: CalcFlowModel;
}

export function Keypad({ model }: KeypadProps) {
  return (
    <div
      className="grid grid-cols-4 gap-1.5"
      role="group"
      aria-label="Standard keypad"
      data-testid="keypad"
    >
      {KEYS.map((item) => (
        <button
          key={item.key}
          type="button"
          data-testid={`key-${item.aria.toLowerCase().replace(/\s+/g, "-")}`}
          aria-label={item.aria}
          onClick={() => model.pressKey(item.key)}
          className={cn(
            "h-11 rounded-lg border border-line/80 text-[15px] tabular-nums text-ink transition-colors duration-100 hover:border-line hover:bg-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70 active:bg-line",
            item.tone === "op" && "text-muted",
            item.key === "0" && "col-span-1",
          )}
        >
          {item.label}
        </button>
      ))}
      <button
        type="button"
        data-testid="key-equals"
        aria-label="Equals and copy result"
        onClick={() => model.pressKey("=")}
        className="col-span-4 h-11 rounded-lg border border-line bg-raised text-[15px] font-medium text-ink transition-colors duration-100 hover:bg-line focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70 active:bg-line"
      >
        =
      </button>
    </div>
  );
}
