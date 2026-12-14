/**
 * Single source of truth for product branding.
 * Keep user-facing names here so a future rename never drifts between
 * metadata, PWA manifest, auth screens and the app shell.
 */
export const APP_NAME = "Bizni";
export const APP_TAGLINE = "Bisnis lebih rapi. Urusan lebih mudah.";
export const APP_COMPANY = "Qreativa";
export const APP_DESCRIPTION = "Aplikasi kasir & manajemen usaha untuk UMKM Indonesia — online maupun offline.";

/** Public support contact, configured per deployment (never hardcoded in source). */
export const SUPPORT_WHATSAPP = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "";
