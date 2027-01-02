"use client";

import { useEffect } from "react";
import { pushWhatsappClick } from "@/lib/analytics-events";

/**
 * GTM `whatsapp_click` for every WhatsApp link on the store (header, product page, help,
 * confirmation), from one listener: only the kind of page is sent, not the message.
 */
export function AnalyticsClicks() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('a[href^="https://wa.me/"]')) pushWhatsappClick(location.pathname);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}
