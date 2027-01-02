import { describe, it, expect } from "vitest";
import { PERMISSION_GROUPS, ALL_PERMISSION_KEYS, SUPERADMIN_ONLY, PERMISSION_LABELS, hasPermission, canSeeMenuLink, requiresApproval, menuPermission } from "./team-permissions";

describe("team-permissions", () => {
  describe("PERMISSION_GROUPS", () => {
    it("has 10 groups", () => {
      expect(PERMISSION_GROUPS).toHaveLength(10);
    });

    it("every group has at least one permission", () => {
      for (const g of PERMISSION_GROUPS) {
        expect(g.permissions.length).toBeGreaterThan(0);
      }
    });

    it("every permission key is unique", () => {
      const keys = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  describe("ALL_PERMISSION_KEYS", () => {
    it("includes all permission keys from groups", () => {
      const groupKeys = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));
      expect(ALL_PERMISSION_KEYS).toEqual(expect.arrayContaining(groupKeys));
      expect(ALL_PERMISSION_KEYS.length).toBe(groupKeys.length);
    });
  });

  describe("PERMISSION_LABELS", () => {
    it("has a label for every permission", () => {
      for (const key of ALL_PERMISSION_KEYS) {
        expect(PERMISSION_LABELS[key]).toBeTruthy();
      }
    });
  });

  describe("SUPERADMIN_ONLY", () => {
    it("contains system.security.manage", () => {
      expect(SUPERADMIN_ONLY.has("system.security.manage")).toBe(true);
    });

    it("contains system.settings.manage", () => {
      expect(SUPERADMIN_ONLY.has("system.settings.manage")).toBe(true);
    });

    it("contains team.roles.manage", () => {
      expect(SUPERADMIN_ONLY.has("team.roles.manage")).toBe(true);
    });

    it("contains communication.smtp.configure", () => {
      expect(SUPERADMIN_ONLY.has("communication.smtp.configure")).toBe(true);
    });

    it("does not contain dashboard.view", () => {
      expect(SUPERADMIN_ONLY.has("dashboard.view")).toBe(false);
    });
  });

  describe("hasPermission", () => {
    it("returns true when permission is in list", () => {
      expect(hasPermission(["dashboard.view", "content.articles.manage"], "dashboard.view")).toBe(true);
    });

    it("returns false when permission is not in list", () => {
      expect(hasPermission(["dashboard.view"], "content.articles.manage")).toBe(false);
    });

    it("returns false for empty list", () => {
      expect(hasPermission([], "dashboard.view")).toBe(false);
    });
  });

  describe("menuPermission", () => {
    it("returns dashboard.view for /admin", () => {
      expect(menuPermission("/admin")).toBe("dashboard.view");
    });

    it("returns content.articles.manage for /admin/artykuly", () => {
      expect(menuPermission("/admin/artykuly")).toBe("content.articles.manage");
    });

    it("returns system.security.manage for /admin/bezpieczenstwo", () => {
      expect(menuPermission("/admin/bezpieczenstwo")).toBe("system.security.manage");
    });

    it("returns team.roles.manage for /admin/zespol", () => {
      expect(menuPermission("/admin/zespol")).toBe("team.roles.manage");
    });

    it("uses hash when provided", () => {
      expect(menuPermission("/admin/ustawienia", "moduly")).toBe("system.modules.manage");
    });

    it("returns undefined for unknown path", () => {
      expect(menuPermission("/admin/nieznane")).toBeUndefined();
    });
  });

  describe("canSeeMenuLink", () => {
    it("returns true for superadmin regardless of permissions", () => {
      expect(canSeeMenuLink([], "/admin/bezpieczenstwo", undefined, { isSuperadmin: true })).toBe(true);
    });

    it("returns true when no permission required for path", () => {
      expect(canSeeMenuLink([], "/admin/nieznane")).toBe(true);
    });

    it("returns true when user has required permission", () => {
      expect(canSeeMenuLink(["content.articles.manage"], "/admin/artykuly")).toBe(true);
    });

    it("returns false when user lacks required permission", () => {
      expect(canSeeMenuLink([], "/admin/artykuly")).toBe(false);
    });

    it("keeps existing tools visible for admins without team assignments", () => {
      expect(canSeeMenuLink([], "/admin/wiadomosci", undefined, { isAdmin: true })).toBe(true);
      expect(canSeeMenuLink([], "/admin/zamowienia", undefined, { isAdmin: true })).toBe(true);
    });

    it("returns true for admin seeing superadmin-only items (with approval mark)", () => {
      expect(canSeeMenuLink([], "/admin/bezpieczenstwo", undefined, { isAdmin: true })).toBe(true);
    });

    it("returns false for non-admin lacking superadmin-only permission", () => {
      expect(canSeeMenuLink([], "/admin/bezpieczenstwo")).toBe(false);
    });

    it("returns true for superadmin seeing /admin/zespol", () => {
      expect(canSeeMenuLink([], "/admin/zespol", undefined, { isSuperadmin: true })).toBe(true);
    });

    it("returns true for admin seeing /admin/zespol (team.roles.manage is superadmin-only)", () => {
      expect(canSeeMenuLink([], "/admin/zespol", undefined, { isAdmin: true })).toBe(true);
    });

    it("returns false for regular user seeing /admin/zespol", () => {
      expect(canSeeMenuLink([], "/admin/zespol")).toBe(false);
    });
  });

  describe("requiresApproval", () => {
    it("returns true for superadmin-only paths", () => {
      expect(requiresApproval("/admin/bezpieczenstwo")).toBe(true);
      expect(requiresApproval("/admin/ustawienia", "dane")).toBe(true);
      expect(requiresApproval("/admin/zespol")).toBe(true);
      expect(requiresApproval("/admin/ustawienia-email")).toBe(true);
    });

    it("returns false for non-superadmin-only paths", () => {
      expect(requiresApproval("/admin/artykuly")).toBe(false);
      expect(requiresApproval("/admin/spotkania")).toBe(false);
      expect(requiresApproval("/admin/uzytkownicy")).toBe(false);
    });

    it("returns false for unknown paths", () => {
      expect(requiresApproval("/admin/nieznane")).toBe(false);
    });
  });

  describe("role-based access scenarios", () => {
    // Redaktor naczelny permissions (from SYSTEM_ROLES in Edge function)
    const editorInChief = ["dashboard.view", "content.articles.manage", "content.podcast.manage", "content.multimedia.manage", "content.ai.use", "content.standards.manage", "community.moderate", "community.reports.handle", "users.list", "team.tasks.manage", "team.approvals.handle", "team.activity.view"];

    it("editor_in_chief sees articles", () => {
      expect(canSeeMenuLink(editorInChief, "/admin/artykuly")).toBe(true);
    });

    it("editor_in_chief sees community moderation", () => {
      expect(canSeeMenuLink(editorInChief, "/admin/spolecznosc")).toBe(true);
    });

    it("editor_in_chief cannot see meetings", () => {
      expect(canSeeMenuLink(editorInChief, "/admin/spotkania")).toBe(false);
    });

    it("editor_in_chief cannot see sales/payments", () => {
      expect(canSeeMenuLink(editorInChief, "/admin/platnosci")).toBe(false);
      expect(canSeeMenuLink(editorInChief, "/admin/zamowienia")).toBe(false);
    });

    it("editor_in_chief cannot see security center (superadmin-only)", () => {
      expect(canSeeMenuLink(editorInChief, "/admin/bezpieczenstwo")).toBe(false);
    });

    // Redaktor permissions
    const editor = ["dashboard.view", "content.articles.manage", "content.ai.use", "team.tasks.manage", "team.activity.view"];

    it("editor sees articles", () => {
      expect(canSeeMenuLink(editor, "/admin/artykuly")).toBe(true);
    });

    it("editor sees AI assistant", () => {
      expect(canSeeMenuLink(editor, "/admin/asystent-ai")).toBe(true);
    });

    it("editor cannot see podcast", () => {
      expect(canSeeMenuLink(editor, "/admin/podcast")).toBe(false);
    });

    it("editor cannot see community moderation", () => {
      expect(canSeeMenuLink(editor, "/admin/spolecznosc")).toBe(false);
    });

    it("editor cannot see users list", () => {
      expect(canSeeMenuLink(editor, "/admin/uzytkownicy")).toBe(false);
    });

    // Moderator permissions
    const moderator = ["dashboard.view", "community.moderate", "community.reports.handle", "team.tasks.manage", "team.activity.view"];

    it("moderator sees community", () => {
      expect(canSeeMenuLink(moderator, "/admin/spolecznosc")).toBe(true);
    });

    it("moderator sees reports", () => {
      expect(canSeeMenuLink(moderator, "/admin/zgloszenia-glos")).toBe(true);
    });

    it("moderator cannot see articles", () => {
      expect(canSeeMenuLink(moderator, "/admin/artykuly")).toBe(false);
    });

    // Obsługa użytkowników permissions
    const support = ["dashboard.view", "users.list", "communication.messages.read", "team.tasks.manage", "team.activity.view"];

    it("support sees users list", () => {
      expect(canSeeMenuLink(support, "/admin/uzytkownicy")).toBe(true);
    });

    it("support sees messages", () => {
      expect(canSeeMenuLink(support, "/admin/wiadomosci")).toBe(true);
    });

    it("support cannot see articles", () => {
      expect(canSeeMenuLink(support, "/admin/artykuly")).toBe(false);
    });

    it("support cannot see payments", () => {
      expect(canSeeMenuLink(support, "/admin/platnosci")).toBe(false);
    });

    // Koordynator spotkań permissions
    const meetingsCoord = ["dashboard.view", "meetings.manage", "meetings.consultations.manage", "team.tasks.manage", "team.activity.view"];

    it("meetings_coordinator sees meetings", () => {
      expect(canSeeMenuLink(meetingsCoord, "/admin/spotkania")).toBe(true);
    });

    it("meetings_coordinator sees consultations", () => {
      expect(canSeeMenuLink(meetingsCoord, "/admin/rozmowy")).toBe(true);
    });

    it("meetings_coordinator cannot see articles", () => {
      expect(canSeeMenuLink(meetingsCoord, "/admin/artykuly")).toBe(false);
    });

    // Specjalista sprzedaży permissions
    const salesSpec = ["dashboard.view", "sales.orders.view", "sales.products.manage", "sales.delivery.manage", "team.tasks.manage", "team.activity.view"];

    it("sales_specialist sees orders", () => {
      expect(canSeeMenuLink(salesSpec, "/admin/zamowienia")).toBe(true);
    });

    it("sales_specialist sees payments", () => {
      expect(canSeeMenuLink(salesSpec, "/admin/platnosci")).toBe(true);
    });

    it("sales_specialist cannot see articles", () => {
      expect(canSeeMenuLink(salesSpec, "/admin/artykuly")).toBe(false);
    });

    it("sales_specialist cannot see users", () => {
      expect(canSeeMenuLink(salesSpec, "/admin/uzytkownicy")).toBe(false);
    });

    // Księgowość permissions
    const accounting = ["dashboard.view", "sales.orders.view", "finance.invoices.view", "finance.payouts.view", "team.tasks.manage", "team.activity.view"];

    it("accounting sees orders", () => {
      expect(canSeeMenuLink(accounting, "/admin/zamowienia")).toBe(true);
    });

    it("accounting sees payments (invoices subset)", () => {
      expect(canSeeMenuLink(accounting, "/admin/platnosci")).toBe(true);
    });

    it("accounting cannot see articles", () => {
      expect(canSeeMenuLink(accounting, "/admin/artykuly")).toBe(false);
    });

    // Opiekun multimediów permissions
    const multimediaMgr = ["dashboard.view", "content.multimedia.manage", "content.podcast.manage", "team.tasks.manage", "team.activity.view"];

    it("multimedia_manager sees multimedia", () => {
      expect(canSeeMenuLink(multimediaMgr, "/admin/multimedia")).toBe(true);
    });

    it("multimedia_manager sees podcast", () => {
      expect(canSeeMenuLink(multimediaMgr, "/admin/podcast")).toBe(true);
    });

    it("multimedia_manager cannot see articles", () => {
      expect(canSeeMenuLink(multimediaMgr, "/admin/artykuly")).toBe(false);
    });

    // Lider lokalny permissions
    const localLeader = ["dashboard.view", "meetings.manage", "community.moderate", "team.tasks.manage", "team.activity.view"];

    it("local_leader sees meetings", () => {
      expect(canSeeMenuLink(localLeader, "/admin/spotkania")).toBe(true);
    });

    it("local_leader sees community", () => {
      expect(canSeeMenuLink(localLeader, "/admin/spolecznosc")).toBe(true);
    });

    it("local_leader cannot see articles", () => {
      expect(canSeeMenuLink(localLeader, "/admin/artykuly")).toBe(false);
    });

    it("local_leader cannot see payments", () => {
      expect(canSeeMenuLink(localLeader, "/admin/platnosci")).toBe(false);
    });
  });

  describe("denied action scenarios", () => {
    // A regular editor should NOT be able to see admin-only tools
    const editor = ["dashboard.view", "content.articles.manage", "content.ai.use", "team.tasks.manage", "team.activity.view"];

    it("editor denied: security center", () => {
      expect(canSeeMenuLink(editor, "/admin/bezpieczenstwo")).toBe(false);
    });

    it("editor denied: team center (roles management)", () => {
      expect(canSeeMenuLink(editor, "/admin/zespol")).toBe(false);
    });

    it("editor denied: SMTP settings", () => {
      expect(canSeeMenuLink(editor, "/admin/ustawienia-email")).toBe(false);
    });

    it("editor denied: platform settings (dane)", () => {
      expect(canSeeMenuLink(editor, "/admin/ustawienia", "dane")).toBe(false);
    });

    it("editor denied: user management", () => {
      expect(canSeeMenuLink(editor, "/admin/uzytkownicy")).toBe(false);
    });

    // Admin (app_role) can SEE superadmin-only items but must request approval
    it("admin sees security center but requires approval", () => {
      expect(canSeeMenuLink([], "/admin/bezpieczenstwo", undefined, { isAdmin: true })).toBe(true);
      expect(requiresApproval("/admin/bezpieczenstwo")).toBe(true);
    });

    it("admin sees team center but requires approval", () => {
      expect(canSeeMenuLink([], "/admin/zespol", undefined, { isAdmin: true })).toBe(true);
      expect(requiresApproval("/admin/zespol")).toBe(true);
    });

    it("admin sees SMTP settings but requires approval", () => {
      expect(canSeeMenuLink([], "/admin/ustawienia-email", undefined, { isAdmin: true })).toBe(true);
      expect(requiresApproval("/admin/ustawienia-email")).toBe(true);
    });
  });

  describe("multi-role combination", () => {
    // A user with both editor and moderator roles should have combined permissions
    const editor = ["dashboard.view", "content.articles.manage", "content.ai.use", "team.tasks.manage", "team.activity.view"];
    const moderator = ["dashboard.view", "community.moderate", "community.reports.handle", "team.tasks.manage", "team.activity.view"];
    const combined = [...new Set([...editor, ...moderator])];

    it("combined editor+moderator sees articles", () => {
      expect(canSeeMenuLink(combined, "/admin/artykuly")).toBe(true);
    });

    it("combined editor+moderator sees community", () => {
      expect(canSeeMenuLink(combined, "/admin/spolecznosc")).toBe(true);
    });

    it("combined editor+moderator sees reports", () => {
      expect(canSeeMenuLink(combined, "/admin/zgloszenia-glos")).toBe(true);
    });

    it("combined editor+moderator still cannot see payments", () => {
      expect(canSeeMenuLink(combined, "/admin/platnosci")).toBe(false);
    });
  });
});
