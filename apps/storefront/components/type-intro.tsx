import Link from "next/link";
import { storeRead } from "@/lib/store/server";

/**
 * Text under a product-type listing (ADR 0124): what the page sells and how ordering works, with
 * links to the type's categories. Categories come from the API by slug prefix, so a new edition
 * or model joins by itself and an empty one drops out. Fees and delivery times are not repeated
 * here: the Owner changes them, and the delivery page shows the current ones. A failed read
 * leaves out the links only.
 */
export async function TypeIntro({ type }: { type: "sticks" | "device" }) {
  const prefix = type === "sticks" ? "terea-" : "iqos-";
  const categories = await storeRead((api, shopper) => api.categories(shopper)).then(
    ({ items }) => items.filter((c) => c.productCount > 0 && c.slug.startsWith(prefix)),
    () => [],
  );
  const links = categories.length > 0 && (
    <ul>
      {categories.map((category) => (
        <li key={category.slug}>
          <Link href={`/categories/${category.slug}`} prefetch={false} className="link">
            {category.name}
          </Link>
        </li>
      ))}
    </ul>
  );
  const delivery = (
    <p>
      We deliver in Dubai and across the UAE, and you can pay cash on delivery. See{" "}
      <Link href="/delivery" prefetch={false} className="link">
        delivery areas, fee and time
      </Link>
      . For adults aged 18 or over only.
    </p>
  );
  return (
    <section className="sec prose" aria-labelledby="type-intro-h">
      {type === "sticks" ? (
        <>
          <h2 className="h2" id="type-intro-h">
            Buying TEREA in Dubai
          </h2>
          <p>
            TEREA sticks are made for IQOS ILUMA devices and work in every ILUMA model. They do not
            work in older IQOS devices, and HEETS do not work in ILUMA.
            {links &&
              " Choose a tobacco blend, a menthol or a capsule flavour, by country edition:"}
          </p>
          {links}
        </>
      ) : (
        <>
          <h2 className="h2" id="type-intro-h">
            Buying IQOS ILUMA in Dubai
          </h2>
          <p>
            Every IQOS ILUMA heats TEREA sticks from the inside, without a blade. Some models are a
            holder with a pocket charger, others are all-in-one. Each colour is listed with its own
            price.{links && " Choose a model:"}
          </p>
          {links}
        </>
      )}
      {delivery}
    </section>
  );
}
