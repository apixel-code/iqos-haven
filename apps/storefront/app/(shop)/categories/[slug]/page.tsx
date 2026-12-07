import type { Metadata } from "next";
import { arabicCategory, languageAlternates } from "@/lib/ar";
import { notFound, permanentRedirect } from "next/navigation";
import { metaDescription } from "@/lib/seo-data";
import { SITE, pageDescription, pageTitle } from "@/lib/site";
import { storeRead } from "@/lib/store/server";
import { guideTopicOf, RelatedGuides } from "@/components/related-guides";
import { ListingPage } from "../../listing-page";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function categoryOf(slug: string) {
  const { items } = await storeRead((api, shopper) => api.categories(shopper));
  // A former slug finds the category too; the page then sends it to the current one (step 101).
  return (
    items.find((category) => category.slug === slug) ??
    items.find((category) => category.formerSlugs.includes(slug)) ??
    null
  );
}

// Runs only for requests the routing gate let through.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await categoryOf((await params).slug);
  if (!category) return { title: SITE.name };
  return {
    title: pageTitle(category.seo.title ?? category.name),
    description:
      category.seo.description ??
      (category.description
        ? metaDescription(category.description)
        : pageDescription(`${category.name}.`)),
    // An Arabic twin exists for the TEREA editions and ILUMA models (ADR 0120).
    alternates:
      category.productCount > 0 && arabicCategory(category)
        ? languageAlternates(`/categories/${category.slug}`, "en")
        : { canonical: `/categories/${category.slug}` },
  };
}

/** A catalogue category managed in the admin (beyond the two fixed product types). */
export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const category = await categoryOf(slug);
  if (!category) notFound();
  if (category.slug !== slug) permanentRedirect(`/categories/${category.slug}`);
  const topic = guideTopicOf(category.slug);
  return (
    <ListingPage
      path={`/categories/${category.slug}`}
      searchParams={searchParams}
      fixed={{ category: category.slug }}
      trail={[
        { label: "Home", href: "/" },
        { label: "Shop", href: "/shop" },
        { label: category.name },
      ]}
      head={
        category.image ? (
          <header className="my-4 flex flex-wrap items-center gap-6">
            {/* Signed link to a sanitized derivative; the Next image optimizer is not used. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={category.image.urls.medium}
              alt={category.image.alt}
              width={category.image.width}
              height={category.image.height}
              className="size-24 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1 basis-64">
              <h1 className="text-4xl font-semibold tracking-tight">{category.name}</h1>
              {category.description && (
                <p className="mt-2 max-w-prose text-ink-2">{category.description}</p>
              )}
            </div>
          </header>
        ) : (
          { title: category.name, lead: category.description || undefined }
        )
      }
      emptyBody="This category has no products available right now."
      after={topic && <RelatedGuides topic={topic} />}
    />
  );
}
