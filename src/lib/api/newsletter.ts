import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

export const NEWSLETTER_CONSENT_VERSION = "2026-09-28";
export const NEWSLETTER_CONSENT_TEXT =
  "Wyrażam zgodę na otrzymywanie newslettera Tata Na Baczności na podany adres e-mail. Zgodę mogę wycofać w każdej chwili.";

export const newsletterSchema = z.object({
  first_name: z.string().trim().max(100, "Imię jest za długie").optional(),
  email: z.string().trim().toLowerCase().email("Podaj poprawny adres e-mail").max(255, "Adres jest za długi"),
  consent: z.boolean().refine((value) => value, "Zaznacz zgodę na otrzymywanie newslettera"),
});

export const SUBSCRIBE_STATUSES = ["subscribed", "already", "resubscribed", "pending"] as const;
export type SubscribeResult = { status: (typeof SUBSCRIBE_STATUSES)[number] };

const INVALID_RESPONSE = "Usługa newslettera zwróciła nieprawidłową odpowiedź.";

// The forms show success only for an answer the backend actually gave.
function confirmed(result: unknown): { ok: true } {
  if (!result || typeof result !== "object" || (result as { ok?: unknown }).ok !== true) throw new Error(INVALID_RESPONSE);
  return { ok: true };
}

/** Text for a failed subscription: backend refusals the visitor can act on, otherwise the form's own fallback. */
export function subscribeErrorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  if (/Zbyt wiele/.test(message)) return "Zbyt wiele prób z tego połączenia. Spróbuj ponownie później.";
  if (/antyspam/.test(message)) return "Formularz został wysłany zbyt szybko. Odczekaj chwilę i spróbuj ponownie.";
  if (/SMTP|wiadomości potwierdzającej/.test(message)) return "Zapis nie został przyjęty: nie możemy teraz wysłać wiadomości potwierdzającej. Spróbuj ponownie później.";
  return fallback;
}

type UnsubscribeInput =
  | { token: string }
  | { email: string; website?: string };

type ApiError = { message?: unknown };

async function invokeNewsletter<T>(
  action: "subscribe" | "unsubscribe" | "confirm",
  data: Record<string, unknown>,
): Promise<T> {
  const { data: result, error } = await supabase.functions.invoke<T>("tnb-newsletter", {
    body: { action, data },
  });

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as ApiError | null;
      if (typeof payload?.message === "string" && payload.message.trim()) {
        throw new Error(payload.message);
      }
    }
    throw new Error(error.message || "Nie udało się połączyć z usługą newslettera.");
  }
  if (result === null) throw new Error("Usługa newslettera zwróciła pustą odpowiedź.");
  return result as T;
}

export function subscribeNewsletter({
  data,
}: {
  data: z.input<typeof newsletterSchema> & {
    website?: string;
    elapsedMs: number;
    source?: "homepage" | "prelaunch";
  };
}): Promise<SubscribeResult> {
  return invokeNewsletter<unknown>("subscribe", data).then((result) => {
    const status = (result as { status?: unknown } | undefined)?.status;
    if (!SUBSCRIBE_STATUSES.includes(status as SubscribeResult["status"])) throw new Error(INVALID_RESPONSE);
    return { status: status as SubscribeResult["status"] };
  });
}

export function unsubscribeNewsletter({
  data,
}: {
  data: UnsubscribeInput;
}): Promise<{ ok: true }> {
  return invokeNewsletter<unknown>("unsubscribe", data).then(confirmed);
}

export function confirmNewsletter({ data }: { data: { token: string } }): Promise<{ ok: true }> {
  return invokeNewsletter<unknown>("confirm", data).then(confirmed);
}
