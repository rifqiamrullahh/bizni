/**
 * KasirPro pricing engine (pure, framework-free).
 *
 * The SAME code runs in the browser (live cart preview, offline sales)
 * and on the server (authoritative recomputation before commit_sale).
 * The database function commit_sale re-validates the arithmetic again.
 *
 * Order of operations:
 *   line subtotal  = round(unit price × qty)
 *   line discount  = percent|amount, capped at line subtotal
 *   subtotal       = Σ line subtotal
 *   trx discount   = percent|amount of (subtotal − item discounts), capped
 *   taxable        = subtotal − item discounts − trx discount
 *   tax            = exclusive: round(taxable × rate)
 *                    inclusive: taxable − round(taxable / (1 + rate))
 *   grand total    = taxable + (exclusive ? tax : 0) + shipping (not taxed)
 */
import {
  BASIS_POINTS,
  assertRupiah,
  divRoundHalfUp,
  multiplyPrice,
  percentOf,
  toSafeNumber,
  type Rupiah,
} from "@/lib/utils/money";

export type PriceTier = "retail" | "member" | "wholesale";

export type DiscountInput =
  | { kind: "percent"; value: number } // value in basis points (1000 = 10%)
  | { kind: "amount"; value: Rupiah };

export interface PricedVariant {
  variantId: string;
  sellPrice: Rupiah;
  branchPrice?: Rupiah | null;
  memberPrice?: Rupiah | null;
  wholesalePrice?: Rupiah | null;
  wholesaleMinQty?: number | null;
  allowDecimal: boolean;
}

export interface CartLineInput {
  variantId: string;
  quantity: number;
  discount?: DiscountInput | null;
  /** Only honoured for offline replays (price the device actually charged). */
  overrideUnitPrice?: Rupiah | null;
}

export interface TaxConfig {
  enabled: boolean;
  rateBp: number;
  inclusive: boolean;
}

export interface CartInput {
  lines: CartLineInput[];
  transactionDiscount?: DiscountInput | null;
  shippingFee?: Rupiah;
}

export interface PricingContext {
  isMember: boolean;
  tax: TaxConfig;
}

export interface ComputedLine {
  variantId: string;
  quantity: number;
  unitPrice: Rupiah;
  priceTier: PriceTier;
  lineSubtotal: Rupiah;
  discountAmount: Rupiah;
  discount: DiscountInput | null;
  lineTotal: Rupiah;
}

