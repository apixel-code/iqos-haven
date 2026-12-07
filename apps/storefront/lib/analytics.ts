/**
 * Google Tag Manager (Marina, 2026-12-07). Loaded on the production storefront only, so staging
 * and local runs never send visits to the store's analytics. The container ID is public.
 *
 * Privacy rule for whoever edits the GTM container: no tag may read form fields (checkout holds
 * the shopper's name, phone and address) and no session-recording tool may run unmasked; the
 * store sends nothing personal to the dataLayer. The admin app never loads GTM.
 */
export const GTM_ID = "GTM-M2VQ9GCR";
export const ANALYTICS_ORIGIN = "https://iqoshaven.com";

export const analyticsEnabled = (origin: string | undefined) => origin === ANALYTICS_ORIGIN;

/** Google's standard container snippet (head), with the ID escaped for a JS string. */
export function gtmSnippet(id: string): string {
  if (!/^GTM-[A-Z0-9]{4,12}$/.test(id)) throw new Error("Invalid GTM container ID");
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`;
}

/** The no-JavaScript fallback (body). */
export const gtmNoscriptSrc = (id: string) => `https://www.googletagmanager.com/ns.html?id=${id}`;
