import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { AnalyticsClicks } from "@/components/analytics-clicks";
import { LegacyCleanup } from "@/components/legacy-cleanup";
import { poppins } from "./fonts/poppins";
import { ageGate } from "@/lib/age/runtime";
import {
  analyticsEnabled,
  CLARITY_ID,
  claritySnippet,
  GTM_ID,
  gtmNoscriptSrc,
  gtmSnippet,
} from "@/lib/analytics";
import { INDEXABLE_HEADER } from "@/lib/seo-policy";
import { SHARE, SITE } from "@/lib/site";

/**
 * Generic metadata only (architecture §9, ADR 0026): the same store name, description and
 * preview image for every URL and every visitor, verified or not. Pages refine the title and
 * description for requests the routing gate let through, but product names, images, prices and
 * JSON-LD must never be put in metadata that an unverified request can receive; the routing gate
 * redirects those requests to the age check before any page metadata is produced. Link previews
 * (Open Graph) stay generic on every page.
 */
// Every page is rendered per request: nothing is prerendered at build time or stored in a
// shared cache, so a verified shopper's HTML can never be served to someone else (ADR 0025).
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  // Set by the routing gate for pages the Owner's indexing policy offers (ADRs 0079, 0114).
  const indexable = (await headers()).get(INDEXABLE_HEADER) === "1";
  return {
    metadataBase: new URL(ageGate().runtime.origins[0]!),
    title: SITE.name,
    description: SITE.description,
    robots: { index: indexable, follow: indexable },
    openGraph: {
      type: "website",
      siteName: SITE.name,
      title: SHARE.title,
      description: SHARE.description,
    },
    twitter: { card: "summary_large_image", title: SHARE.title, description: SHARE.description },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f2f4f5",
};

/**
 * On a reload the page opens at the top, not where the shopper had scrolled (Marina 2026-11-09),
 * with no jump. Chrome decides whether to restore when the reload starts, from the mode of the
 * page being left, so the mode is set to "manual" as the document is unloaded (`pagehide`), and
 * the new document scrolls to the top in <head>, before its first paint. After it has loaded the
 * mode goes back to "auto", so back/forward between pages of the store (client navigation, no
 * unload) still return to where the shopper was. A page restored from the back/forward cache keeps
 * its own position.
 */
const RELOAD_STARTS_AT_TOP = `(function(){try{if(!("scrollRestoration" in history))return;var h=history;addEventListener("pagehide",function(){h.scrollRestoration="manual"});var n=performance.getEntriesByType("navigation")[0];var reload=n&&n.type==="reload";var top=function(){if(reload)window.scrollTo(0,0)};top();document.addEventListener("DOMContentLoaded",top);addEventListener("load",function(){top();setTimeout(function(){h.scrollRestoration="auto"},0)})}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  // Google Tag Manager and Microsoft Clarity on the production storefront only (lib/analytics.ts).
  const gtm = analyticsEnabled(ageGate().runtime.origins[0]);
  return (
    <html lang="en" className={poppins.variable}>
      <head>
        {gtm && <script dangerouslySetInnerHTML={{ __html: gtmSnippet(GTM_ID) }} />}
        {gtm && <script dangerouslySetInnerHTML={{ __html: claritySnippet(CLARITY_ID) }} />}
        <script dangerouslySetInnerHTML={{ __html: RELOAD_STARTS_AT_TOP }} />
      </head>
      <body>
        {gtm && (
          <noscript>
            <iframe
              src={gtmNoscriptSrc(GTM_ID)}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
              title="Google Tag Manager"
            />
          </noscript>
        )}
        <LegacyCleanup />
        {gtm && <AnalyticsClicks />}
        {children}
      </body>
    </html>
  );
}
