import { ImageResponse } from "next/og";
import { OG_LOGO, OG_LOGO_SIZE } from "@/assets/og-logo";
import { AGE_COPY } from "@/lib/age/copy";
import { SITE } from "@/lib/site";

export const alt = `${SITE.name}: delivery across all seven emirates of the UAE, cash on delivery, adults only`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0e1116";
const SAFFRON = "#f2b233";
const MUTED = "#c9cfd6";

/**
 * The one link-preview image for every URL of the store (ADR 0026): the store logo, the offer in
 * one line (where it delivers), how to pay and order, and the adults-only badge, in the store
 * colours. Built from constants only, so it cannot show a product, a price or a product picture.
 */
export default function OpenGraphImage() {
  const point = (text: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, color: "#ffffff" }}>
      <div
        style={{ display: "flex", width: 12, height: 12, borderRadius: 999, background: SAFFRON }}
      />
      {text}
    </div>
  );
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: `radial-gradient(circle at 88% 12%, rgba(242,178,51,0.30), transparent 42%), radial-gradient(circle at 8% 100%, rgba(31,122,153,0.38), transparent 50%), ${INK}`,
        color: "#ffffff",
      }}
    >
      <img
        src={OG_LOGO}
        width={OG_LOGO_SIZE.width * 0.62}
        height={OG_LOGO_SIZE.height * 0.62}
        alt=""
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        <div
          style={{
            display: "flex",
            fontSize: 68,
            fontWeight: 700,
            letterSpacing: -1.5,
            lineHeight: 1.05,
            maxWidth: 900,
          }}
        >
          Delivery across all seven emirates
        </div>
        <div style={{ display: "flex", gap: 40 }}>
          {point("Cash on delivery")}
          {point("Order online or on WhatsApp")}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 28, color: MUTED }}>iqoshaven.com</div>
        <div
          style={{
            display: "flex",
            fontSize: 28,
            padding: "12px 28px",
            borderRadius: 999,
            background: SAFFRON,
            color: INK,
            fontWeight: 700,
          }}
        >
          {AGE_COPY.badge}
        </div>
      </div>
    </div>,
    size,
  );
}
