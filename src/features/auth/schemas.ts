import { z } from "zod";

const email = z.email("Email tidak valid").trim().toLowerCase().max(254);
const password = z
  .string()
  .min(8, "Minimal 8 karakter")
  .max(72, "Maksimal 72 karakter")
  .regex(/[A-Za-z]/, "Harus mengandung huruf")
  .regex(/[0-9]/, "Harus mengandung angka");

export const loginSchema = z.object({ email, password: z.string().min(1, "Password wajib diisi") });
export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
    email,
    password,
    confirmPassword: z.string(),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, "Username 3–30 karakter: huruf kecil, angka, titik, strip atau underscore"),
    pin: z.string().regex(/^\d{6}$/, "PIN harus tepat 6 angka"),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi password tidak sama" });
export const forgotSchema = z.object({ email });
export const resetSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi password tidak sama" });

export const BUSINESS_TYPES = [
  { value: "retail", label: "Toko retail" },
  { value: "minimarket", label: "Minimarket" },
  { value: "batik", label: "Toko batik" },
  { value: "oleh_oleh", label: "Toko oleh-oleh" },
  { value: "fashion", label: "Toko pakaian" },
  { value: "elektronik", label: "Toko elektronik" },
  { value: "kelontong", label: "Toko kelontong" },
  { value: "umkm", label: "UMKM lainnya" },
  { value: "lainnya", label: "Lainnya" },
] as const;

export const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Nama usaha minimal 2 karakter").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "3-50 karakter: huruf kecil, angka, tanda hubung"),
  businessType: z.enum(BUSINESS_TYPES.map((b) => b.value) as [string, ...string[]]),
  branchName: z.string().trim().min(2, "Nama cabang minimal 2 karakter").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+]{6,20}$/, "Nomor WhatsApp tidak valid")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

/** Only allow same-origin relative redirects (prevents open redirect). */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
