import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { getAdminStatus } from "@/lib/api/admin";

const Trials = lazy(() => import("@/components/admin/ShopTrials").then(m => ({ default: m.ShopTrials })));

export function LibraryTrials({ itemId }: { itemId?: string }) {
  const { user, status } = useAuth();
  const { data } = useQuery({
    queryKey: ["admin-status", user?.id ?? null],
    queryFn: getAdminStatus,
    enabled: status === "signed-in" && !!user?.id,
    retry: false,
  });
  if (status !== "signed-in" || !user || !data?.isAdmin || data.userId !== user.id) return null;
  return <Suspense fallback={<p role="status">Wczytuję produkty…</p>}>
    <Trials key={user.id} library {...(itemId ? { itemId } : {})} />
  </Suspense>;
}
