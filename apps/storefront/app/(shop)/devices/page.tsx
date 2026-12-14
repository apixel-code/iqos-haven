import type { Metadata } from "next";
import { TYPE_PAGES } from "@/lib/store/listing";
import { pageDescription, pageTitle } from "@/lib/site";
import { RelatedGuides } from "@/components/related-guides";
import { TypeIntro } from "@/components/type-intro";
import { ListingPage } from "../listing-page";

const PAGE = TYPE_PAGES.device;
export const metadata: Metadata = {
  title: pageTitle("IQOS ILUMA Devices & Prices in Dubai & UAE"),
  description: pageDescription(
    "IQOS ILUMA devices in Dubai, every model and colour with its price.",
  ),
  alternates: { canonical: PAGE.path },
};

export default function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ListingPage
      path={PAGE.path}
      searchParams={searchParams}
      fixed={{ type: "device" }}
      trail={[{ label: "Home", href: "/" }, { label: PAGE.title }]}
      head={{ title: "IQOS ILUMA devices in Dubai & the UAE", lead: PAGE.lead }}
      emptyBody="Products will appear here as soon as they are available."
      after={
        <>
          <TypeIntro type="device" />
          <RelatedGuides topic="iqos" />
        </>
      }
    />
  );
}
