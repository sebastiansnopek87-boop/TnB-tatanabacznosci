const ACCESS_STATUSES = ["paid", "refund_pending", "refunded"] as const;

export type LibraryOrderAccessState = {
  status: string;
  paid_at: string | null;
  access_revoked_at: string | null;
};

export function hasLibraryOrderAccess(order: LibraryOrderAccessState): boolean {
  return !!order.paid_at &&
    !order.access_revoked_at &&
    ACCESS_STATUSES.includes(order.status as typeof ACCESS_STATUSES[number]);
}
