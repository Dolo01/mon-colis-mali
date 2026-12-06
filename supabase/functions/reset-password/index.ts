// Mot de passe oublié : le gérant réinitialise celui d'un de ses agents ou clients,
// le super admin celui de n'importe quel compte (sauf un autre super admin).
// Renvoie un mot de passe provisoire à transmettre par WhatsApp ; il devra être changé à la connexion.
import { adminClient, callerClient, cors, json, normPhone, tempPassword } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const phone = normPhone(b?.phone);
  const tenantId = b?.tenant_id ? String(b.tenant_id) : null;
  if (!/^\d{11,15}$/.test(phone)) return json({ error: "Numéro invalide." }, 400);

  const caller = callerClient(req);
  const { data: who } = await caller.auth.getUser();
  if (!who?.user) return json({ error: "Connexion requise." }, 401);
  const { data: isSa } = await caller.rpc("is_superadmin");

  const admin = adminClient();
  const { data: target } = await admin.from("profiles").select("id, full_name, platform_role").eq("phone", phone).maybeSingle();
  if (!target) return json({ error: "Aucun compte avec ce numéro." }, 404);
  if (target.id === who.user.id) return json({ error: "Pour votre propre mot de passe, utilisez « Changer mon mot de passe »." }, 400);
  if (target.platform_role === "superadmin") return json({ error: "Ce compte ne peut pas être réinitialisé ici." }, 403);

  if (isSa !== true) {
    if (!tenantId) return json({ error: "Transitaire manquant." }, 400);
    const { data: isManager } = await caller.rpc("is_tenant_manager", { t: tenantId });
    if (isManager !== true) return json({ error: "Seul le gérant peut réinitialiser un mot de passe." }, 403);
    // Pas un gérant (d'aucun transitaire) ; et bien un agent ou un client de CE transitaire.
    const [{ data: managerSomewhere }, { data: agentHere }, { data: clientHere }] = await Promise.all([
      admin.from("tenant_members").select("user_id").eq("user_id", target.id).eq("role", "gerant").limit(1),
      admin.from("tenant_members").select("user_id").eq("user_id", target.id).eq("tenant_id", tenantId).limit(1),
      admin.from("client_tenants").select("client_id").eq("client_id", target.id).eq("tenant_id", tenantId).limit(1),
    ]);
    if (managerSomewhere?.length) return json({ error: "Le mot de passe d'un gérant est réinitialisé par Mon Colis Mali." }, 403);
    if (!agentHere?.length && !clientHere?.length) return json({ error: "Ce numéro n'est ni votre agent ni votre client." }, 403);
  }

  const password = tempPassword();
  const { error } = await admin.auth.admin.updateUserById(target.id, { password });
  if (error) return json({ error: "Réinitialisation impossible pour le moment." }, 500);
  await admin.from("profiles").update({ must_change_password: true }).eq("id", target.id);
  await admin.from("tenant_members").update({ must_change_password: true }).eq("user_id", target.id);
  return json({ ok: true, phone, full_name: target.full_name, temp_password: password });
});
