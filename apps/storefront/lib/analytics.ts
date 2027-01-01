/**
 * Google Tag Manager (Marina, 2026-12-07). Loaded on the production storefront only, so staging
 * and local runs never send visits to the store's analytics. The container ID is public.
 *
 * Privacy rule for whoever edits the GTM container: no tag may read form fields (checkout holds
 * the shopper's name, phone and address) and no session-recording tool may run unmasked; the
 * store sends nothing personal to the dataLayer. The admin app never loads GTM.
 *
 * Microsoft Clarity records sessions, so every page that shows what a shopper typed or their
 * order (checkout, confirmation, tracking, review) is wrapped in `ClarityMask`: Clarity replaces
 * that text with placeholders in the browser, before anything is sent.
 */
export const GTM_ID = "GTM-M2VQ9GCR";
/** Microsoft Clarity project (Marina, 2027-01-02): heatmaps and masked session recordings. */
export const CLARITY_ID = "102bbrdco1r";
export const ANALYTICS_ORIGIN = "https://iqoshaven.com";

export const analyticsEnabled = (origin: string | undefined) => origin === ANALYTICS_ORIGIN;

/** Google's standard container snippet (head), with the ID escaped for a JS string. */
export function gtmSnippet(id: string): string {
  if (!/^GTM-[A-Z0-9]{4,12}$/.test(id)) throw new Error("Invalid GTM container ID");
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`;
}

/** Microsoft's standard Clarity snippet (head), with the project ID checked before use. */
export function claritySnippet(id: string): string {
  if (!/^[a-z0-9]{6,16}$/.test(id)) throw new Error("Invalid Clarity project ID");
  return `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${id}");`;
}

/** The no-JavaScript fallback (body). */
export const gtmNoscriptSrc = (id: string) => `https://www.googletagmanager.com/ns.html?id=${id}`;
