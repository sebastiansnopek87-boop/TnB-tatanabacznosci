import nodemailer from "npm:nodemailer@^9";

export type SmtpMessage = {
  to: string;
  from: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl?: string;
};

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
};

let runtimeConfig: SmtpConfig | null = null;
let runtimeSender = "";
export function setSmtpRuntimeConfig(config: SmtpConfig | null, sender = "") { runtimeConfig = config; runtimeSender = sender.toLowerCase(); }
export async function readSmtpFromVault(fetchConfig: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ config: SmtpConfig; sender: string } | null> {
  const { data, error } = await fetchConfig();
  if (error || !data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>, port = Number(row.port);
  if (typeof row.host !== "string" || !row.host || typeof row.username !== "string" || !row.username ||
      typeof row.password !== "string" || !row.password || typeof row.from !== "string" ||
      !Number.isInteger(port) || port < 1 || port > 65535 || port === 25 || port === 587) {
    return null;
  }
  const senderRaw = (row.from as string).trim().toLowerCase();
  if (!/^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i.test(senderRaw)) return null;
  return {
    config: { host: row.host, port, secure: row.secure === true || row.secure === "true", user: row.username, password: row.password },
    sender: senderRaw,
  };
}

export async function loadSmtpFromVault(fetchConfig: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<void> {
  const result = await readSmtpFromVault(fetchConfig);
  if (result) {
    setSmtpRuntimeConfig(result.config, result.sender);
  } else {
    setSmtpRuntimeConfig(null);
  }
}
export function smtpSender(): string { return (runtimeConfig ? runtimeSender : env("SMTP_FROM")).toLowerCase(); }

function env(name: string): string {
  return (Deno.env.get(name) ?? "").trim();
}

export function smtpConfig(): { configured: boolean; host: string | null; port: number | null; secure: boolean; reason: string | null } {
  if (runtimeConfig) return { configured: true, host: runtimeConfig.host, port: runtimeConfig.port, secure: runtimeConfig.secure, reason: null };
  const host = env("SMTP_HOST") || env("SMTP_HOSTNAME");
  const portRaw = env("SMTP_PORT");
  const port = portRaw ? Number(portRaw) : 0;
  const user = env("SMTP_USERNAME") || env("SMTP_USER");
  const password = Deno.env.get("SMTP_PASSWORD") ?? Deno.env.get("SMTP_PASS") ?? "";
  const sender = env("SMTP_FROM");
  const secureRaw = env("SMTP_SECURE").toLowerCase();
  const secure = secureRaw ? secureRaw === "true" || secureRaw === "1" : port === 465;

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !/^[^\s@<>"]+@[^\s@<>]+\.[a-z]{2,}$/i.test(sender)) {
    return { configured: false, host: host || null, port: port || null, secure, reason: !sender ? "smtp_sender_missing" : "smtp_credentials_missing" };
  }
  // Supabase Edge Functions block outbound SMTP ports 25 and 587.
  if (port === 25 || port === 587) {
    return { configured: false, host, port, secure, reason: "smtp_port_blocked_on_supabase_edge" };
  }
  return { configured: true, host, port, secure, reason: null };
}

let cachedTransport: ReturnType<typeof nodemailer.createTransport> | null = null;
let cachedFingerprint = "";

function createTransport(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 25_000,
    tls: { minVersion: "TLSv1.2" },
  });
}

// Verify an unsaved candidate independently of the live configuration/cache.
export async function verifySmtpCandidate(config: SmtpConfig): Promise<void> {
  const candidate = createTransport(config);
  try {
    await candidate.verify();
  } finally {
    candidate.close();
  }
}

function transport(config: SmtpConfig) {
  const fingerprint = [config.host, config.port, config.secure, config.user, config.password].join("|");
  if (!cachedTransport || cachedFingerprint !== fingerprint) {
    cachedTransport = createTransport(config);
    cachedFingerprint = fingerprint;
  }
  return cachedTransport;
}

export async function verifySmtp(): Promise<void> {
  const state = smtpConfig();
  if (!state.configured) throw new Error(state.reason ?? "smtp_not_configured");
  const config: SmtpConfig = runtimeConfig ?? {
    host: state.host!, port: state.port!, secure: state.secure,
    user: env("SMTP_USERNAME") || env("SMTP_USER"),
    password: Deno.env.get("SMTP_PASSWORD") ?? Deno.env.get("SMTP_PASS") ?? "",
  };
  await transport(config).verify();
}

export async function sendSmtpMail(message: SmtpMessage, override?: { config: SmtpConfig; sender: string }): Promise<{ messageId: string | null }> {
  let config: SmtpConfig;
  let configuredSender: string;
  if (override) {
    config = override.config;
    configuredSender = override.sender;
  } else {
    const state = smtpConfig();
    if (!state.configured) throw new Error(state.reason ?? "smtp_not_configured");
    config = runtimeConfig ?? {
      host: state.host!,
      port: state.port!,
      secure: state.secure,
      user: env("SMTP_USERNAME") || env("SMTP_USER"),
      password: Deno.env.get("SMTP_PASSWORD") ?? Deno.env.get("SMTP_PASS") ?? "",
    };
    configuredSender = (runtimeConfig ? runtimeSender : env("SMTP_FROM")).toLowerCase();
  }
  const messageSender = (message.from.match(/<([^>]+)>/)?.[1] ?? message.from).trim().toLowerCase();
  if (messageSender !== configuredSender) throw new Error("smtp_sender_mismatch");
  if (message.unsubscribeUrl && !/^https:\/\/pmdfiipontreuclfumdh\.supabase\.co\/functions\/v1\/tnb-newsletter\?one_click=[0-9a-f-]{36}$/i.test(message.unsubscribeUrl)) throw new Error("invalid_unsubscribe_url");
  const result = await transport(config).sendMail({
    from: message.from,
    to: message.to,
    ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    subject: message.subject,
    html: message.html,
    text: message.text,
    ...(message.unsubscribeUrl ? { headers: { "List-Unsubscribe": "<" + message.unsubscribeUrl + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  });
  return { messageId: typeof result.messageId === "string" ? result.messageId : null };
}
