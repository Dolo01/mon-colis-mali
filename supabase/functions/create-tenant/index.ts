// Super admin : crée un transitaire, son abonnement, son gérant et ses lignes.
import { adminClient, callerClient, cors, findOrCreateUser, json, normPhone, PLAN_LIMITS, slugify } from "../_shared/util.ts";

const MODES = ["express", "fret", "bateau"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const caller = callerClient(req);
  const { data: isSa } = await caller.rpc("is_superadmin");
  if (isSa !== true) return json({ error: "Réservé au super administrateur" }, 403);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }

  const name = String(b?.tenant?.name ?? "").trim().slice(0, 80);
  const managerName = String(b?.manager?.full_name ?? "").trim().slice(0, 80);
  const managerPhone = normPhone(b?.manager?.phone);
  const plan = String(b?.subscription?.plan ?? "essentiel");
  const period = String(b?.subscription?.period ?? "mois");
  const lines = Array.isArray(b?.lines) ? b.lines : [];

  if (name.length < 2) return json({ error: "Indiquez le nom du transitaire." }, 400);
  if (managerName.length < 2) return json({ error: "Indiquez le nom du gérant." }, 400);
  if (!/^\d{11,15}$/.test(managerPhone)) return json({ error: "Numéro du gérant invalide." }, 400);
  if (!(plan in PLAN_LIMITS) || !["mois", "an"].includes(period)) return json({ error: "Formule invalide." }, 400);
  if (lines.length === 0) return json({ error: "Ajoutez au moins une ligne." }, 400);
  for (const l of lines) {
    if (!String(l?.origin_country ?? "").trim() || !String(l?.origin_city ?? "").trim())
      return json({ error: "Chaque ligne doit avoir un pays et une ville de départ." }, 400);
    if (!Array.isArray(l.modes) || !l.modes.some((m: any) => m?.active !== false && MODES.includes(m?.mode)))
      return json({ error: "Chaque ligne doit avoir au moins un mode d'envoi." }, 400);
  }

  const admin = adminClient();

  // slug unique
  let slug = slugify(name);
  for (let i = 2; ; i++) {
    const { data } = await admin.from("tenants").select("id").eq("slug", slug).maybeSingle();
    if (!data) break;
    slug = `${slugify(name)}-${i}`;
  }

  const { data: tenant, error: tErr } = await admin.from("tenants").insert({
    name, slug,
    pickup_address: String(b?.tenant?.pickup_address ?? "").trim(),
    city: String(b?.tenant?.city ?? "Bamako").trim() || "Bamako",
    whatsapp: String(b?.tenant?.whatsapp ?? "").trim(),
    visible: b?.tenant?.visible !== false,
  }).select("id, slug").single();
  if (tErr || !tenant) return json({ error: "Création du transitaire impossible." }, 500);

  const rollback = async (msg: string) => { await admin.from("tenants").delete().eq("id", tenant.id); return json({ error: msg }, 500); };

  const paidUntil = new Date();
  if (period === "an") paidUntil.setFullYear(paidUntil.getFullYear() + 1); else paidUntil.setMonth(paidUntil.getMonth() + 1);
  const { error: sErr } = await admin.from("tenant_subscriptions").insert({
    tenant_id: tenant.id, plan, period, client_limit: PLAN_LIMITS[plan], paid_until: paidUntil.toISOString().slice(0, 10),
  });
  if (sErr) return rollback("Création de l'abonnement impossible.");

  let manager;
  try { manager = await findOrCreateUser(admin, managerPhone, managerName); }
  catch (e) { return rollback((e as Error).message); }

  const { error: mErr } = await admin.from("tenant_members").insert({
    tenant_id: tenant.id, user_id: manager.userId, role: "gerant", label: "Gérant",
    must_change_password: manager.tempPassword !== null,
  });
  if (mErr) return rollback("Rattachement du gérant impossible.");

  for (const [i, l] of lines.entries()) {
    const { data: line, error: lErr } = await admin.from("lines").insert({
      tenant_id: tenant.id, position: i,
      origin_country: String(l.origin_country).trim(), origin_city: String(l.origin_city).trim(),
      destination_city: String(l.destination_city ?? "Bamako").trim() || "Bamako",
      warehouse_address: String(l.warehouse_address ?? "").trim(), warehouse_phone: String(l.warehouse_phone ?? "").trim(),
    }).select("id").single();
    if (lErr || !line) return rollback("Création des lignes impossible.");
    const modes = l.modes.filter((m: any) => MODES.includes(m?.mode)).map((m: any) => ({
      line_id: line.id, mode: m.mode, delay_label: String(m.delay_label ?? "").trim(),
      price: m.price === "" || m.price == null ? null : Math.max(0, Math.round(Number(m.price) || 0)),
      unit: m.mode === "bateau" ? "m3" : "kg", active: m.active !== false,
    }));
    const { error: mdErr } = await admin.from("line_modes").insert(modes);
    if (mdErr) return rollback("Création des modes d'envoi impossible.");
  }

  // Le mot de passe provisoire est montré une seule fois au super admin, qui le remet au gérant.
  return json({ ok: true, tenant_id: tenant.id, slug: tenant.slug, manager_phone: managerPhone, temp_password: manager.tempPassword });
});
