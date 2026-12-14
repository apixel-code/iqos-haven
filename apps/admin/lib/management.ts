import {
  MAX_PRODUCT_IMAGES,
  settingsWriteRequestSchema,
  deliveryConfigurationWriteRequestSchema,
  type SettingsWriteRequest,
} from "@ih/contracts";
import { ApiError } from "./auth";
import { announceSaved } from "./unsaved";
export type ResponseContract<T> = { parse: (input: unknown) => T };
export const emptyResponse: ResponseContract<undefined> = {
  parse(value) {
    if (value !== undefined) throw new Error("Unexpected response");
    return undefined;
  },
};
/** Only same-origin admin paths; never store credentials or trust caller-supplied permissions. */
export async function managementRequest<T>(
  path: string,
  schema: ResponseContract<T>,
  method: "GET" | "POST" | "PATCH" | "PUT" = "GET",
  body?: unknown,
  signal?: AbortSignal,
  /** Extra request headers, e.g. `Idempotency-Key` for a create command. */
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  if (
    !/^\/(settings|staff|delivery-areas|coupons|brands|categories|catalogue-images|products|inventory|media|orders|customers|reviews|content|guides)(?:[/?]|$)/.test(
      path,
    ) ||
    path.includes("..") ||
    path.includes("#")
  )
    throw new Error("Invalid admin path");
  const response = await fetch(`/api/v1/admin${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
      : AbortSignal.timeout(10_000),
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const seconds = Number(response.headers.get("Retry-After"));
    let code: string | null = null;
    try {
      const envelope = (await response.json()) as { error?: { code?: unknown } };
      if (typeof envelope.error?.code === "string") code = envelope.error.code.slice(0, 64);
    } catch {
      code = null;
    }
    throw new ApiError(
      response.status,
      Number.isFinite(seconds) && seconds > 0 ? seconds : null,
      code,
    );
  }
  const parsed = schema.parse(response.status === 204 ? undefined : await response.json());
  if (method !== "GET") announceSaved();
  return parsed;
}
export class FormValidationError extends Error {}
export function validate<T>(
  schema: {
    safeParse: (value: unknown) => {
      success: boolean;
      data?: T;
      error?: { issues: Array<{ path: PropertyKey[] }> };
    };
  },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const fields = [...new Set(result.error?.issues.map((issue) => issue.path.join(".")))].filter(
      Boolean,
    );
    throw new FormValidationError(
      `Check the required fields, formats and limits${fields.length ? ": " + fields.join(", ") : "."}`,
    );
  }
  return result.data!;
}
const text = (data: FormData, field: string) => String(data.get(field) ?? "").trim();
const optional = (data: FormData, field: string) => text(data, field) || null;
const checked = (data: FormData, field: string) => data.get(field) === "on";
export function settingsCommand(
  key: SettingsWriteRequest["key"],
  version: number,
  data: FormData,
): SettingsWriteRequest {
  let value: unknown;
  if (key === "store")
    value = {
      name: text(data, "name"),
      domain: text(data, "domain"),
      legalName: optional(data, "legalName"),
      tradeLicence: optional(data, "tradeLicence"),
    };
  if (key === "contact")
    value = {
      email: optional(data, "email"),
      phone: optional(data, "phone"),
      address: optional(data, "address"),
      openingHours: optional(data, "openingHours"),
      footerNote: optional(data, "footerNote"),
      social: Object.fromEntries(
        ["instagram", "tiktok", "facebook"].map((k) => [k, optional(data, "social." + k)]),
      ),
    };
  if (key === "notifications")
    value = {
      inApp: checked(data, "inApp"),
      newOrderEmail: {
        enabled: checked(data, "newOrderEmail.enabled"),
        recipients: text(data, "recipients")
          .split(/[\n,]/)
          .map((email) => email.trim())
          .filter(Boolean),
      },
      lowStockEmail: checked(data, "lowStockEmail"),
      dailySummaryEmail: checked(data, "dailySummaryEmail"),
    };
  if (key === "whatsapp")
    value = {
      number: optional(data, "number"),
      templates: Object.fromEntries(
        ["orderConfirmation", "statusUpdate", "support"].map((k) => [
          k,
          optional(data, "templates." + k),
        ]),
      ),
    };
  return validate(settingsWriteRequestSchema, { key, version, value });
}
/** Decimal text to integer fils. Never multiply a floating-point AED amount. */
export function aedToFils(value: string): number {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim()))
    throw new FormValidationError("Enter an AED amount with at most two decimal places.");
  const [whole, fraction = ""] = value.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (amount > 1_000_000_000) throw new FormValidationError("Amount exceeds the allowed limit.");
  return amount;
}
export function filsToAed(value: number) {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}
export function deliveryCommand(version: number, data: FormData) {
  // Blank = free delivery off (ADR 0113); a threshold must be above zero.
  const freeFrom = text(data, "freeFrom").trim();
  const freeThresholdFils = freeFrom === "" ? null : aedToFils(freeFrom);
  if (freeThresholdFils === 0)
    throw new FormValidationError(
      "Leave free delivery empty to switch it off, or enter an amount above zero.",
    );
  return validate(deliveryConfigurationWriteRequestSchema, {
    version,
    value: {
      flatFeeFils: aedToFils(text(data, "fee")),
      etaText: text(data, "etaText"),
      freeThresholdFils,
    },
  });
}
export function managementError(error: unknown, mutation = false) {
  if (error instanceof FormValidationError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 409 && error.code === "REVIEW_NOT_ALLOWED")
      return "A review link is only for a delivered order.";
    if (error.status === 409 && error.code === "NOTHING_TO_REVIEW")
      return "Every product of this order has been reviewed already.";
    if (error.status === 409 && error.code === "STORE_DOMAIN_REQUIRED")
      return "Set the store's domain in Settings first: the link points to the store.";
    if (error.status === 409 && error.code === "IN_USE")
      return "Other records still depend on this (published products or stock history), so it is kept.";
    if (error.status === 409 && error.code === "DUPLICATE")
      return "That name or link is already used (including in Trash). Choose another.";
    if (error.status === 409 && error.code === "IMAGE_LIMIT")
      return `This product already has ${MAX_PRODUCT_IMAGES} images or uploads in progress. Remove one first.`;
    if (error.status === 409 && error.code === "MEDIA_NOT_READY")
      return "This image is not processed yet. Wait for it to be ready.";
    if (error.status === 409 && error.code === "VARIANT_MISMATCH")
      return "That flavour is not one of this product's. Reload and choose again.";
    if (error.status === 409 && error.code === "ORDER_MISMATCH")
      return "The gallery changed meanwhile. Reload and arrange again.";
    if (error.status === 409 && error.code === "UPLOAD_EXPIRED")
      return "The upload took too long. Choose the file again.";
    if (error.status === 409 && error.code === "UPLOAD_MISSING")
      return "The file did not arrive. Choose the file again.";
    if (error.status === 409 && error.code === "VERSION_CONFLICT")
      return "Someone changed this meanwhile. Reload current values and try again.";
    if (error.status === 409 && error.code === "ORDER_NOT_EDITABLE")
      return "This order can no longer accept those changes. Reload its current status.";
    if (error.status === 409 && error.code === "ORDER_NOT_CANCELLABLE")
      return "This order can no longer be cancelled: it is delivered or already cancelled. Reload it.";
    if (error.status === 409 && error.code === "RETURN_INCOMPLETE")
      return "Classify every item: resellable and damaged units must add up to the quantity sent.";
    if (error.status === 409 && error.code === "COLLECTION_NOT_ALLOWED")
      return "Cash can be recorded only once, for a delivered order. Reload it.";
    if (error.status === 409 && error.code === "NOT_COLLECTED")
      return "There is no cash record to correct yet. Reload the order.";
    if (error.status === 409 && error.code === "QUOTE_CHANGED")
      return "The total changed since it was shown. Get the total again and check it.";
    if (error.status === 409 && error.code === "QUOTE_EXPIRED")
      return "The total was shown too long ago. Get the total again.";
    if (error.status === 409 && error.code === "IDEMPOTENCY_CONFLICT")
      return "An order was already created from this form with other details. Check the order list; leave and reopen New order to create another.";
    if (error.status === 409 && error.code === "IDEMPOTENCY_IN_PROGRESS")
      return "The order is still being created. Press Create again in a moment.";
    if (error.status === 409 && error.code === "CHECKOUT_RECOVERY_REQUIRED")
      return "This order was already created earlier. Check the order list before creating another.";
    if (error.status === 409 && error.code === "NO_CHANGES")
      return "Change at least one value before saving.";
    if (error.status === 409 && error.code === "INSUFFICIENT_STOCK")
      return "There is not enough stock for the requested quantity.";
    if (error.status === 409 && error.code === "VARIANT_UNAVAILABLE")
      return "One selected item is no longer available for ordering.";
    if (error.status === 409 && error.code === "AREA_UNAVAILABLE")
      return "That delivery area is no longer available.";
    if (error.status === 409 && error.code === "COUPON_LIMIT_REACHED")
      return "That coupon has reached its usage limit.";
    if (error.status === 409 && error.code === "COUPON_INVALID")
      return "That coupon is not currently valid for this order.";
    if (error.status === 409 && error.code === "COMMAND_REUSED")
      return "This saved action belongs to a different change. Reload and try again.";
    if (error.status === 409 && error.code === "LIMIT_BELOW_USES")
      return "Orders already hold more uses than that limit. Choose a limit at or above the uses shown.";
    if (error.status === 409 && error.code === "ALREADY_EXPIRED")
      return "The end time has already passed. Choose a later end, or save the coupon as inactive.";
    if (error.status === 409 && error.code === "TRASHED")
      return "This record is in Trash. Restore it before making changes.";
    if (error.status === 409)
      return "This change conflicts with current data or account rules. Reload current values before trying again.";
    if (error.status === 403) return "You no longer have access to this action.";
    if (error.status === 400) return "Check the required fields, formats and limits.";
    if (error.status === 404) return "This record is no longer available. Reload the list.";
    if (error.status === 429)
      return error.retryAfter
        ? `Too many changes. Try again in ${error.retryAfter} seconds.`
        : "Too many changes. Try again later.";
    if (error.status === 503)
      return "This service is temporarily unavailable. Reload before retrying.";
  }
  return mutation
    ? "Could not confirm whether the change was saved. Reload current values before retrying."
    : "Could not load current values. Reconnect and try again.";
}