export interface CartTotals {
  lines: ComputedLine[];
  subtotal: Rupiah;
  itemDiscountTotal: Rupiah;
  transactionDiscount: Rupiah;
  transactionDiscountInput: DiscountInput | null;
  taxableAmount: Rupiah;
  taxRateBp: number;
  taxInclusive: boolean;
  taxAmount: Rupiah;
  shippingFee: Rupiah;
  grandTotal: Rupiah;
  priceTier: PriceTier;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

/** Picks the lowest legitimate price for the line. */
export function resolveUnitPrice(
  variant: PricedVariant,
  quantity: number,
  isMember: boolean,
): { price: Rupiah; tier: PriceTier } {
  let best: { price: Rupiah; tier: PriceTier } = {
    price: variant.branchPrice ?? variant.sellPrice,
    tier: "retail",
  };
  if (isMember && variant.memberPrice != null && variant.memberPrice < best.price) {
    best = { price: variant.memberPrice, tier: "member" };
  }
  if (
    variant.wholesalePrice != null &&
    variant.wholesaleMinQty != null &&
    quantity >= variant.wholesaleMinQty &&
    variant.wholesalePrice < best.price
  ) {
    best = { price: variant.wholesalePrice, tier: "wholesale" };
  }
  return best;
}

export function computeDiscount(base: Rupiah, discount: DiscountInput | null | undefined): Rupiah {
  if (!discount || discount.value === 0) return 0;
  if (discount.kind === "percent") {
    if (!Number.isInteger(discount.value) || discount.value < 0 || discount.value > BASIS_POINTS) {
      throw new PricingError("Diskon persen harus antara 0% dan 100%");
    }
    return percentOf(base, discount.value);
  }
  assertRupiah(discount.value, "Diskon");
  return Math.min(discount.value, base);
}

export function computeTax(taxable: Rupiah, tax: TaxConfig): Rupiah {
  if (!tax.enabled || tax.rateBp === 0 || taxable === 0) return 0;
  if (tax.inclusive) {
    const net = divRoundHalfUp(
      BigInt(taxable) * BigInt(BASIS_POINTS),
      BigInt(BASIS_POINTS + tax.rateBp),
    );
    return taxable - toSafeNumber(net);
  }
  return percentOf(taxable, tax.rateBp);
}

export function computeCart(
  input: CartInput,
  variants: ReadonlyMap<string, PricedVariant>,
  ctx: PricingContext,
): CartTotals {
  if (input.lines.length === 0) throw new PricingError("Keranjang kosong");

  const lines: ComputedLine[] = input.lines.map((line) => {
    const variant = variants.get(line.variantId);
    if (!variant) throw new PricingError("Produk tidak ditemukan di katalog");
    if (!variant.allowDecimal && !Number.isInteger(line.quantity)) {
      throw new PricingError("Kuantitas harus bilangan bulat untuk satuan ini");
    }
    const resolved =
      line.overrideUnitPrice != null
        ? { price: assertRupiah(line.overrideUnitPrice, "Harga"), tier: "retail" as PriceTier }
        : resolveUnitPrice(variant, line.quantity, ctx.isMember);
    const lineSubtotal = multiplyPrice(resolved.price, line.quantity);
    const discountAmount = computeDiscount(lineSubtotal, line.discount);
    return {
      variantId: line.variantId,
      quantity: line.quantity,
      unitPrice: resolved.price,
      priceTier: resolved.tier,
      lineSubtotal,
      discountAmount,
      discount: discountAmount > 0 ? (line.discount ?? null) : null,
      lineTotal: lineSubtotal - discountAmount,
    };
  });

  const subtotal = lines.reduce((sum, l) => sum + l.lineSubtotal, 0);
  const itemDiscountTotal = lines.reduce((sum, l) => sum + l.discountAmount, 0);
  const afterItems = subtotal - itemDiscountTotal;
  const transactionDiscount = computeDiscount(afterItems, input.transactionDiscount);
  const taxableAmount = afterItems - transactionDiscount;
  const shippingFee = assertRupiah(input.shippingFee ?? 0, "Ongkos kirim");
  const taxAmount = computeTax(taxableAmount, ctx.tax);
  const grandTotal = taxableAmount + (ctx.tax.inclusive ? 0 : taxAmount) + shippingFee;

  const tiers = new Set(lines.map((l) => l.priceTier));
  const priceTier: PriceTier = tiers.has("member") ? "member" : tiers.has("wholesale") ? "wholesale" : "retail";

  return {
    lines,
    subtotal,
    itemDiscountTotal,
    transactionDiscount,
    transactionDiscountInput: transactionDiscount > 0 ? (input.transactionDiscount ?? null) : null,
    taxableAmount,
    taxRateBp: ctx.tax.enabled ? ctx.tax.rateBp : 0,
    taxInclusive: ctx.tax.enabled ? ctx.tax.inclusive : false,
    taxAmount,
    shippingFee,
    grandTotal,
    priceTier,
  };
}

/** Total discount (item + transaction) as basis points of the subtotal. */
export function effectiveDiscountBp(totals: Pick<CartTotals, "subtotal" | "itemDiscountTotal" | "transactionDiscount">): number {
  if (totals.subtotal === 0) return 0;
  const discount = totals.itemDiscountTotal + totals.transactionDiscount;
  return toSafeNumber(divRoundHalfUp(BigInt(discount) * BigInt(BASIS_POINTS), BigInt(totals.subtotal)));
}
