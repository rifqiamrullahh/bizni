/**
 * POS cart state (pure reducer). Totals are never stored here — they are
 * always derived with computeCart() so they can't drift from the engine.
 */
import { z } from "zod";
import type { DiscountInput } from "@/features/sales/pricing";

export interface PosCartLine {
  variantId: string;
  quantity: number;
  discount: DiscountInput | null;
}

export interface PosCart {
  lines: PosCartLine[];
  customerId: string | null;
  transactionDiscount: DiscountInput | null;
  shippingFee: number;
  note: string;
}

export const emptyCart: PosCart = { lines: [], customerId: null, transactionDiscount: null, shippingFee: 0, note: "" };

export type CartAction =
  | { type: "add"; variantId: string; quantity?: number; allowDecimal?: boolean }
  | { type: "setQty"; variantId: string; quantity: number }
  | { type: "increment"; variantId: string; delta: number }
  | { type: "remove"; variantId: string }
  | { type: "lineDiscount"; variantId: string; discount: DiscountInput | null }
  | { type: "transactionDiscount"; discount: DiscountInput | null }
  | { type: "shipping"; amount: number }
  | { type: "customer"; customerId: string | null }
  | { type: "note"; note: string }
  | { type: "restore"; cart: PosCart }
  | { type: "clear" };

const MAX_QTY = 100_000;

function roundQty(q: number): number {
  return Math.round(q * 1000) / 1000;
}

export function cartReducer(state: PosCart, action: CartAction): PosCart {
  switch (action.type) {
    case "add": {
      const qty = action.quantity ?? 1;
      const existing = state.lines.find((l) => l.variantId === action.variantId);
      if (existing) {
        return { ...state, lines: state.lines.map((l) => (l.variantId === action.variantId ? { ...l, quantity: Math.min(MAX_QTY, roundQty(l.quantity + qty)) } : l)) };
      }
      // newest item on top for fast visual confirmation while scanning
      return { ...state, lines: [{ variantId: action.variantId, quantity: qty, discount: null }, ...state.lines] };
    }
    case "setQty": {
      if (!(action.quantity > 0)) return cartReducer(state, { type: "remove", variantId: action.variantId });
      return { ...state, lines: state.lines.map((l) => (l.variantId === action.variantId ? { ...l, quantity: Math.min(MAX_QTY, roundQty(action.quantity)) } : l)) };
    }
    case "increment": {
      const line = state.lines.find((l) => l.variantId === action.variantId);
      if (!line) return state;
      return cartReducer(state, { type: "setQty", variantId: action.variantId, quantity: line.quantity + action.delta });
    }
    case "remove":
      return { ...state, lines: state.lines.filter((l) => l.variantId !== action.variantId) };
    case "lineDiscount":
      return { ...state, lines: state.lines.map((l) => (l.variantId === action.variantId ? { ...l, discount: action.discount } : l)) };
    case "transactionDiscount":
      return { ...state, transactionDiscount: action.discount };
    case "shipping":
      return { ...state, shippingFee: Math.max(0, Math.round(action.amount)) };
    case "customer":
      return { ...state, customerId: action.customerId };
    case "note":
      return { ...state, note: action.note.slice(0, 500) };
    case "restore":
      return action.cart;
    case "clear":
      return emptyCart;
  }
}

const discountSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), value: z.number().int().min(0).max(10_000) }),
  z.object({ kind: z.literal("amount"), value: z.number().int().min(0) }),
]);

/** Validates a cart restored from local storage (held carts). */
export const posCartSchema = z.object({
  lines: z.array(z.object({ variantId: z.string(), quantity: z.number().positive(), discount: discountSchema.nullable() })),
  customerId: z.string().nullable(),
  transactionDiscount: discountSchema.nullable(),
  shippingFee: z.number().int().min(0),
  note: z.string().max(500),
});
