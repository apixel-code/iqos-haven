import localFont from "next/font/local";

/**
 * Poppins, served from this app (Latin subset of @fontsource/poppins 5.3.0, OFL: see
 * POPPINS-LICENSE). Loaded through next/font so the files are preloaded and the fallback font is
 * sized to Poppins' metrics: swapping fonts no longer moves the page (PageSpeed 2026-12-20, mobile
 * layout shift 0.118 on the age check).
 */
export const poppins = localFont({
  src: [
    { path: "./poppins-latin-300-normal.woff2", weight: "300", style: "normal" },
    { path: "./poppins-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./poppins-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./poppins-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./poppins-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-poppins",
});
