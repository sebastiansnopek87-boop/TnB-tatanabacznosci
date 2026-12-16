// Rows of the waiting list / newsletter as the admin panel shows them.
// One table (newsletter_subscribers) holds both: the pre-launch form and the newsletter form.

export type SubscriberRow = {
  id: string; first_name: string | null; email: string; status: string; source: string; consent_text: string; consent_version: string;
  consent_given_at: string; opt_in_method: string; confirmed_at: string | null; unsubscribed_at: string | null;
  subscribe_count: number; created_at: string; updated_at: string;
};
export type SubscriberSource = "all" | "homepage" | "prelaunch";

// "homepage" is also what every sign-up stored before the forms were told apart carries.
export const SUBSCRIBER_SOURCE: Record<string, string> = {
  prelaunch: "Strona przedpremierowa",
  homepage: "Formularz na stronie",
};
export const sourceLabel = (source: string) => SUBSCRIBER_SOURCE[source] ?? "Inne";

const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** A row the list can show: anything else means the backend answer cannot be trusted. */
export function isSubscriberRow(row: unknown): row is SubscriberRow {
  if (!row || typeof row !== "object") return false;
  const r = row as { [K in keyof SubscriberRow]?: unknown };
  return text(r.id) && text(r.email) && text(r.status) && text(r.created_at) && typeof r.source === "string";
}

/** The list exactly as the backend gave it, or an error. Never an empty list in place of a bad answer. */
export function readSubscribers(raw: unknown): SubscriberRow[] {
  if (!Array.isArray(raw) || !raw.every(isSubscriberRow)) throw new Error("Panel administratora zwrócił nieprawidłową listę zapisów.");
  return raw;
}

export const bySource = (rows: SubscriberRow[], source: SubscriberSource) =>
  source === "all" ? rows : rows.filter((r) => r.source === source);

export function summarize(rows: SubscriberRow[]) {
  const n = (test: (r: SubscriberRow) => boolean) => rows.filter(test).length;
  return {
    total: rows.length,
    active: n((r) => r.status === "active"),
    pending: n((r) => r.status === "pending"),
    unsubscribed: n((r) => r.status === "unsubscribed"),
    prelaunch: n((r) => r.source === "prelaunch"),
  };
}
