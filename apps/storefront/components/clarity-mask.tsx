import type { ReactNode } from "react";

/**
 * Hides its content from Microsoft Clarity's session recordings (lib/analytics.ts): Clarity
 * masks every element under `data-clarity-mask` in the browser before sending. `display:
 * contents` keeps the wrapper out of the layout.
 */
export function ClarityMask({ children }: { children: ReactNode }) {
  return (
    <div data-clarity-mask="True" className="contents">
      {children}
    </div>
  );
}
