export type RefundAccessDecision = {
  refunded_at: string;
  access_revoked_at: string | null;
};

/** Preserve the administrator's explicit access-revocation choice at refund completion. */
export function createRefundAccessDecision(now: string, revokeAccess: boolean): RefundAccessDecision {
  return {
    refunded_at: now,
    access_revoked_at: revokeAccess ? now : null,
  };
}
