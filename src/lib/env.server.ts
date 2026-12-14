import "server-only";
import { z } from "zod";

/** Server-only secrets. Importing this from a client component fails the build. */
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  PAYMENT_PROVIDER: z.enum(["midtrans", "xendit", "none"]).default("none"),
  MIDTRANS_SERVER_KEY: z.string().optional(),
  MIDTRANS_IS_PRODUCTION: z.enum(["true", "false"]).default("false"),
  XENDIT_SECRET_KEY: z.string().optional(),
  XENDIT_CALLBACK_TOKEN: z.string().optional(),
  // Manual billing: bank account shown on /langganan. Leave empty to disable.
  MANUAL_BANK_NAME: z.string().trim().optional(),
  MANUAL_BANK_ACCOUNT: z.string().trim().optional(),
  MANUAL_ACCOUNT_HOLDER: z.string().trim().optional(),
});

let cached: z.infer<typeof serverSchema> | null = null;

export function serverEnv(): z.infer<typeof serverSchema> {
  cached ??= serverSchema.parse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    PAYMENT_PROVIDER: process.env.PAYMENT_PROVIDER || undefined,
    MIDTRANS_SERVER_KEY: process.env.MIDTRANS_SERVER_KEY || undefined,
    MIDTRANS_IS_PRODUCTION: process.env.MIDTRANS_IS_PRODUCTION || undefined,
    XENDIT_SECRET_KEY: process.env.XENDIT_SECRET_KEY || undefined,
    XENDIT_CALLBACK_TOKEN: process.env.XENDIT_CALLBACK_TOKEN || undefined,
    MANUAL_BANK_NAME: process.env.MANUAL_BANK_NAME || undefined,
    MANUAL_BANK_ACCOUNT: process.env.MANUAL_BANK_ACCOUNT || undefined,
    MANUAL_ACCOUNT_HOLDER: process.env.MANUAL_ACCOUNT_HOLDER || undefined,
  });
  return cached;
}
