import { supabase } from "@/integrations/supabase/client";

export const ROLE_VALUES = ["superadmin", "admin", "moderator", "editor", "support", "premium"] as const;
export type UserRole = (typeof ROLE_VALUES)[number];

type ListUsersInput = {
  q: string;
  role: "" | "none" | UserRole;
  status: "" | "confirmed" | "unconfirmed";
  page: number;
};

type AdminUser = {
  id: string;
  email: string | null;
  created_at: string;
  confirmed: boolean;
  last_sign_in_at: string | null;
  banned: boolean;
  name: string | null;
  nick: string | null;
  roles: string[];
  tnb_id: string | null;
};

type ListUsersResult = {
  rows: AdminUser[];
  total: number;
  pageSize: number;
  canManage: boolean;
};

type UserDetailResult = AdminUser & {
  providers: string[];
  isSelf: boolean;
  canManage: boolean;
  banned_until: string | null;
};

type EdgeErrorBody = {
  message?: unknown;
  error?: unknown;
};

export async function invokeUsers<T>(body: Record<string, unknown>): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error("Nie udało się odczytać sesji. Zaloguj się ponownie.");
  }

  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  }

  const { data, error } = await supabase.functions.invoke<T>("tnb-users", {
    body,
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (error) {
    const context = (error as { context?: unknown }).context;
    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as EdgeErrorBody | null;
      if (payload && typeof payload.message === "string" && payload.message.trim()) {
        throw new Error(payload.message);
      }
    }
    throw new Error(error.message || "Nie udało się połączyć z usługą użytkowników.");
  }

  if (data === null) {
    throw new Error("Usługa użytkowników zwróciła pustą odpowiedź.");
  }

  return data;
}

export async function listUsers({ data }: { data: ListUsersInput }): Promise<ListUsersResult> {
  return invokeUsers<ListUsersResult>({ action: "listUsers", ...data });
}

export async function getUserDetail({ data }: { data: { id: string } }): Promise<UserDetailResult> {
  return invokeUsers<UserDetailResult>({ action: "getUserDetail", ...data });
}

export async function setUserRole({
  data,
}: {
  data: { id: string; role: UserRole; grant: boolean };
}): Promise<{ ok: true }> {
  return invokeUsers<{ ok: true }>({ action: "setUserRole", ...data });
}

export async function banUser({ data }: { data: { id: string; reason: string } }): Promise<{ ok: true }> {
  return invokeUsers<{ ok: true }>({ action: "banUser", ...data });
}

export async function suspendUser({
  data,
}: {
  data: { id: string; until: string; reason: string };
}): Promise<{ ok: true }> {
  return invokeUsers<{ ok: true }>({ action: "suspendUser", ...data });
}

export async function adminResetPassword({ data }: { data: { id: string } }): Promise<{ ok: true }> {
  return invokeUsers<{ ok: true }>({ action: "adminResetPassword", ...data });
}

export async function resetUser2fa({ data }: { data: { id: string; eventId?: string } }): Promise<{ ok: true; authMfa?: "cleared" | "retained" | "incomplete" }> {
  const body: Record<string, unknown> = { action: "resetUser2fa", id: data.id };
  if (data.eventId) body["eventId"] = data.eventId;
  return invokeUsers<{ ok: true; authMfa?: "cleared" | "retained" | "incomplete" }>(body);
}

export async function unbanUser({ data }: { data: { id: string } }): Promise<{ ok: true }> {
  return invokeUsers<{ ok: true }>({ action: "unbanUser", id: data.id });
}
