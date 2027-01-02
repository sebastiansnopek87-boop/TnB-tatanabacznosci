// Katalog uprawnień zespołowych — współdzielony między UI a opisami ról.
// Funkcja Edge tnb-team przechowuje definicje uprawnień per rola; ten plik
// opisuje tylko strukturę uprawnień do filtrowania menu i etykiety.

export type PermissionDef = { key: string; label: string };
export type PermissionGroup = { key: string; label: string; permissions: PermissionDef[] };

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    key: "dashboard",
    label: "Pulpit",
    permissions: [{ key: "dashboard.view", label: "Podgląd pulpitu i statystyk" }],
  },
  {
    key: "content",
    label: "Treści",
    permissions: [
      { key: "content.articles.manage", label: "Artykuły" },
      { key: "content.podcast.manage", label: "Głos TnB (podcast)" },
      { key: "content.multimedia.manage", label: "Multimedia" },
      { key: "content.ai.use", label: "Asystent redakcyjny AI" },
      { key: "content.standards.manage", label: "Standardy redakcyjne" },
    ],
  },
  {
    key: "community",
    label: "Społeczność",
    permissions: [
      { key: "community.moderate", label: "Moderacja wpisów i komentarzy" },
      { key: "community.reports.handle", label: "Obsługa zgłoszeń" },
    ],
  },
  {
    key: "communication",
    label: "Komunikacja",
    permissions: [
      { key: "communication.messages.read", label: "Wiadomości kontaktowe" },
      { key: "communication.newsletter.manage", label: "Newsletter" },
      { key: "communication.templates.manage", label: "Szablony wiadomości" },
      { key: "communication.events.manage", label: "Zdarzenia i reguły" },
      { key: "communication.notifications.view", label: "Historia wysyłek" },
      { key: "communication.smtp.configure", label: "Konfiguracja poczty SMTP (superadmin)" },
    ],
  },
  {
    key: "sales",
    label: "Produkty i sprzedaż",
    permissions: [
      { key: "sales.orders.view", label: "Zamówienia i archiwum" },
      { key: "sales.products.manage", label: "Produkty i magazyn" },
      { key: "sales.payments.manage", label: "Sprzedaż i rozliczenia" },
      { key: "sales.delivery.manage", label: "Dostawy" },
    ],
  },
  {
    key: "finance",
    label: "Finanse",
    permissions: [
      { key: "finance.invoices.view", label: "Faktury i dane sprzedawcy" },
      { key: "finance.payouts.view", label: "Rachunki do wypłat" },
    ],
  },
  {
    key: "users",
    label: "Użytkownicy",
    permissions: [
      { key: "users.list", label: "Lista użytkowników" },
      { key: "users.roles.manage", label: "Zarządzanie rolami" },
      { key: "users.accounts.manage", label: "Blokada, zawieszenie, reset" },
    ],
  },
  {
    key: "meetings",
    label: "Spotkania",
    permissions: [
      { key: "meetings.manage", label: "Webinary i spotkania" },
      { key: "meetings.consultations.manage", label: "Rozmowy 1:1 i Zoom" },
    ],
  },
  {
    key: "team",
    label: "Zespół",
    permissions: [
      { key: "team.roles.manage", label: "Zarządzanie rolami zespołowymi (superadmin)" },
      { key: "team.tasks.manage", label: "Zarządzanie zadaniami" },
      { key: "team.approvals.handle", label: "Obsługa wniosków o zatwierdzenie" },
      { key: "team.activity.view", label: "Historia działań zespołu" },
    ],
  },
  {
    key: "system",
    label: "System",
    permissions: [
      { key: "system.security.manage", label: "Centrum Bezpieczeństwa (superadmin)" },
      { key: "system.settings.manage", label: "Ustawienia platformy i dane firmy (superadmin)" },
      { key: "system.brand.manage", label: "Wygląd i marka" },
      { key: "system.modules.manage", label: "Widoczność modułów" },
      { key: "system.pages.manage", label: "Kreator stron" },
    ],
  },
];

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));

export const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => [p.key, p.label])),
);

