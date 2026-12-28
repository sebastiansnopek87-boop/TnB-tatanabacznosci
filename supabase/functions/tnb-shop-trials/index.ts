import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { roleCheck } from "../_shared/role-check.ts";
import { change, command, initial, Invalid, type State } from "./model.ts";
import { gateway, ready } from "./gateway.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) => Response.json(body, { headers, status });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({}, 405);
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply({}, 401);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const user = (await db.auth.getUser(token)).data.user;
    if (
      !user || !(await roleCheck(db, user.id, "admin")).data || !(await roleCheck(db, user.id, "superadmin")).data
    ) return reply({ message: "Wymagane konto superadministratora." }, 403);
    const input = await req.json();
    const { data: row, error } = await db.from("tnb_shop_trials").select("revision,state").eq("id", true).single();
    if (!row || error) throw new Error();
    const state: State = row.revision === 0 ? initial() : row.state;
    if (input?.op === "read") return reply({ state, revision: row.revision, ready });
    const parsed = command.safeParse(input);
    if (!parsed.success) throw new Invalid("Sprawdź formularz, kwoty i format danych.");
    const { action, revision } = parsed.data;
    if (row.revision !== revision) {
      return reply({ message: "Dane zmieniły się w innym oknie. Odśwież panel." }, 409);
    }
    const order = change(state, action, ready);
    if (order?.sandbox) {
      try {
        const r = await gateway(order);
        if (!order.ref) {
          const u = new URL(String(r.url));
          if (
            !r.ref || u.protocol !== "https:" ||
            !["checkout.stripe.com", "www.sandbox.paypal.com", "sandbox.paypal.com", "secure.snd.payu.com"]
              .includes(u.hostname)
          ) throw new Error();
          order.ref = r.ref;
          order.url = u.href;
        } else if (r.paid === true) {
          order.paid = true;
          order.status = "Przyjęte";
          order.url = "";
          order.history.unshift(new Date().toISOString() + " · Potwierdzenie sandbox");
        } else throw new Invalid("Operator nie potwierdził jeszcze płatności testowej.");
      } catch (e) {
        if (e instanceof Invalid) throw e;
        throw new Invalid(
          "Nie udało się potwierdzić operacji u operatora testowego. Sprawdź konfigurację sandbox.",
        );
      }
    }
    const { data: v, error: save } = await db.rpc("save_tnb_shop_trial", {
      expected: revision,
      next_state: state,
      operator_id: user.id,
      operation_name: action.op === "action" ? action.event : action.op,
    });
    if (save) throw new Error();
    if (!v) return reply({ message: "Konflikt zapisu. Odśwież panel." }, 409);
    return reply({ state, revision: v, ready });
  } catch (e) {
    return e instanceof Invalid
      ? reply({ message: e.message }, 400)
      : reply({ message: "Nie udało się odczytać lub zapisać próby." }, 500);
  }
});
