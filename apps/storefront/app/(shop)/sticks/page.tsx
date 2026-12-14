import type { Metadata } from "next";
import { TYPE_PAGES } from "@/lib/store/listing";
import { pageDescription, pageTitle } from "@/lib/site";
import { RelatedGuides } from "@/components/related-guides";
import { TypeIntro } from "@/components/type-intro";
import { ListingPage } from "../listing-page";

const PAGE = TYPE_PAGES.sticks;
export const metadata: Metadata = {
  title: pageTitle("Buy IQOS TEREA Sticks in Dubai & UAE"),
  description: pageDescription(
    "TEREA sticks for IQOS ILUMA in Dubai, by country edition and flavour.",
  ),
  alternates: { canonical: PAGE.path },
};

export default function SticksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ListingPage
      path={PAGE.path}
      searchParams={searchParams}
      fixed={{ type: "sticks" }}
      trail={[{ label: "Home", href: "/" }, { label: PAGE.title }]}
      head={{ title: "TEREA sticks in Dubai & the UAE", lead: PAGE.lead }}
      emptyBody="Products will appear here as soon as they are available."
      after={
        <>
          <TypeIntro type="sticks" />
          <RelatedGuides topic="terea" />
        </>
      }
    />
  );
}
