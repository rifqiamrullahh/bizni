import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/branding";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} — Kasir & Manajemen Usaha`,
    short_name: APP_NAME,
    description: "Kasir dan manajemen usaha, online maupun offline",
    start_url: "/pos",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8fafc",
    theme_color: "#059669",
    lang: "id",
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
