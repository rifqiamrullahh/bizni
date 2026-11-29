"use client";
import * as React from "react";
import { cn } from "@/lib/utils/cn";
import { formatRupiahPlain, parseRupiahInput } from "@/lib/utils/money";

interface MoneyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: number | null | undefined;
  onValueChange: (value: number | null) => void;
}

/** Integer Rupiah input displayed with thousand separators ("12.500"). */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(({ value, onValueChange, className, ...props }, ref) => (
  <div className="relative">
    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
    <input
      ref={ref}
      inputMode="numeric"
      autoComplete="off"
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-card py-2 pl-9 pr-3 text-right text-sm tabular-nums shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 aria-[invalid=true]:border-destructive",
        className,
      )}
      value={value === null || value === undefined ? "" : formatRupiahPlain(value)}
      onChange={(e) => onValueChange(parseRupiahInput(e.target.value))}
      {...props}
    />
  </div>
));
MoneyInput.displayName = "MoneyInput";

interface NumberInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: number | null | undefined;
  onValueChange: (value: number | null) => void;
  decimals?: boolean;
}

/** Quantity input accepting comma or dot as decimal separator. */
export const QuantityInput = React.forwardRef<HTMLInputElement, NumberInputProps>(({ value, onValueChange, decimals = true, className, ...props }, ref) => {
  const [text, setText] = React.useState(value == null ? "" : String(value).replace(".", ","));
  React.useEffect(() => {
    const parsed = Number(text.replace(",", "."));
    if (value == null ? text !== "" : parsed !== value) setText(value == null ? "" : String(value).replace(".", ","));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      ref={ref}
      inputMode={decimals ? "decimal" : "numeric"}
      autoComplete="off"
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-right text-sm tabular-nums shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive",
        className,
      )}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(decimals ? /[^0-9.,]/g : /[^0-9]/g, "");
        setText(raw);
        if (raw === "") return onValueChange(null);
        const n = Number(raw.replace(",", "."));
        if (Number.isFinite(n)) onValueChange(n);
      }}
      {...props}
    />
  );
});
QuantityInput.displayName = "QuantityInput";
