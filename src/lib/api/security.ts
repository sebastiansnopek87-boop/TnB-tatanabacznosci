import { supabase } from "@/integrations/supabase/client";

export type AdminMfaState = "off" | "verified" | "required" | "unavailable";

const VALID_STATES = new Set<AdminMfaState>(["off", "verified", "required", "unavailable"]);

/** Reads MFA enforcement state via RPC (admin_mfa_state SECURITY DEFINER). */
export async function readAdminMfaState(): Promise<AdminMfaState> {
  try {
    const { data, error } = await supabase.rpc("admin_mfa_state");
    if (error || typeof data !== "string" || !VALID_STATES.has(data as AdminMfaState)) {
      return "unavailable";
    }
    return data as AdminMfaState;
  } catch {
    return "unavailable";
  }
}

export type MfaFactor = {
  id: string;
  factorType: string;
  status: string;
  friendlyName: string | undefined;
};

/** Lists TOTP factors for the current session. */
export async function listMfaFactors(): Promise<{ factors: MfaFactor[]; error: string | null }> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return { factors: [], error: error.message };
  const factors = (data?.totp ?? []).map((f) => ({
    id: f.id,
    factorType: f.factor_type,
    status: f.status,
    friendlyName: f.friendly_name,
  }));
  return { factors, error: null };
}

export type EnrollResult = {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
};

/** Enrolls a new TOTP factor, returning QR code and secret for the authenticator app. */
export async function enrollTotp(): Promise<{ data: EnrollResult | null; error: string | null }> {
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
  if (error) return { data: null, error: error.message };
  return {
    data: {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    },
    error: null,
  };
}

/** Challenges and verifies a TOTP code against the given factor. */
export async function verifyTotp(factorId: string, code: string): Promise<{ verified: boolean; error: string | null }> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { verified: false, error: error.message };
  return { verified: true, error: null };
}