// Uprawnienia zarezerwowane wyłącznie dla superadministratora.
// Administrator widzi te narzędzia w UI, ale wykonanie operacji wymaga
// utworzenia wniosku w systemie zatwierdzeń (team_approvals).
export const SUPERADMIN_ONLY = new Set([
  "system.security.manage",
  "system.settings.manage",
  "team.roles.manage",
  "communication.smtp.configure",
]);

// Mapowanie pozycji menu panelu → wymagane uprawnienie zespołowe.
// Klucz to ścieżka + opcjonalny hash (np. "/admin/ustawienia#moduly").
// Jeśli link nie jest w mapie, jest widoczny dla każdego z dostępem do panelu.
const MENU_PERMISSION_MAP: Record<string, string> = {
  "/admin": "dashboard.view",
  "/admin#pulpit": "dashboard.view",
  "/admin/centrum-kontroli": "dashboard.view",
  // Wygląd i marka
  "/admin/strony": "system.pages.manage",
  "/admin/ustawienia": "system.brand.manage",
  "/admin/ustawienia#marka": "system.brand.manage",
  "/admin/ustawienia#efekty": "system.brand.manage",
  "/admin/ustawienia#animacja": "system.brand.manage",
  "/admin/ustawienia#moduly": "system.modules.manage",
  "/admin/ustawienia#premiera": "system.brand.manage",
  "/admin/ustawienia#dane": "system.settings.manage",
  // Treści
  "/admin/artykuly": "content.articles.manage",
  "/admin/podcast": "content.podcast.manage",
  "/admin/multimedia": "content.multimedia.manage",
  "/admin/asystent-ai": "content.ai.use",
  "/admin/standardy": "content.standards.manage",
  // Produkty i sprzedaż
  "/admin/platnosci": "sales.payments.manage",
  "/admin/platnosci#ostatnie-zamowienia": "sales.orders.view",
  "/admin/platnosci#magazyn": "sales.products.manage",
  "/admin/platnosci#operatorzy": "sales.payments.manage",
  "/admin/platnosci#dostawy": "sales.delivery.manage",
  "/admin/platnosci#sprzedawca": "finance.invoices.view",
  "/admin/zamowienia": "sales.orders.view",
  // Społeczność
  "/admin/spolecznosc": "community.moderate",
  "/admin/zgloszenia-glos": "community.reports.handle",
  // Spotkania
  "/admin/spotkania": "meetings.manage",
  "/admin/rozmowy": "meetings.consultations.manage",
  // Komunikacja
  "/admin/wiadomosci": "communication.messages.read",
  "/admin/subskrybenci": "communication.newsletter.manage",
  "/admin/szablony": "communication.templates.manage",
  "/admin/zdarzenia": "communication.events.manage",
  "/admin/powiadomienia": "communication.notifications.view",
  "/admin/ustawienia-email": "communication.smtp.configure",
  // System
  "/admin/uzytkownicy": "users.list",
  "/admin/bezpieczenstwo": "system.security.manage",
  "/admin/dziennik": "system.security.manage",
  // Zespół
  "/admin/zespol": "team.roles.manage",
};

export function menuPermission(to: string, hash?: string): string | undefined {
  const key = to + (hash ? "#" + hash : "");
  return MENU_PERMISSION_MAP[key] ?? MENU_PERMISSION_MAP[to];
}

export function hasPermission(permissions: readonly string[], key: string): boolean {
  return permissions.includes(key);
}

// Role administracyjne zachowują pełną nawigację; widoczność linku nie przyznaje dostępu do operacji.
export function canSeeMenuLink(
  permissions: readonly string[],
  to: string,
  hash?: string,
  opts?: { isSuperadmin?: boolean; isAdmin?: boolean },
): boolean {
  if (opts?.isSuperadmin || opts?.isAdmin) return true;
  const perm = menuPermission(to, hash);
  if (!perm) return true;
  return hasPermission(permissions, perm);
}

// Czy dana pozycja menu wymaga zatwierdzenia superadmina dla administratora?
export function requiresApproval(to: string, hash?: string): boolean {
  const perm = menuPermission(to, hash);
  return perm ? SUPERADMIN_ONLY.has(perm) : false;
}
