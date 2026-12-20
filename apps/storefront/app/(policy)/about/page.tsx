import type { Metadata } from "next";
import { MINIMUM_AGE } from "@/lib/age/copy";
import { readBusiness } from "@/lib/business";
import { SITE } from "@/lib/site";
import { PolicyPage, PolicySection } from "../policy-page";

export const metadata: Metadata = {
  title: `About us · ${SITE.name}`,
  description: `Who runs ${SITE.name}, an adults-only online store in Dubai delivering to all seven emirates of the UAE, and how ordering works. ${MINIMUM_AGE}+ only.`,
};

/**
 * Who runs the store (SEO audit 2026-12-06 #8, SEO checklist 2026-12-20: trust signals). Public
 * like the policy pages, so it holds store facts only: no product name, picture or price
 * (ADR 0026). Written from how the store works; the client adds its own story, address and
 * hours when ready.
 */
export default async function AboutPage() {
  const { legalName, tradeLicence } = await readBusiness();
  return (
    <PolicyPage title={`About ${SITE.name}`}>
      <p>
        {SITE.name} is an online store in Dubai for IQOS heated-tobacco devices and TEREA tobacco
        sticks. We deliver to all seven emirates of the United Arab Emirates, and we sell to adults
        aged {MINIMUM_AGE} and over only.
      </p>

      <PolicySection id="who" title="Who we are">
        <p>
          {legalName || tradeLicence ? (
            <>
              {SITE.name} is operated by {legalName ?? SITE.name}
              {tradeLicence && <>, UAE trade licence no. {tradeLicence}</>}, based in Dubai, United
              Arab Emirates.
            </>
          ) : (
            <>{SITE.name} is based in Dubai, United Arab Emirates.</>
          )}
        </p>
      </PolicySection>

      <PolicySection id="what" title="What we sell">
        <p>
          We sell IQOS heated-tobacco devices and TEREA tobacco sticks, including TEREA editions
          from several countries. Every product has its own page with a description and its price,
          so you know what you are ordering before you order.
        </p>
      </PolicySection>

      <PolicySection id="how" title="How ordering works">
        <ul className="list-disc space-y-1 pl-5">
          <li>Order online without creating an account.</li>
          <li>Pay when your order arrives: no online payment is needed.</li>
          <li>We deliver to Dubai, Abu Dhabi, Sharjah and every other emirate.</li>
          <li>Questions before or after you order? Message us on WhatsApp from any store page.</li>
        </ul>
      </PolicySection>

      <PolicySection id="age" title="Selling responsibly">
        <p>
          Every visitor confirms they are {MINIMUM_AGE} or older before they can see our products,
          and the courier may ask for proof of age at delivery. Read our{" "}
          <a href="/responsible-use" className="underline underline-offset-2 hover:text-ink">
            responsible use and age policy
          </a>
          .
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
