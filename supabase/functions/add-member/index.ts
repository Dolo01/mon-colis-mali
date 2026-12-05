// Gérant (ou super admin) : ajoute un agent à l'équipe d'un transitaire.
import { adminClient, callerClient, cors, findOrCreateUser, json, normPhone } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const tenantId = String(b?.tenant_id ?? "");
  const fullName = String(b?.full_name ?? "").trim().slice(0, 80);
  const label = String(b?.label ?? "Agent").trim().slice(0, 60) || "Agent";
  const phone = normPhone(b?.phone);

  const caller = callerClient(req);
  const [{ data: isManager }, { data: isSa }] = await Promise.all([
    caller.rpc("is_tenant_manager", { t: tenantId }), caller.rpc("is_superadmin"),
  ]);
  if (isManager !== true && isSa !== true) return json({ error: "Seul le gérant peut ajouter un agent." }, 403);
  if (fullName.length < 2) return json({ error: "Indiquez le nom de l'agent." }, 400);
  if (!/^\d{11,15}$/.test(phone)) return json({ error: "Numéro de l'agent invalide." }, 400);

  const admin = adminClient();
  let user;
  try { user = await findOrCreateUser(admin, phone, fullName); }
  catch (e) { return json({ error: (e as Error).message }, 500); }

  const { error } = await admin.from("tenant_members").insert({
    tenant_id: tenantId, user_id: user.userId, role: "agent", label, must_change_password: user.tempPassword !== null,
  });
  if (error) return json({ error: /duplicate/i.test(error.message) ? "Cette personne fait déjà partie de l'équipe." : "Ajout impossible." }, 400);
  return json({ ok: true, phone, temp_password: user.tempPassword });
});
