import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { returnSearch } from "@/lib/access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Fail closed: without a confirmed account nothing below this route renders.
  // The asked-for page travels to /auth so sign-in can return to it.
  beforeLoad: async ({ location }) => {
    let user;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user?.email_confirmed_at) throw error ?? new Error("Unauthenticated");
      user = data.user;
    } catch {
      throw redirect({ to: "/auth", search: returnSearch(location.pathname), replace: true });
    }
    return { user };
  },
  component: () => <Outlet />,
});
