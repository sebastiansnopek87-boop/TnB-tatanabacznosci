import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../supabase/functions/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

describe("Cyber_Folks SMTP provider contract", () => {
  it("keeps SMTP credentials server-side and rejects ports blocked by Supabase Edge", () => {
    const smtp = read("_shared/smtp.ts");
    expect(smtp).toContain('env("SMTP_HOST")');
    expect(smtp).toContain('env("SMTP_PORT")');
    expect(smtp).toContain('env("SMTP_USERNAME")');
    expect(smtp).toContain('Deno.env.get("SMTP_PASSWORD")');
    expect(smtp).toContain('env("SMTP_FROM")');
    expect(smtp).toContain("port === 25 || port === 587");
    expect(smtp).toContain('import nodemailer from "npm:nodemailer@^9"');
    expect(smtp).toContain("await transport(config).verify()");
    expect(smtp).toContain("await transport(config).sendMail");
  });

  it("verifies new SMTP credentials before writing to Vault and leaves the live configuration untouched on failure", () => {
    const edge = read("tnb-notifications/index.ts");
    const configure = edge.split('case "configureSmtp": {')[1]?.split('case "getTemplate": {')[0] ?? "";
    expect(configure).toContain("await verifySmtpCandidate(config)");
    expect(configure).toContain('db.rpc("tnb_smtp_set_config"');
    expect(configure.indexOf("await verifySmtpCandidate(config)")).toBeLessThan(configure.indexOf('db.rpc("tnb_smtp_set_config"'));
    expect(configure).toContain("Zachowano poprzednią konfigurację");
    expect(configure).not.toContain("setSmtpRuntimeConfig(");
    const candidate = read("_shared/smtp.ts").split("export async function verifySmtpCandidate")[1]?.split("function transport")[0] ?? "";
    expect(candidate).toContain("createTransport(config)");
    expect(candidate).toContain("await candidate.verify()");
    expect(candidate).toContain("candidate.close()");
    expect(candidate).not.toContain("setSmtpRuntimeConfig(");
  });

  it("uses the shared SMTP transport in every transactional mail Edge Function", () => {
    const functions = [
      "tnb-notifications/index.ts",
      "tnb-newsletter/index.ts",
      "tnb-article-newsletter/index.ts",
      "tnb-orders/index.ts",
      "tnb-consult/index.ts",
      "tnb-library-delivery/index.ts",
      "tnb-contact/index.ts",
    ];
    for (const path of functions) {
      expect(read(path)).toContain('from "../_shared/smtp.ts"');
    }
  });

  it("keeps live sending gated by the database setting and a complete SMTP secret set", () => {
    const functions = [
      "tnb-notifications/index.ts",
      "tnb-newsletter/index.ts",
      "tnb-article-newsletter/index.ts",
      "tnb-orders/index.ts",
      "tnb-consult/index.ts",
      "tnb-library-delivery/index.ts",
      "tnb-contact/index.ts",
    ];
    for (const path of functions) {
      const source = read(path);
      expect(source).toContain("smtpConfig()");
      expect(source).toMatch(/(?:settings|mailSettings)\?\.delivery_mode === "live"/);
    }
  });

  it("does not leave double-opt-in newsletter subscribers pending without a confirmation flow", () => {
    const edge = read("tnb-newsletter/index.ts");
    const api = readFileSync(new URL("./api/newsletter.ts", import.meta.url), "utf8");
    const route = readFileSync(new URL("../routes/newsletter.potwierdz.tsx", import.meta.url), "utf8");
    expect(edge).toContain('action: z.literal("confirm")');
    expect(edge).toContain('confirm_token", token');
    expect(edge).toContain('status: "active", confirmed_at: now');
    expect(edge).toContain("sendSmtpMail");
    expect(api).toContain('invokeNewsletter<unknown>("confirm", data).then(confirmed)');
    expect(route).toContain('createFileRoute("/newsletter/potwierdz")');
  });

  it("requires verified SMTP before enabling double opt-in in admin settings", () => {
    const admin = read("tnb-admin/index.ts");
    expect(admin).toContain("if (input.newsletter_double_opt_in && !current?.newsletter_double_opt_in)");
    expect(admin).toContain("await verifySmtp()");
    expect(admin).toContain("Najpierw skonfiguruj SMTP i włącz rzeczywistą wysyłkę.");
  });

  it("does not commit SMTP credential values in the shared transport or setup guide", () => {
    const smtp = read("_shared/smtp.ts");
    const guide = readFileSync(new URL("../../docs/operations/smtp-cyberfolks.md", import.meta.url), "utf8");
    expect(smtp).not.toMatch(/(?:SMTP_PASSWORD|SMTP_PASS)\s*[:=]\s*["'][^"']{4,}["']/);
    expect(guide).toContain("Nie wpisuj hasła do plików");
    expect(guide).toContain("Authentication → SMTP Settings");
  });
});
