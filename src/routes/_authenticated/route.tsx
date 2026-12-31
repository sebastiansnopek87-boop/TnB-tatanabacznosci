import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { returnSearch } from "@/lib/access";
import { get2faSettings } from "@/lib/api/two-factor";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Fail closed: without a confirmed account or a completed 2FA session,
  // nothing below this route renders. The asked-for page travels to /auth
  // so sign-in can return to it. This prevents a pending 2FA session from
  // exposing protected routes in a second tab.
  beforeLoad: async ({ location }) => {
    let user;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user?.email_confirmed_at) throw error ?? new Error("Unauthenticated");
      user = data.user;
    } catch {
      throw redirect({ to: "/auth", search: returnSearch(location.pathname), replace: true });
    }
    // 2FA readiness check: a session that hasn't completed its required
    // second factor must not see protected data. Network/RPC errors also
    // fail closed — redirect to /auth rather than expose data unverified.
    try {
      const settings = await get2faSettings();
      if (settings.state !== "ready") {
        throw redirect({ to: "/auth", search: returnSearch(location.pathname), replace: true });
      }
    } catch {
      throw redirect({ to: "/auth", search: returnSearch(location.pathname), replace: true });
    }
    return { user };
  },
  component: () => <Outlet />,
});
