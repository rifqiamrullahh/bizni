/**
 * Barcode validation & generation (EAN-13, EAN-8, UPC-A, Code 128, Code 39).
 */
export type BarcodeFormat = "EAN13" | "EAN8" | "UPC" | "CODE128" | "CODE39";

export const BARCODE_FORMATS: { value: BarcodeFormat; label: string }[] = [
  { value: "EAN13", label: "EAN-13" },
  { value: "EAN8", label: "EAN-8" },
  { value: "UPC", label: "UPC-A" },
  { value: "CODE128", label: "Code 128" },
  { value: "CODE39", label: "Code 39" },
];

/** GS1 mod-10 check digit for the given digits (without check digit). */
export function gs1CheckDigit(body: string): number {
  if (!/^\d+$/.test(body)) throw new Error("Hanya angka");
  let sum = 0;
  // weights 3,1,3,1... from the rightmost digit of the body
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

const FIXED_LENGTH: Partial<Record<BarcodeFormat, number>> = { EAN13: 13, EAN8: 8, UPC: 12 };

export interface BarcodeValidation {
  valid: boolean;
  message?: string;
}

export function validateBarcode(value: string, format: BarcodeFormat): BarcodeValidation {
  const code = value.trim();
  if (code.length === 0) return { valid: false, message: "Barcode kosong" };
  const length = FIXED_LENGTH[format];
  if (length) {
    if (!/^\d+$/.test(code)) return { valid: false, message: "Barcode harus berupa angka" };
    if (code.length !== length) return { valid: false, message: `Panjang harus ${length} digit` };
    const expected = gs1CheckDigit(code.slice(0, -1));
    if (Number(code.at(-1)) !== expected) {
      return { valid: false, message: `Check digit salah (seharusnya ${expected})` };
    }
    return { valid: true };
  }
  if (format === "CODE39") {
    if (!/^[0-9A-Z .$/+%-]+$/.test(code)) {
      return { valid: false, message: "Code 39 hanya A-Z, 0-9, spasi dan - . $ / + %" };
    }
    return code.length <= 43 ? { valid: true } : { valid: false, message: "Maksimal 43 karakter" };
  }
  // CODE128: printable ASCII
  if (!/^[\x20-\x7e]+$/.test(code)) return { valid: false, message: "Karakter tidak didukung" };
  return code.length <= 64 ? { valid: true } : { valid: false, message: "Maksimal 64 karakter" };
}

/** Appends the GS1 check digit to a numeric body. */
export function withCheckDigit(body: string): string {
  return body + String(gs1CheckDigit(body));
}

/**
 * Generates an in-store EAN-13: <prefix (default "20", GS1 in-store range)>
 * + zero-padded sequence + check digit.
 */
export function generateInternalEan13(sequence: number, prefix = "20"): string {
  if (!/^\d{0,6}$/.test(prefix)) throw new Error("Prefix barcode tidak valid");
  const bodyLength = 12 - prefix.length;
  const seq = String(sequence);
  if (!Number.isInteger(sequence) || sequence < 0 || seq.length > bodyLength) {
    throw new Error("Nomor urut barcode di luar jangkauan");
  }
  return withCheckDigit(prefix + seq.padStart(bodyLength, "0"));
}

/** Random in-store EAN-13 (used when no sequence service is available, e.g. offline). */
export function randomInternalEan13(prefix = "20", random: () => number = Math.random): string {
  const bodyLength = 12 - prefix.length;
  let body = "";
  for (let i = 0; i < bodyLength; i++) body += Math.floor(random() * 10).toString();
  return withCheckDigit(prefix + body);
}

/** Map our format names to JsBarcode format identifiers. */
export function toJsBarcodeFormat(format: BarcodeFormat): string {
  return { EAN13: "EAN13", EAN8: "EAN8", UPC: "UPC", CODE128: "CODE128", CODE39: "CODE39" }[format];
}

/** Guess the format of a scanned code. */
export function detectFormat(code: string): BarcodeFormat {
  if (/^\d{13}$/.test(code) && validateBarcode(code, "EAN13").valid) return "EAN13";
  if (/^\d{12}$/.test(code) && validateBarcode(code, "UPC").valid) return "UPC";
  if (/^\d{8}$/.test(code) && validateBarcode(code, "EAN8").valid) return "EAN8";
  return "CODE128";
}
