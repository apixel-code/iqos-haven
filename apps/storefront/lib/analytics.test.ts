import { describe, expect, it } from "vitest";
import { analyticsEnabled, GTM_ID, gtmNoscriptSrc, gtmSnippet } from "./analytics";

describe("Google Tag Manager", () => {
  it("loads only on the production storefront", () => {
    expect(analyticsEnabled("https://iqoshaven.com")).toBe(true);
    expect(analyticsEnabled("https://staging.iqoshaven.com")).toBe(false);
    expect(analyticsEnabled("http://localhost:3000")).toBe(false);
    expect(analyticsEnabled(undefined)).toBe(false);
  });
  it("uses Google's container snippet with the store's ID", () => {
    const snippet = gtmSnippet(GTM_ID);
    expect(snippet).toContain("'dataLayer','GTM-M2VQ9GCR'");
    expect(snippet).toContain("https://www.googletagmanager.com/gtm.js?id=");
    expect(gtmNoscriptSrc(GTM_ID)).toBe("https://www.googletagmanager.com/ns.html?id=GTM-M2VQ9GCR");
    expect(() => gtmSnippet("GTM-x');alert(1);//")).toThrow();
  });
});
