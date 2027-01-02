import { supabase } from "@/integrations/supabase/client";

export type TeamRole = {
  id: string;
  key: string;
  name: string;
  description: string;
  is_system: boolean;
  created_at: string;
  created_by: string | null;
  permissions_count: number;
  assignments_count: number;
};

export type TeamAssignment = {
  id: string;
  user_id: string;
  user_email: string | null;
  role_id: string;
  role_key: string | null;
  role_name: string | null;
  assigned_by: string;
  assigned_at: string;
  expires_at: string | null;
  revoked_at: string | null;
};

export type TeamTask = {
  id: string;
  title: string;
  description: string;
  status: "open" | "in_progress" | "review" | "done" | "rejected";
  priority: "low" | "normal" | "high";
  assigned_to: string | null;
  assigned_to_email: string | null;
  created_by: string;
  created_by_email: string | null;
  created_at: string;
  updated_at: string;
  comments: Array<{ id: string; author_id: string; author_email: string | null; body: string; created_at: string }>;
};

export type TeamApproval = {
  id: string;
  operation_type: string;
  target_type: string;
  target_id: string | null;
  reason: string;
  status: "pending" | "approved" | "rejected" | "executed";
  requested_by: string;
  requested_by_email: string | null;
  decided_by: string | null;
  decided_by_email: string | null;
  decided_at: string | null;
  executed_at: string | null;
  note: string | null;
  expires_at: string | null;
  created_at: string;
};

export type TeamActivityEntry = {
  id: string;
  actor_id: string;
  actor_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  detail: string | null;
  created_at: string;
};

type EdgeErrorBody = { message?: unknown };

async function invokeTeam<T>(action: string, data?: Record<string, unknown>): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  const { data: result, error } = await supabase.functions.invoke<T>("tnb-team", {
    body: { ...data, action },
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (error) {
    const context = (error as { context?: unknown }).context;
    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as EdgeErrorBody | null;
      if (payload && typeof payload.message === "string" && payload.message.trim()) throw new Error(payload.message);
    }
    throw new Error(error.message || "Nie udało się połączyć z usługą zespołu.");
  }
  if (result === null) throw new Error("Usługa zespołu zwróciła pustą odpowiedź.");
  return result as T;
}

// --- Role ---
export function listRoles(): Promise<{ roles: TeamRole[] }> {
  return invokeTeam("listRoles");
}
export function createRole(data: { key: string; name: string; description: string; permissions: string[] }): Promise<{ ok: true; id: string }> {
  return invokeTeam("createRole", data);
}
export function updateRole(data: { id: string; name?: string; description?: string; permissions?: string[] }): Promise<{ ok: true }> {
  return invokeTeam("updateRole", data);
}
export function deleteRole(data: { id: string }): Promise<{ ok: true }> {
  return invokeTeam("deleteRole", data);
}
export function getRolePermissions(data: { roleId: string }): Promise<{ role: Omit<TeamRole, "permissions_count" | "assignments_count">; permissions: string[] }> {
  return invokeTeam("getRolePermissions", data);
}

// --- Przypisania ---
export function listAssignments(data?: { userId?: string }): Promise<{ assignments: TeamAssignment[] }> {
  return invokeTeam("listAssignments", data ?? {});
}
export function assignRole(data: { userId: string; roleId: string; expiresAt?: string; approvalId?: string }): Promise<{ ok: true; id: string }> {
  return invokeTeam("assignRole", data);
}
export function revokeAssignment(data: { assignmentId: string }): Promise<{ ok: true }> {
  return invokeTeam("revokeAssignment", data);
}

// --- Zadania ---
export function listTaskAssignees(): Promise<{ assignees: Array<{ id: string; email: string | null }> }> {
  return invokeTeam("listTaskAssignees");
}
export function listTasks(data?: { status?: string }): Promise<{ tasks: TeamTask[] }> {
  return invokeTeam("listTasks", data ?? {});
}
export function createTask(data: { title: string; description: string; assignedTo?: string; priority: string }): Promise<{ ok: true; id: string }> {
  return invokeTeam("createTask", data);
}
export function updateTaskStatus(data: { taskId: string; status: string }): Promise<{ ok: true }> {
  return invokeTeam("updateTaskStatus", data);
}
export function addTaskComment(data: { taskId: string; body: string }): Promise<{ ok: true; id: string }> {
  return invokeTeam("addTaskComment", data);
}

// --- Zatwierdzenia ---
export function listApprovals(data?: { status?: string; assignment?: { userId: string; roleId: string } }): Promise<{ approvals: TeamApproval[] }> {
  return invokeTeam("listApprovals", data ?? {});
}
export function createApproval(data: { operationType: string; targetType: string; targetId?: string; reason?: string; expiresAt?: string; roleId?: string }): Promise<{ ok: true; id: string }> {
  return invokeTeam("createApproval", data);
}
export function decideApproval(data: { approvalId: string; decision: "approved" | "rejected"; note?: string }): Promise<{ ok: true }> {
  return invokeTeam("decideApproval", data);
}

// --- Historia ---
export function listActivityLog(data?: { page?: number }): Promise<{ entries: TeamActivityEntry[]; total: number; page: number; pageSize: number }> {
  return invokeTeam("listActivityLog", data ?? {});
}

// --- Moje uprawnienia ---
export function getMyPermissions(): Promise<{ permissions: string[]; is_superadmin: boolean; is_admin: boolean }> {
  return invokeTeam("getMyPermissions");
}
