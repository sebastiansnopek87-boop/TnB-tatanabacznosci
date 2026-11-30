import { assertLegalPublication } from "./legal-pages.ts";

export type PageFormRow = { slug: string; sections: unknown; [key: string]: unknown };
export type ExistingPage = { system_key: string | null; slug: string; status: string };

export function preparePageFormUpdate<T extends PageFormRow>(current: ExistingPage, row: T): T {
  if (current.status === "published") assertLegalPublication(current.system_key, row.sections);
  return current.system_key ? { ...row, slug: current.slug } : row;
}

export function buildPageFormInsert<T extends PageFormRow>(
  row: T,
  systemKey: string | null | undefined,
  actorId: string,
): T & { created_by: string; system_key?: string; slug: string } {
  return {
    ...row,
    ...(systemKey ? { system_key: systemKey, slug: systemKey } : {}),
    created_by: actorId,
  };
}

export function assertPageStatusTransition(
  current: { system_key: string | null; sections: unknown },
  status: "draft" | "published" | "archived",
): void {
  if (status === "published") assertLegalPublication(current.system_key, current.sections);
}
