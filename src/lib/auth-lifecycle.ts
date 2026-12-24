import type { AuthChangeEvent } from "@supabase/supabase-js";

type Actions = {
  clear: () => void;
  refresh: () => void;
  recover: () => void;
};

// Supabase can emit SIGNED_IN again when a tab regains focus. Only a change
// of account or profile requires invalidation. Do not start async Supabase
// operations inside its event callback (the session lock may still be held).
export function createAuthLifecycle(actions: Actions) {
  let principal: string | null | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let recovery = false;

  function handle(event: AuthChangeEvent, userId: string | null) {
    const changed = principal !== undefined && principal !== userId;
    const firstTransition = principal === undefined && event !== "INITIAL_SESSION";
    principal = userId;
    if (changed || firstTransition) actions.clear();
    if (!userId) recovery = false;
    if (event === "PASSWORD_RECOVERY") recovery = true;
    if (!changed && !firstTransition && event !== "USER_UPDATED" && !recovery) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      if (recovery) {
        recovery = false;
        actions.recover();
      } else {
        actions.refresh();
      }
    }, 0);
  }

  return {
    handle,
    dispose: () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      recovery = false;
    },
  };
}
