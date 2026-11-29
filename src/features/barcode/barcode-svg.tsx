"use client";
import JsBarcode from "jsbarcode";
import { useEffect, useRef } from "react";
import { toJsBarcodeFormat, validateBarcode, type BarcodeFormat } from "./barcode";

interface Props {
  value: string;
  format: BarcodeFormat;
  width?: number;
  height?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export function BarcodeSvg({ value, format, width = 1.6, height = 48, fontSize = 12, displayValue = true, className }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const valid = value !== "" && validateBarcode(value, format).valid;
  useEffect(() => {
    if (!ref.current || !valid) return;
    try {
      JsBarcode(ref.current, value, { format: toJsBarcodeFormat(format), width, height, fontSize, displayValue, margin: 2, background: "transparent" });
    } catch {
      // rendering errors are surfaced by the validity check below
    }
  }, [value, format, width, height, fontSize, displayValue, valid]);
  if (!valid) return <span className="text-xs text-destructive">Barcode tidak valid</span>;
  return <svg ref={ref} className={className} role="img" aria-label={`Barcode ${value}`} />;
}
