import { invokeUsers } from "@/lib/api/users";

export type TwoFactorMethod = "none" | "email" | "totp";
export type TwoFactorState = "ready" | "email_required" | "totp_required";

type SettingsResult = {
  method: TwoFactorMethod;
  state: TwoFactorState;
  responsibility_acknowledged_at: string | null;
  responsibility_notice_version: string | null;
};

type IssueResult = { ok: boolean; challenge_id?: string; error?: string; retry_after?: number };
type VerifyResult = { ok: boolean; error?: string; attempts_remaining?: number };
type SetMethodResult = { ok: boolean; method?: TwoFactorMethod; error?: string };

export const RESPONSIBILITY_NOTICE_VERSION = "2026-12-31-v1";

export async function get2faSettings(): Promise<SettingsResult> {
  return invokeUsers<SettingsResult>({ action: "get2faSettings" });
}

export async function set2faMethod(
  method: "none" | "totp",
  noticeVersion?: string,
): Promise<SetMethodResult> {
 return invokeUsers<SetMethodResult>({ action: "set2faMethod", method, noticeVersion });
}

export async function send2faEmailCode(purpose: "login" | "enroll"): Promise<IssueResult> {
  return invokeUsers<IssueResult>({ action: "send2faEmailCode", purpose });
}

export async function verify2faEmailCode(
  purpose: "login" | "enroll",
  challengeId: string,
  code: string,
): Promise<VerifyResult> {
  return invokeUsers<VerifyResult>({ action: "verify2faEmailCode", purpose, challengeId, code });
}
