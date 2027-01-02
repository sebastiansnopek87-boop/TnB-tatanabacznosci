import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, Fragment } from "react";
import { toast } from "sonner";
import {
  listRoles, createRole, updateRole, deleteRole, getRolePermissions,
  listAssignments, assignRole, revokeAssignment,
  listTasks, listTaskAssignees, createTask, updateTaskStatus, addTaskComment,
  listApprovals, createApproval, decideApproval,
  listActivityLog, getMyPermissions,
  type TeamRole, type TeamAssignment, type TeamTask, type TeamApproval, type TeamActivityEntry,
} from "@/lib/api/team";
import { PERMISSION_GROUPS, SUPERADMIN_ONLY, PERMISSION_LABELS } from "@/lib/team-permissions";
import { errMsg, fmtDate } from "@/components/admin/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { listUsers } from "@/lib/api/users";

export const Route = createFileRoute("/_authenticated/admin/zespol")({
  head: () => ({
    meta: [
      { title: "Zespół i uprawnienia — Tata Na Baczności" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TeamCenter,
});

const TASK_STATUS_LABELS: Record<string, string> = {
  open: "Otwarte", in_progress: "W trakcie", review: "Do akceptacji", done: "Gotowe", rejected: "Odrzucone",
};
const PRIORITY_LABELS: Record<string, string> = { low: "Niski", normal: "Normalny", high: "Wysoki" };
const APPROVAL_STATUS_LABELS: Record<string, string> = {
  pending: "Oczekuje", approved: "Zatwierdzony", rejected: "Odrzucony", executed: "Wykonany",
};
const ACTION_LABELS: Record<string, string> = {
  role_created: "Utworzono rolę", role_updated: "Zaktualizowano rolę", role_deleted: "Usunięto rolę",
  role_assigned: "Przypisano rolę", role_revoked: "Odebrano rolę",
  task_created: "Utworzono zadanie", task_status_changed: "Zmieniono status zadania",
  approval_requested: "Wnioskowano o zatwierdzenie", approval_decided: "Rozstrzygnięto wniosek", approval_executed: "Wykonano wniosek",
};

function TeamCenter() {
  const { data: myPerms, error } = useQuery({ queryKey: ["team-perms-self"], queryFn: getMyPermissions, staleTime: 30000 });
  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!myPerms) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;
  const canCreateTasks = myPerms.permissions.includes("team.tasks.manage");
  if (!myPerms.is_admin) {
    const canViewHistory = myPerms.permissions.includes("team.activity.view");
    if (canCreateTasks && canViewHistory) {
      return (
        <Tabs defaultValue="tasks">
          <TabsList>
            <TabsTrigger value="tasks">Zadania</TabsTrigger>
            <TabsTrigger value="history">Historia</TabsTrigger>
          </TabsList>
          <TabsContent value="tasks"><TasksTab canCreate={canCreateTasks} /></TabsContent>
          <TabsContent value="history"><HistoryTab /></TabsContent>
        </Tabs>
      );
    }
    if (canViewHistory) return <HistoryTab />;
    if (canCreateTasks) return <TasksTab canCreate={canCreateTasks} />;
    return <p className="text-sm text-muted-foreground">Brak dostępu do zadań ani historii zespołu.</p>;
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold uppercase">Zespół i uprawnienia</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Zarządzaj rolami zespołowymi, uprawnieniami, zadaniami i wnioskami o zatwierdzenie. Role pracownicze są niezależne od uprawnień użytkowników (zakupy, subskrypcje, Premium).
        </p>
      </div>
      <Tabs defaultValue="roles">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="roles">Role</TabsTrigger>
          <TabsTrigger value="assignments">Przypisania</TabsTrigger>
          <TabsTrigger value="tasks">Zadania</TabsTrigger>
          <TabsTrigger value="approvals">Zatwierdzenia</TabsTrigger>
          <TabsTrigger value="history">Historia</TabsTrigger>
        </TabsList>
        <TabsContent value="roles"><RolesTab /></TabsContent>
        <TabsContent value="assignments"><AssignmentsTab /></TabsContent>
        <TabsContent value="tasks"><TasksTab canCreate={canCreateTasks} /></TabsContent>
        <TabsContent value="approvals"><ApprovalsTab /></TabsContent>
        <TabsContent value="history"><HistoryTab /></TabsContent>
      </Tabs>
    </div>
  );
}

// ===================== ROLE =====================

function RolesTab() {
  const qc = useQueryClient();
  const { data, error, isFetching } = useQuery({ queryKey: ["team-roles"], queryFn: listRoles });
  const { data: myPerms } = useQuery({ queryKey: ["team-perms-self"], queryFn: getMyPermissions, staleTime: 30000 });
  const isSuperadmin = myPerms?.is_superadmin ?? false;
  const [editRole, setEditRole] = useState<{ id?: string; key?: string; name: string; description: string; permissions: string[]; isNew: boolean } | null>(null);
  const [roleToDelete, setRoleToDelete] = useState<TeamRole | null>(null);
  const navigate = useNavigate();

  const delM = useMutation({
    mutationFn: (id: string) => deleteRole({ id }),
    onSuccess: () => { toast.success("Rolę usunięto."); setRoleToDelete(null); qc.invalidateQueries({ queryKey: ["team-roles"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  function previewAsRole(role: TeamRole) {
    getRolePermissions({ roleId: role.id }).then(({ permissions }) => {
      sessionStorage.setItem("tnb.team.preview", JSON.stringify({ roleId: role.id, roleName: role.name, permissions }));
      navigate({ to: "/admin" });
    }).catch((e) => toast.error(errMsg(e)));
  }

  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Role zespołowe ({data.roles.length})</h2>
        {isSuperadmin && <Button onClick={() => setEditRole({ name: "", description: "", permissions: ["dashboard.view"], isNew: true })}>Nowa rola</Button>}
      </div>
      <div className="divide-y divide-border/60 border border-border/60">
        {data.roles.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <span className="font-medium">{r.name}</span>
              {r.is_system && <Badge variant="secondary" className="ml-2 text-xs">systemowa</Badge>}
              <span className="ml-2 text-sm text-muted-foreground">{r.description}</span>
            </div>
            <span className="text-xs text-muted-foreground">{r.permissions_count} uprawnień · {r.assignments_count} przypisań</span>
            <Button size="sm" variant="outline" onClick={() => previewAsRole(r)}>Podgląd panelu</Button>
            {isSuperadmin && <Button size="sm" variant="outline" onClick={() => setEditRole({ id: r.id, key: r.key, name: r.name, description: r.description, permissions: [], isNew: false })}>Edytuj</Button>}
            {isSuperadmin && !r.is_system && <Button size="sm" variant="outline" onClick={() => setRoleToDelete(r)}>Usuń</Button>}
          </div>
        ))}
      </div>
      {editRole && <RoleEditor role={editRole} onClose={() => setEditRole(null)} />}
      <AlertDialog open={!!roleToDelete} onOpenChange={(o) => !o && setRoleToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć rolę „{roleToDelete?.name}„?</AlertDialogTitle>
            <AlertDialogDescription>Rola zostanie oznaczona jako usunięta. Istniejące przypisania zachowają historię. Nie można cofnąć tej operacji.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction disabled={delM.isPending} onClick={() => roleToDelete && delM.mutate(roleToDelete.id)}>{delM.isPending ? "Usuwanie…" : "Usuń"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RoleEditor({ role, onClose }: { role: { id?: string; key?: string; name: string; description: string; permissions: string[]; isNew: boolean }; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(role.name);
  const [key, setKey] = useState(role.key ?? "");
  const [description, setDescription] = useState(role.description);
  const [perms, setPerms] = useState<Set<string>>(() => {
    if (role.permissions.length > 0) return new Set(role.permissions);
    // For existing roles, load permissions via getRolePermissions
    return new Set<string>();
  });
  const [loaded, setLoaded] = useState(!role.id);

  // Load existing permissions for edit mode
  // Use a simpler approach: fetch in effect
  if (role.id && !loaded) {
    getRolePermissions({ roleId: role.id }).then(({ permissions }) => {
      setPerms(new Set(permissions));
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }

  const isSystemSuperadmin = role.key === "superadmin";
  const isSystemAdmin = role.key === "admin";

  function togglePerm(key: string) {
    setPerms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const m = useMutation({
    mutationFn: async () => {
      const permArr = [...perms];
      if (role.isNew) {
        return createRole({ key, name, description, permissions: permArr });
      }
      return updateRole({ id: role.id!, name, description, permissions: permArr });
    },
    onSuccess: () => {
      toast.success(role.isNew ? "Rolę utworzono." : "Rolę zaktualizowano.");
      onClose();
      qc.invalidateQueries({ queryKey: ["team-roles"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!loaded) return <Dialog open><DialogContent><p className="text-sm text-muted-foreground">Ładowanie uprawnień…</p></DialogContent></Dialog>;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{role.isNew ? "Nowa rola" : "Edycja roli"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          {role.isNew && (
            <label className="block text-sm">
              <span className="text-muted-foreground">Klucz (małe litery, cyfry, myślnik)</span>
              <Input className="mt-1" value={key} onChange={(e) => setKey(e.target.value)} placeholder="np. opiekun_spotkan" maxLength={60} />
            </label>
          )}
          <label className="block text-sm">
            <span className="text-muted-foreground">Nazwa</span>
            <Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
          </label>
          <label className="block text-sm">
            <span className="text-muted-foreground">Opis</span>
            <Textarea className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} />
          </label>
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Uprawnienia</h3>
            {isSystemSuperadmin && <p className="text-xs text-muted-foreground">Rola systemowa — wszystkie uprawnienia są zawsze włączone.</p>}
            {PERMISSION_GROUPS.map((g) => (
              <div key={g.key} className="space-y-1.5">
                <p className="text-xs font-semibold uppercase text-muted-foreground">{g.label}</p>
                {g.permissions.map((p) => {
                  const checked = isSystemSuperadmin || perms.has(p.key);
                  const disabled = isSystemSuperadmin || (isSystemAdmin && SUPERADMIN_ONLY.has(p.key));
                  return (
                    <label key={p.key} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={checked} disabled={disabled} onCheckedChange={() => !disabled && togglePerm(p.key)} />
                      <span>{p.label}</span>
                      {SUPERADMIN_ONLY.has(p.key) && <Badge variant="outline" className="text-[10px]">superadmin</Badge>}
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Anuluj</Button>
            <Button disabled={m.isPending || (role.isNew && (!key || !name))} onClick={() => m.mutate()}>{m.isPending ? "Zapisywanie…" : "Zapisz"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===================== PRZYPISANIA =====================

function AssignmentsTab() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["team-assignments"], queryFn: () => listAssignments() });
  const { data: rolesData } = useQuery({ queryKey: ["team-roles"], queryFn: listRoles });
  const [assignDialog, setAssignDialog] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<TeamAssignment | null>(null);

  const revokeM = useMutation({
    mutationFn: (id: string) => revokeAssignment({ assignmentId: id }),
    onSuccess: () => { toast.success("Rolę odebrano."); setRevokeTarget(null); qc.invalidateQueries({ queryKey: ["team-assignments"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;

  const active = data.assignments.filter((a) => !a.revoked_at);
  const revoked = data.assignments.filter((a) => a.revoked_at);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Przypisania ról ({active.length} aktywnych)</h2>
        <Button onClick={() => setAssignDialog(true)}>Przypisz rolę</Button>
      </div>
      <div className="divide-y divide-border/60 border border-border/60">
        {active.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{a.user_email ?? a.user_id}</span>
              <span className="ml-2 text-gold">{a.role_name ?? a.role_key}</span>
              {a.expires_at && <span className="ml-2 text-xs text-muted-foreground">do {fmtDate(a.expires_at)}</span>}
            </span>
            <span className="text-xs text-muted-foreground">{fmtDate(a.assigned_at)}</span>
            <Button size="sm" variant="outline" onClick={() => setRevokeTarget(a)}>Odbierz</Button>
          </div>
        ))}
        {active.length === 0 && <p className="p-4 text-sm text-muted-foreground">Brak aktywnych przypisań.</p>}
      </div>
      {revoked.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 text-sm text-muted-foreground">Historia odebranych ({revoked.length})</summary>
          <div className="divide-y divide-border/60 border border-border/60">
            {revoked.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm opacity-60">
                <span className="min-w-0 flex-1 truncate">{a.user_email ?? a.user_id} — {a.role_name ?? a.role_key}</span>
                <span className="text-xs">odebrano {fmtDate(a.revoked_at)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      {assignDialog && rolesData && <AssignDialog roles={rolesData.roles} onClose={() => setAssignDialog(false)} />}
      <AlertDialog open={!!revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Odebrać rolę „{revokeTarget?.role_name}„?</AlertDialogTitle>
            <AlertDialogDescription>Użytkownik {revokeTarget?.user_email ?? ""} straci dostęp do narzędzi tej roli natychmiast.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction disabled={revokeM.isPending} onClick={() => revokeTarget && revokeM.mutate(revokeTarget.id)}>{revokeM.isPending ? "Odbieranie…" : "Odbierz"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AssignDialog({ roles, onClose }: { roles: TeamRole[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [roleId, setRoleId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const { data: myPerms } = useQuery({ queryKey: ["team-perms-self"], queryFn: getMyPermissions, staleTime: 30000 });
  const selectedRole = roles.find((r) => r.id === roleId);
  const isSystemAdmin = selectedRole?.is_system === true && selectedRole.key === "admin";
  const isSystemSuperadmin = selectedRole?.is_system === true && selectedRole.key === "superadmin";
  const isSuperadmin = myPerms?.is_superadmin ?? false;
  const needsApproval = isSystemAdmin && !isSuperadmin;
  const canAssignDirectly = isSuperadmin || (!isSystemAdmin && !isSystemSuperadmin);
  const { data: approvalsData, error: approvalError, isFetching: isFetchingApproval } = useQuery({
    queryKey: ["team-approvals", "assign-role", selectedUser, roleId],
    queryFn: () => listApprovals({ assignment: { userId: selectedUser!, roleId } }),
    enabled: needsApproval && !!selectedUser,
    staleTime: 0,
    gcTime: 0,
  });
  const approvalId = needsApproval && !approvalError && !isFetchingApproval ? approvalsData?.approvals[0]?.id : undefined;

  const { data: usersData } = useQuery({
    queryKey: ["team-user-search", applied],
    queryFn: () => listUsers({ data: { q: applied, role: "", status: "", page: 0 } }),
    enabled: applied.length > 0,
  });

  const m = useMutation({
    mutationFn: () => {
      const base = expiresAt
        ? { userId: selectedUser!, roleId, expiresAt: new Date(expiresAt).toISOString() }
        : { userId: selectedUser!, roleId };
      return assignRole(approvalId ? { ...base, approvalId } : base);
    },
    onSuccess: () => { toast.success("Rolę przypisano."); onClose(); qc.invalidateQueries({ queryKey: ["team-assignments"] }); qc.invalidateQueries({ queryKey: ["team-approvals"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Przypisz rolę</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="block text-sm"><span className="text-muted-foreground">Szukaj użytkownika</span>
              <div className="flex gap-2">
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="E-mail, imię, nick" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setApplied(search); } }} />
                <Button variant="outline" onClick={() => setApplied(search)}>Szukaj</Button>
              </div>
            </label>
            {usersData && (
              <div className="max-h-48 overflow-y-auto divide-y divide-border/60 border border-border/60">
                {usersData.rows.map((u) => (
                  <button key={u.id} type="button" onClick={() => setSelectedUser(u.id)}
                    className={"flex w-full items-center gap-2 p-2 text-left text-sm hover:bg-foreground/5 " + (selectedUser === u.id ? "bg-gold/10" : "")}>
                    <span className="min-w-0 flex-1 truncate">{u.email ?? "—"}{u.name && <span className="ml-2 text-muted-foreground">{u.name}</span>}</span>
                  </button>
                ))}
                {usersData.rows.length === 0 && <p className="p-2 text-sm text-muted-foreground">Brak wyników.</p>}
              </div>
            )}
          </div>
          <label className="block text-sm"><span className="text-muted-foreground">Rola</span>
            <select className="mt-1 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              <option value="">Wybierz rolę…</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          {isSystemSuperadmin && !isSuperadmin && <p className="text-sm text-muted-foreground">Tę rolę może przypisać wyłącznie superadministrator.</p>}
          {needsApproval && (
            <div className="rounded border border-gold/40 bg-gold/5 p-3 text-sm">
              <p className="font-medium">Ta rola wymaga zatwierdzenia superadmina.</p>
              {!selectedUser ? <p>Wybierz użytkownika, aby sprawdzić wniosek.</p>
                : isFetchingApproval ? <p role="status">Sprawdzanie zatwierdzenia…</p>
                : approvalError ? <p role="alert" className="text-destructive">{errMsg(approvalError)}</p>
                : approvalId ? <p className="mt-1 text-muted-foreground">Znaleziono zatwierdzony wniosek. Przypisanie zostanie wykonane jako realizacja wniosku.</p>
                : <p className="mt-1 text-muted-foreground">Utwórz wniosek w zakładce „Zatwierdzenia” z operacją „assign_role”, typem „user”, identyfikatorem użytkownika i wybierz tę rolę.</p>}
            </div>
          )}
          <label className="block text-sm"><span className="text-muted-foreground">Wygasa (opcjonalnie — dostęp czasowy)</span>
            <Input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Anuluj</Button>
            <Button disabled={m.isPending || !selectedUser || !roleId || (!canAssignDirectly && !approvalId)} onClick={() => m.mutate()}>{m.isPending ? "Przypisywanie…" : "Przypisz"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===================== ZADANIA =====================

function TasksTab({ canCreate }: { canCreate: boolean }) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const { data, error } = useQuery({ queryKey: ["team-tasks", statusFilter], queryFn: () => listTasks({ status: statusFilter }) });
  const [createDialog, setCreateDialog] = useState(false);

  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Zadania ({data.tasks.length})</h2>
        {canCreate && <Button onClick={() => setCreateDialog(true)}>Nowe zadanie</Button>}
      </div>
      <select className="block min-h-9 rounded border border-border bg-background px-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
        <option value="">Wszystkie statusy</option>
        {Object.entries(TASK_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <div className="space-y-3">
        {data.tasks.map((t) => <TaskCard key={t.id} task={t} />)}
        {data.tasks.length === 0 && <p className="border border-border/60 p-4 text-sm text-muted-foreground">Brak zadań.</p>}
      </div>
      {createDialog && <CreateTaskDialog onClose={() => setCreateDialog(false)} />}
    </div>
  );
}

function TaskCard({ task }: { task: TeamTask }) {
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);

  const statusM = useMutation({
    mutationFn: (status: string) => updateTaskStatus({ taskId: task.id, status }),
    onSuccess: () => { toast.success("Status zaktualizowany."); qc.invalidateQueries({ queryKey: ["team-tasks"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const commentM = useMutation({
    mutationFn: () => addTaskComment({ taskId: task.id, body: comment.trim() }),
    onSuccess: () => { setComment(""); qc.invalidateQueries({ queryKey: ["team-tasks"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="border border-border/60 p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{task.title}</h3>
          {task.description && <p className="mt-1 text-sm text-muted-foreground">{task.description}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>Twórca: {task.created_by_email ?? "—"}</span>
            {task.assigned_to_email && <span>Przypisane do: {task.assigned_to_email}</span>}
            <span>Priorytet: {PRIORITY_LABELS[task.priority] ?? task.priority}</span>
            <span>{fmtDate(task.created_at)}</span>
          </div>
        </div>
        <Badge variant={task.status === "done" ? "default" : task.status === "rejected" ? "destructive" : "secondary"}>
          {TASK_STATUS_LABELS[task.status] ?? task.status}
        </Badge>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <select className="min-h-9 rounded border border-border bg-background px-2 text-sm" defaultValue="" onChange={(e) => e.target.value && statusM.mutate(e.target.value)}>
          <option value="" disabled>Zmień status…</option>
          {Object.entries(TASK_STATUS_LABELS).map(([k, v]) => <option key={k} value={k} disabled={k === task.status}>{v}</option>)}
        </select>
        <Button size="sm" variant="outline" onClick={() => setShowComments(!showComments)}>
          Komentarze ({task.comments.length})
        </Button>
      </div>
      {showComments && (
        <div className="mt-3 space-y-2 border-t border-border/60 pt-3">
          {task.comments.map((c) => (
            <div key={c.id} className="text-sm">
              <span className="text-muted-foreground">{c.author_email ?? c.author_id} · {fmtDate(c.created_at)}</span>
              <p>{c.body}</p>
            </div>
          ))}
          <div className="flex gap-2">
            <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Dodaj komentarz lub zgłoś poprawkę…" onKeyDown={(e) => { if (e.key === "Enter" && comment.trim()) commentM.mutate(); }} />
            <Button size="sm" disabled={!comment.trim() || commentM.isPending} onClick={() => commentM.mutate()}>Wyślij</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function CreateTaskDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("normal");
  const [assignedTo, setAssignedTo] = useState("");
  const { data: assigneesData, error: assigneesError } = useQuery({ queryKey: ["team-task-assignees"], queryFn: listTaskAssignees, staleTime: 0, gcTime: 0 });

  const m = useMutation({
    mutationFn: () => createTask({ title, description, priority, ...(assignedTo ? { assignedTo } : {}) }),
    onSuccess: () => { toast.success("Zadanie utworzone."); onClose(); qc.invalidateQueries({ queryKey: ["team-tasks"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nowe zadanie</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <label className="block text-sm"><span className="text-muted-foreground">Tytuł</span>
            <Input className="mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          </label>
          <label className="block text-sm"><span className="text-muted-foreground">Opis</span>
            <Textarea className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
          </label>
          <label className="block text-sm"><span className="text-muted-foreground">Wykonawca (opcjonalnie)</span>
            <select className="mt-1 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} disabled={!assigneesData || !!assigneesError}>
              <option value="">Bez wykonawcy</option>
              {assigneesData?.assignees.map((user) => <option key={user.id} value={user.id}>{user.email ?? user.id}</option>)}
            </select>
          </label>
          {assigneesError ? <p role="alert" className="text-sm text-destructive">{errMsg(assigneesError)}</p> : !assigneesData && <p role="status" className="text-sm text-muted-foreground">Ładowanie wykonawców…</p>}
          <label className="block text-sm"><span className="text-muted-foreground">Priorytet</span>
            <select className="mt-1 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={priority} onChange={(e) => setPriority(e.target.value)}>
              {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Anuluj</Button>
            <Button disabled={!title.trim() || m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Tworzenie…" : "Utwórz"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===================== ZATWIERDZENIA =====================

function ApprovalsTab() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("pending");
  const { data, error } = useQuery({ queryKey: ["team-approvals", statusFilter], queryFn: () => listApprovals({ status: statusFilter }) });
  const { data: myPerms } = useQuery({ queryKey: ["team-perms-self"], queryFn: getMyPermissions, staleTime: 30000 });
  const isSuperadmin = myPerms?.is_superadmin ?? false;
  const [createDialog, setCreateDialog] = useState(false);

  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Wnioski o zatwierdzenie ({data.approvals.length})</h2>
        <Button onClick={() => setCreateDialog(true)}>Nowy wniosek</Button>
      </div>
      <select className="block min-h-9 rounded border border-border bg-background px-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
        <option value="">Wszystkie</option>
        {Object.entries(APPROVAL_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <div className="divide-y divide-border/60 border border-border/60">
        {data.approvals.map((a) => <ApprovalCard key={a.id} approval={a} isSuperadmin={isSuperadmin} />)}
        {data.approvals.length === 0 && <p className="p-4 text-sm text-muted-foreground">Brak wniosków.</p>}
      </div>
      {createDialog && <CreateApprovalDialog onClose={() => setCreateDialog(false)} />}
    </div>
  );
}

function ApprovalCard({ approval, isSuperadmin }: { approval: TeamApproval; isSuperadmin: boolean }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");

  const decideM = useMutation({
    mutationFn: (decision: "approved" | "rejected") => decideApproval({ approvalId: approval.id, decision, note }),
    onSuccess: () => { toast.success("Decyzja zapisana."); qc.invalidateQueries({ queryKey: ["team-approvals"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{approval.operation_type}</h3>
          {approval.reason && <p className="mt-1 text-sm text-muted-foreground">{approval.reason}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>Wnioskujący: {approval.requested_by_email ?? "—"}</span>
            {approval.decided_by_email && <span>Zdecydował: {approval.decided_by_email}</span>}
            <span>{fmtDate(approval.created_at)}</span>
            {approval.expires_at && <span>Wygasa: {fmtDate(approval.expires_at)}</span>}
          </div>
          {approval.note && <p className="mt-1 text-xs">Notatka: {approval.note}</p>}
        </div>
        <Badge variant={approval.status === "approved" ? "default" : approval.status === "rejected" ? "destructive" : "secondary"}>
          {APPROVAL_STATUS_LABELS[approval.status] ?? approval.status}
        </Badge>
      </div>
      {approval.status === "pending" && isSuperadmin && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notatka (opcjonalna)" className="max-w-xs" />
          <Button size="sm" disabled={decideM.isPending} onClick={() => decideM.mutate("approved")}>Zatwierdź</Button>
          <Button size="sm" variant="outline" disabled={decideM.isPending} onClick={() => decideM.mutate("rejected")}>Odrzuć</Button>
        </div>
      )}
    </div>
  );
}

function CreateApprovalDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [operationType, setOperationType] = useState("");
  const [targetType, setTargetType] = useState("user");
  const [targetId, setTargetId] = useState("");
  const [reason, setReason] = useState("");
  const [roleId, setRoleId] = useState("");
  const { data: rolesData } = useQuery({ queryKey: ["team-roles"], queryFn: listRoles });

  const m = useMutation({
    mutationFn: () => createApproval({ operationType, targetType, targetId, reason, ...(roleId ? { roleId } : {}) }),
    onSuccess: () => { toast.success("Wniosek utworzony. Superadministrator otrzyma powiadomienie."); onClose(); qc.invalidateQueries({ queryKey: ["team-approvals"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const isRoleAssignment = operationType.toLowerCase().includes("assign_role") || operationType.toLowerCase().includes("rola");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Wniosek o zatwierdzenie</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <label className="block text-sm"><span className="text-muted-foreground">Operacja (np. assign_role, usunięcie użytkownika, zmiana rachunku wypłat)</span>
            <Input className="mt-1" value={operationType} onChange={(e) => setOperationType(e.target.value)} maxLength={100} />
          </label>
          <label className="block text-sm"><span className="text-muted-foreground">Typ obiektu</span>
            <select className="mt-1 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={targetType} onChange={(e) => setTargetType(e.target.value)}>
              <option value="user">Użytkownik</option>
              <option value="payment">Płatność</option>
              <option value="security">Bezpieczeństwo</option>
              <option value="other">Inne</option>
            </select>
          </label>
          <label className="block text-sm"><span className="text-muted-foreground">Identyfikator obiektu (UUID użytkownika dla przypisania roli)</span>
            <Input className="mt-1" value={targetId} onChange={(e) => setTargetId(e.target.value)} maxLength={200} />
          </label>
          {isRoleAssignment && rolesData && (
            <label className="block text-sm"><span className="text-muted-foreground">Rola (dla operacji przypisania roli)</span>
              <select className="mt-1 block min-h-11 w-full rounded border border-border bg-background px-2 text-base" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Wybierz rolę…</option>
                {rolesData.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm"><span className="text-muted-foreground">Uzasadnienie</span>
            <Textarea className="mt-1" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Anuluj</Button>
            <Button disabled={!operationType.trim() || m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Tworzenie…" : "Utwórz wniosek"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===================== HISTORIA =====================

function HistoryTab() {
  const [page, setPage] = useState(0);
  const { data, error } = useQuery({ queryKey: ["team-activity", page], queryFn: () => listActivityLog({ page }) });

  if (error) return <p className="text-sm text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Ładowanie…</p>;

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Historia działań zespołu ({data.total})</h2>
      <div className="divide-y divide-border/60 border border-border/60">
        {data.entries.map((e) => (
          <div key={e.id} className="p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-gold">{ACTION_LABELS[e.action] ?? e.action}</span>
              <span className="text-xs text-muted-foreground">{e.actor_email ?? e.actor_id}</span>
              <span className="text-xs text-muted-foreground">{fmtDate(e.created_at)}</span>
            </div>
            {e.detail && <p className="mt-0.5 text-muted-foreground">{e.detail}</p>}
          </div>
        ))}
        {data.entries.length === 0 && <p className="p-4 text-sm text-muted-foreground">Brak wpisów.</p>}
      </div>
      <div className="flex items-center gap-3 text-sm">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Poprzednia</Button>
        <span className="text-muted-foreground">Strona {page + 1} z {pages}</span>
        <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Następna</Button>
      </div>
    </div>
  );
}
