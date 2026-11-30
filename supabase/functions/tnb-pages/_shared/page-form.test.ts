import {
  assertPageStatusTransition,
  buildPageFormInsert,
  preparePageFormUpdate,
} from "./page-form.ts";
import type { PageFormRow } from "./page-form.ts";

const sections = [{
  id: "section1", kind: "text", eyebrow: "", layout: "right", display: "full",
  decorative: false, heading: "Warunki", body: "Treść dokumentu.", image: null,
  imageAlt: "", caption: "", quoteAuthor: "", buttons: [], items: [],
}];
const row: PageFormRow = {
  slug: "nowy-adres", title: "Regulamin", intro: "Wprowadzenie",
  sections, seo_title: "", seo_description: "",
};

Deno.test("creating a legal page fixes its system key and route and records the actor", () => {
  const result = buildPageFormInsert(row, "regulamin", "admin-1");
  if (result.system_key !== "regulamin" || result.slug !== "regulamin" || result.created_by !== "admin-1") {
    throw new Error("A legal system page must keep its fixed route and creator.");
  }
  if (result.title !== row.title || result.sections !== row.sections) {
    throw new Error("Creating a legal page must preserve the submitted content.");
  }
});

Deno.test("ordinary page creation does not acquire a system key", () => {
  const result = buildPageFormInsert(row, null, "admin-1");
  if (result.system_key !== undefined || result.slug !== row.slug || result.created_by !== "admin-1") {
    throw new Error("Ordinary pages must keep their own slug and no system key.");
  }
});

Deno.test("published legal page form edits cannot bypass explicit version approval", () => {
  let rejected = false;
  try {
    preparePageFormUpdate({ system_key: "regulamin", slug: "regulamin", status: "published" }, row);
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("zatwierdzenia");
  }
  if (!rejected) throw new Error("Published legal page edits must use the exact-version approval flow.");
});

Deno.test("draft legal page form edits remain available and keep the fixed route", () => {
  const result = preparePageFormUpdate(
    { system_key: "regulamin", slug: "regulamin", status: "draft" },
    row,
  );
  if (result.slug !== "regulamin" || result.title !== row.title) {
    throw new Error("Legal draft edits must preserve the fixed route and submitted content.");
  }
});

Deno.test("published ordinary page form edits remain available", () => {
  const result = preparePageFormUpdate(
    { system_key: null, slug: "stary-adres", status: "published" },
    row,
  );
  if (result.slug !== row.slug || result.title !== row.title) {
    throw new Error("Ordinary published pages must retain the existing form-save behavior.");
  }
});

Deno.test("status changes cannot publish legal pages outside the visual approval flow", () => {
  let rejected = false;
  try {
    assertPageStatusTransition({ system_key: "regulamin", sections }, "published");
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("zatwierdzenia");
  }
  if (!rejected) throw new Error("Legal status publication must require explicit builder approval.");
  assertPageStatusTransition({ system_key: "regulamin", sections }, "draft");
  assertPageStatusTransition({ system_key: "regulamin", sections }, "archived");
});

Deno.test("ordinary pages can still be published through the status control", () => {
  assertPageStatusTransition({ system_key: "o-tnb", sections: [] }, "published");
  assertPageStatusTransition({ system_key: null, sections: [] }, "published");
});
