// Tout ce qui parle au serveur passe par ici.
import { sb, SUPABASE_URL, SUPABASE_KEY } from "./supabase";
import { normPhone, phoneEmail } from "./format";
import type { CashClosing, CashRow, Receipt, TenantClient, AppNotice, PaySettings, SaActivity, SaMonth, SubPayment, Announcement, Claim, ClaimKind, ClaimStatus, GroupRequest, GroupStatus, ClientHit, Declaration, DirectoryTenant, Line, Membership, Mode, Notice, Parcel, ParcelStatus, PayMethod, Period, Plan, Profile, Shipment, Tenant, TenantOverview, UiStyle } from "./types";

function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

/* ---------- comptes ---------- */
export async function signIn(phone: string, password: string) {
  const { error } = await sb.auth.signInWithPassword({ email: phoneEmail(normPhone(phone)), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? "Numéro ou mot de passe incorrect." : "Connexion impossible pour le moment. Réessayez.");
}

export async function signUp(input: { full_name: string; phone: string; city: string; password: string }) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Création du compte impossible pour le moment.");
  await signIn(body.phone, input.password);
}

export const signOut = () => sb.auth.signOut();

export async function changePassword(password: string) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(/different|same/i.test(error.message) ? "Choisissez un mot de passe différent du provisoire." : "Changement impossible : " + error.message);
}

export interface Me { profile: Profile; memberships: Membership[]; clientOf: string[] }

export async function loadMe(): Promise<Me | null> {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const uid = session.user.id;
  const [profile, memberships, clientOf] = await Promise.all([
    sb.from("profiles").select("id,full_name,phone,city,platform_role,ui_style,notify_whatsapp,notify_sms,must_change_password").eq("id", uid).single().then(must),
    sb.from("tenant_members").select("tenant_id,role,label,must_change_password,tenant:tenants(*)").eq("user_id", uid).then(must),
    sb.from("client_tenants").select("tenant_id").eq("client_id", uid).then(must),
  ]);
  return {
    profile: profile as Profile,
    memberships: (memberships ?? []) as unknown as Membership[],
    clientOf: (clientOf ?? []).map((r: { tenant_id: string }) => r.tenant_id),
  };
}

export async function updateMyPrefs(id: string, patch: Partial<Pick<Profile, "ui_style" | "notify_whatsapp" | "notify_sms">>) {
  must(await sb.from("profiles").update(patch).eq("id", id));
}

export async function updateMyName(id: string, full_name: string) {
  must(await sb.from("profiles").update({ full_name }).eq("id", id));
}

/* ---------- annuaire et rattachement ---------- */
export const listTenants = async () => (must(await sb.rpc("list_tenants")) ?? []) as DirectoryTenant[];

export async function joinTenant(tenantId: string) {
  const { error } = await sb.rpc("join_tenant", { p_tenant: tenantId });
  if (error) {
    if (/accepte pas|complet|limit/i.test(error.message)) throw new Error("Ce transitaire n'accepte plus de nouveaux clients pour le moment.");
    if (/déjà|already|duplicate/i.test(error.message)) return;
    throw new Error("Impossible de rejoindre ce transitaire : " + error.message);
  }
}

export async function myClientTenants(): Promise<(Tenant & { lines: Line[] })[]> {
  const { data: { session } } = await sb.auth.getSession();
  const rows = must(await sb.from("client_tenants").select("tenant:tenants(*, lines(*, line_modes(*)))").eq("client_id", session!.user.id));
  return (rows ?? []).map((r: any) => ({ ...r.tenant, lines: sortLines(r.tenant.lines) }));
}

const MODE_ORDER = { express: 0, fret: 1, bateau: 2 } as const;
function sortLines(lines: Line[]) {
  return [...lines].sort((a, b) => a.position - b.position || a.origin_country.localeCompare(b.origin_country))
    .map((l) => ({ ...l, line_modes: [...(l.line_modes ?? [])].sort((a, b) => MODE_ORDER[a.mode] - MODE_ORDER[b.mode]) }));
}

/* ---------- espace transitaire ---------- */
export async function finishOnboarding(tenantId: string, style: UiStyle) {
  must(await sb.rpc("finish_member_onboarding", { p_tenant: tenantId, p_style: style }));
}

export async function tenantLines(tenantId: string) {
  return sortLines((must(await sb.from("lines").select("*, line_modes(*)").eq("tenant_id", tenantId)) ?? []) as Line[]);
}

export async function tenantTeam(tenantId: string) {
  const rows = must(await sb.from("tenant_members").select("user_id,role,label,profile:profiles(full_name,phone)").eq("tenant_id", tenantId));
  return (rows ?? []) as unknown as { user_id: string; role: "gerant" | "agent"; label: string | null; profile: { full_name: string; phone: string } }[];
}

export async function tenantSubscription(tenantId: string) {
  return must(await sb.from("tenant_subscriptions").select("*").eq("tenant_id", tenantId).maybeSingle()) as
    { plan: Plan; period: Period; client_limit: number | null; paid_until: string | null; status: "actif" | "suspendu" } | null;
}

export async function tenantLineCount(tenantId: string) {
  const { count, error } = await sb.from("lines").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function tenantClientCount(tenantId: string) {
  const { count, error } = await sb.from("client_tenants").select("client_id", { count: "exact", head: true }).eq("tenant_id", tenantId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function updateTenant(id: string, patch: Partial<Pick<Tenant, "name" | "whatsapp" | "pickup_address" | "city" | "ui_style">>) {
  must(await sb.from("tenants").update(patch).eq("id", id));
}

export async function updateMode(id: string, patch: { delay_label?: string; price?: number | null; active?: boolean }) {
  must(await sb.from("line_modes").update(patch).eq("id", id));
}

/* ---------- fonctions serveur ---------- */
async function callFn<T>(name: string, body: unknown): Promise<T> {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${session?.access_token ?? ""}` },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Le serveur n'a pas répondu. Réessayez.");
  return out as T;
}

export const addMember = (input: { tenant_id: string; full_name: string; label: string; phone: string }) =>
  callFn<{ ok: true; phone: string; temp_password: string | null }>("add-member", input);

export interface NewTenantInput {
  tenant: { name: string; pickup_address: string; city: string; whatsapp: string; visible: boolean };
  manager: { full_name: string; phone: string };
  subscription: { plan: Plan; period: Period };
  lines: {
    origin_country: string; origin_city: string; destination_city: string; warehouse_address: string; warehouse_phone: string;
    modes: { mode: string; delay_label: string; price: number | null; active: boolean }[];
  }[];
}
export const createTenant = (input: NewTenantInput) =>
  callFn<{ tenant_id: string; slug: string; manager_phone: string; temp_password: string | null }>("create-tenant", input);

/* ---------- super admin ---------- */
export const tenantOverview = async () => (must(await sb.rpc("sa_tenant_overview")) ?? []) as TenantOverview[];

export async function saUpdateTenant(t: TenantOverview) {
  must(await sb.rpc("sa_update_tenant", {
    p_tenant: t.id, p_visible: t.visible, p_status: t.status, p_plan: t.plan, p_period: t.period,
    p_client_limit: t.client_limit, p_paid_until: t.paid_until,
  }));
}

/* ---------- étape 2 : colis ---------- */
const PARCEL_COLS = "*";
export async function tenantParcels(tenantId: string, opts: { status?: ParcelStatus[]; since?: string; limit?: number; shipment?: string } = {}) {
  let q = sb.from("parcels").select(PARCEL_COLS).eq("tenant_id", tenantId).order("received_at", { ascending: false }).limit(opts.limit ?? 500);
  if (opts.status) q = q.in("status", opts.status);
  if (opts.since) q = q.gte("received_at", opts.since);
  if (opts.shipment) q = q.eq("shipment_id", opts.shipment);
  return (must(await q) ?? []) as Parcel[];
}
export async function tenantShipments(tenantId: string) {
  return (must(await sb.from("shipments").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(100)) ?? []) as Shipment[];
}
/** Recherche d'un client du transitaire par téléphone ou nom, et des déclarations par n° de suivi. */
export async function findClients(tenantId: string, q: string): Promise<ClientHit[]> {
  const s = q.trim();
  if (!s) return [];
  const digits = s.replace(/\D/g, "");
  const out = new Map<string, ClientHit>();
  const rows = must(await sb.from("client_tenants").select("client:profiles(id,full_name,phone)").eq("tenant_id", tenantId).limit(1000)) ?? [];
  for (const r of rows as any[]) {
    const c = r.client; if (!c) continue;
    const byPhone = digits.length >= 4 && c.phone.includes(digits.length === 8 ? "223" + digits : digits);
    const byName = digits.length < 4 && c.full_name.toLowerCase().includes(s.toLowerCase());
    if (byPhone || byName) out.set(c.id, { id: c.id, full_name: c.full_name, phone: c.phone });
  }
  const decl = must(await sb.from("declarations").select("*").eq("tenant_id", tenantId).is("parcel_id", null).ilike("tracking_no", `%${s.replace(/[%_]/g, "")}%`).limit(10)) ?? [];
  for (const d of decl as Declaration[]) {
    const p = must(await sb.from("profiles").select("id,full_name,phone").eq("id", d.client_id).maybeSingle()) as any;
    if (p) out.set(p.id, { id: p.id, full_name: p.full_name, phone: p.phone, decl: d });
  }
  // déclaration en attente pour les clients trouvés
  for (const h of out.values()) {
    if (h.decl) continue;
    const d = must(await sb.from("declarations").select("*").eq("tenant_id", tenantId).eq("client_id", h.id).is("parcel_id", null).order("created_at", { ascending: false }).limit(1)) as Declaration[];
    h.decl = d?.[0] ?? null;
  }
  return [...out.values()].slice(0, 8);
}
/** Colis annoncés par les clients et pas encore reçus à l'entrepôt. */
export async function tenantDeclarations(tenantId: string): Promise<(Declaration & { client: { id: string; full_name: string; phone: string } | null })[]> {
  const decl = (must(await sb.from("declarations").select("*").eq("tenant_id", tenantId).is("parcel_id", null).order("created_at", { ascending: false }).limit(200)) ?? []) as Declaration[];
  const ids = [...new Set(decl.map((d) => d.client_id))];
  const profs = ids.length ? ((must(await sb.from("profiles").select("id,full_name,phone").in("id", ids)) ?? []) as { id: string; full_name: string; phone: string }[]) : [];
  return decl.map((d) => ({ ...d, client: profs.find((p) => p.id === d.client_id) ?? null }));
}
export interface NewParcel {
  tenant_id: string; line_id: string; mode: Mode; client_id: string | null; client_phone: string; client_name: string;
  declaration_id: string | null; description: string; weight_kg: number | null; cartons: number; dims: string; volume_m3: number | null; amount_due: number | null;
}
export async function createParcel(p: NewParcel, photo: Blob | null, notify: boolean) {
  const row = must(await sb.from("parcels").insert({ ...p, number: 0 }).select().single()) as Parcel;
  if (photo) {
    const path = `${p.tenant_id}/${row.id}.jpg`;
    const up = await sb.storage.from("colis").upload(path, photo, { contentType: "image/jpeg", upsert: true });
    if (!up.error) { must(await sb.from("parcels").update({ photo_path: path }).eq("id", row.id)); row.photo_path = path; }
  }
  if (p.declaration_id) await sb.from("declarations").update({ parcel_id: row.id }).eq("id", p.declaration_id);
  if (notify && (row.client_phone || row.client_id)) {
    await sb.from("parcel_notices").insert({ parcel_id: row.id, tenant_id: p.tenant_id, kind: "enregistre", body: `Votre colis n°${row.number} a été enregistré à l'entrepôt.` });
  }
  return row;
}
export async function photoUrl(path: string) {
  const { data } = await sb.storage.from("colis").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
export const createShipment = async (tenantId: string, lineId: string, mode: Mode, departed: string, parcels: string[]) =>
  must(await sb.rpc("create_shipment", { p_tenant: tenantId, p_line: lineId, p_mode: mode, p_departed: departed, p_parcels: parcels })) as string;
export interface Arrived { parcel_id: string; number: number; client_name: string; client_phone: string; weight_kg: number | null; amount_due: number | null; pickup_code: string }
export const arriveShipment = async (shipmentId: string, parcels: string[] | null) =>
  (must(await sb.rpc("arrive_shipment", { p_shipment: shipmentId, p_parcels: parcels })) ?? []) as Arrived[];
export async function deliverParcel(id: string, code: string, method: PayMethod) {
  const { error } = await sb.rpc("deliver_parcel", { p_parcel: id, p_code: code, p_method: method });
  if (error) throw new Error(error.message);
}
export async function findForHandover(tenantId: string, q: string) {
  const s = q.trim(); const digits = s.replace(/\D/g, "");
  let query = sb.from("parcels").select("*").eq("tenant_id", tenantId).in("status", ["arrive", "en_route", "entrepot"]).order("number", { ascending: false }).limit(20);
  if (digits.length >= 5) query = query.like("client_phone", `%${digits}%`);
  else if (digits.length > 0) query = query.eq("number", Number(digits));
  else query = query.ilike("client_name", `%${s.replace(/[%_]/g, "")}%`);
  return (must(await query) ?? []) as Parcel[];
}

/* ---------- étape 2 : côté client ---------- */
export async function myParcels() {
  return (must(await sb.from("parcels").select("*, tenant:tenants(name,pickup_address,city), line:lines(origin_country,origin_city,destination_city), shipment:shipments(code,departed_on,arrived_at)").order("received_at", { ascending: false }).limit(200)) ?? []) as ClientParcel[];
}
export interface ClientParcel extends Parcel {
  tenant: { name: string; pickup_address: string; city: string } | null;
  line: { origin_country: string; origin_city: string; destination_city: string } | null;
  shipment: { code: string; departed_on: string; arrived_at: string | null } | null;
}
export async function myParcel(id: string) {
  const p = must(await sb.from("parcels").select("*, tenant:tenants(name,pickup_address,city), line:lines(origin_country,origin_city,destination_city), shipment:shipments(code,departed_on,arrived_at)").eq("id", id).maybeSingle()) as ClientParcel | null;
  const notices = (must(await sb.from("parcel_notices").select("*").eq("parcel_id", id).order("created_at")) ?? []) as Notice[];
  return { p, notices };
}
export async function myDeclarations() {
  return (must(await sb.from("declarations").select("*").is("parcel_id", null).order("created_at", { ascending: false })) ?? []) as Declaration[];
}
export async function declareParcel(d: { tenant_id: string; client_id: string; line_id: string; mode: Mode; tracking_no: string; description: string }) {
  must(await sb.from("declarations").insert(d));
}

/* ---------- étape 3 : annonces, réclamations, regroupements ---------- */
export async function tenantAnnouncements(tenantId: string) {
  return (must(await sb.from("announcements").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(20)) ?? []) as Announcement[];
}
export async function createAnnouncement(a: { tenant_id: string; line_id: string | null; mode: Mode | null; departs_on: string | null; body: string }) {
  must(await sb.from("announcements").insert(a));
}
export async function deleteAnnouncement(id: string) { must(await sb.from("announcements").delete().eq("id", id)); }
export type ClientAnnouncement = Announcement & { tenant: { name: string } | null; line: { origin_country: string } | null };
export async function myAnnouncements() {
  const since = new Date(Date.now() - 21 * 864e5).toISOString();
  return (must(await sb.from("announcements").select("*, tenant:tenants(name), line:lines(origin_country)").gte("created_at", since).order("created_at", { ascending: false }).limit(10)) ?? []) as ClientAnnouncement[];
}

export type TenantClaim = Claim & { parcel: { number: number; client_name: string; client_phone: string; description: string } | null };
export async function tenantClaims(tenantId: string) {
  return (must(await sb.from("claims").select("*, parcel:parcels(number,client_name,client_phone,description)").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200)) ?? []) as TenantClaim[];
}
export async function answerClaim(id: string, status: ClaimStatus, reply: string) {
  must(await sb.from("claims").update({ status, reply }).eq("id", id));
}
export async function myClaims(parcelId?: string) {
  let q = sb.from("claims").select("*").order("created_at", { ascending: false }).limit(50);
  if (parcelId) q = q.eq("parcel_id", parcelId);
  return (must(await q) ?? []) as Claim[];
}
export async function createClaim(parcelId: string, kind: ClaimKind, body: string) {
  // le transitaire et le client sont fixés côté serveur à partir du colis
  must(await sb.from("claims").insert({ parcel_id: parcelId, kind, body }));
}

export async function tenantGroups(tenantId: string) {
  return (must(await sb.from("group_requests").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200)) ?? []) as GroupRequest[];
}
export async function answerGroup(id: string, status: GroupStatus, reply: string) {
  must(await sb.from("group_requests").update({ status, reply }).eq("id", id));
}
export async function myGroups() {
  return (must(await sb.from("group_requests").select("*").order("created_at", { ascending: false }).limit(50)) ?? []) as GroupRequest[];
}
export const requestGrouping = async (parcels: string[], note: string) =>
  must(await sb.rpc("request_grouping", { p_parcels: parcels, p_note: note })) as string;

/* ---------- super admin : statistiques et paiements ---------- */
export const saActivity = async (from: string, to: string) =>
  ((must(await sb.rpc("sa_activity", { p_from: from, p_to: to })) ?? []) as SaActivity[]).map((r) => ({
    ...r, received: +r.received, stock: +r.stock, en_route: +r.en_route, to_hand: +r.to_hand, delivered: +r.delivered,
    collected: +r.collected, to_collect: +r.to_collect, clients: +r.clients, new_clients: +r.new_clients, open_claims: +r.open_claims, pending_groups: +r.pending_groups,
  }));
export const saMonthly = async (months = 6) =>
  ((must(await sb.rpc("sa_monthly", { p_months: months })) ?? []) as SaMonth[]).map((r) => ({ ...r, received: +r.received, delivered: +r.delivered, collected: +r.collected, new_clients: +r.new_clients }));
export const saRecordPayment = async (tenantId: string, plan: Plan, period: Period, amount: number, method: string, ref: string) =>
  must(await sb.rpc("sa_record_payment", { p_tenant: tenantId, p_plan: plan, p_period: period, p_amount: amount, p_method: method, p_ref: ref })) as string;
export async function subPayments(tenantId?: string) {
  let q = sb.from("subscription_payments").select("*").order("created_at", { ascending: false }).limit(200);
  if (tenantId) q = q.eq("tenant_id", tenantId);
  return (must(await q) ?? []) as SubPayment[];
}

/* ---------- paiement par dépôt + notifications ---------- */
export const paySettings = async () =>
  must(await sb.from("platform_pay_settings").select("pay_orange,pay_moov,pay_wave,pay_name,pay_note").eq("id", 1).maybeSingle()) as PaySettings | null;
export async function savePaySettings(s: PaySettings) {
  must(await sb.from("platform_pay_settings").update({ ...s, updated_at: new Date().toISOString() }).eq("id", 1));
}
export async function submitPayment(tenantId: string, plan: Plan, period: Period, method: string, phone: string, proof: Blob, ref: string) {
  const path = `${tenantId}/${crypto.randomUUID()}.jpg`;
  const up = await sb.storage.from("preuves").upload(path, proof, { contentType: "image/jpeg" });
  if (up.error) throw new Error("La capture n'a pas pu être envoyée. Réessayez.");
  return must(await sb.rpc("submit_subscription_payment", { p_tenant: tenantId, p_plan: plan, p_period: period, p_method: method, p_phone: phone, p_proof_path: path, p_ref: ref })) as string;
}
export async function proofUrl(path: string) {
  const { data } = await sb.storage.from("preuves").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
export const saValidatePayment = async (id: string, ok: boolean, note: string) =>
  must(await sb.rpc("sa_validate_payment", { p_id: id, p_ok: ok, p_note: note })) as string | null;
export const saRemind = async (tenantId: string) => { must(await sb.rpc("sa_remind", { p_tenant: tenantId })); };
export async function notices(audience: "superadmin" | "tenant", tenantId?: string, limit = 50) {
  let q = sb.from("app_notices").select("*").eq("audience", audience).order("created_at", { ascending: false }).limit(limit);
  if (tenantId) q = q.eq("tenant_id", tenantId);
  return (must(await q) ?? []) as AppNotice[];
}
export async function markNoticesRead(ids: string[]) {
  if (ids.length) must(await sb.from("app_notices").update({ read_at: new Date().toISOString() }).in("id", ids));
}

/* ---------- étape 4 : mot de passe oublié, clients, caisse, reçu ---------- */
export const resetPassword = (phone: string, tenantId?: string) =>
  callFn<{ ok: true; phone: string; full_name: string; temp_password: string }>("reset-password", { phone, tenant_id: tenantId });
export async function passwordChanged() { must(await sb.rpc("password_changed")); }
export const tenantClients = async (tenantId: string) =>
  ((must(await sb.rpc("tenant_clients", { p_tenant: tenantId })) ?? []) as TenantClient[]).map((r) => ({
    ...r, total: +r.total, at_warehouse: +r.at_warehouse, en_route: +r.en_route, to_collect: +r.to_collect, due: +r.due, delivered: +r.delivered, paid: +r.paid }));
export async function clientParcels(tenantId: string, phone: string, clientId: string | null) {
  const or = clientId ? `client_phone.eq.${phone},client_id.eq.${clientId}` : `client_phone.eq.${phone}`;
  return (must(await sb.from("parcels").select("*").eq("tenant_id", tenantId).or(or).order("received_at", { ascending: false }).limit(200)) ?? []) as Parcel[];
}
export const cashDay = async (tenantId: string, day: string) =>
  ((must(await sb.rpc("cash_day", { p_tenant: tenantId, p_day: day })) ?? []) as CashRow[]).map((r) => ({ ...r, amount: +r.amount }));
export const cashClosing = async (tenantId: string, day: string) =>
  must(await sb.from("cash_closings").select("*").eq("tenant_id", tenantId).eq("day", day).maybeSingle()) as CashClosing | null;
export const closeCash = async (tenantId: string, day: string, counted: number, note: string) =>
  must(await sb.rpc("close_cash", { p_tenant: tenantId, p_day: day, p_counted: counted, p_note: note })) as string;
export async function reopenCash(id: string) { must(await sb.from("cash_closings").delete().eq("id", id)); }
export const parcelReceipt = async (parcelId: string) => must(await sb.rpc("parcel_receipt", { p_parcel: parcelId })) as Receipt;

/* ---------- logo du transitaire ---------- */
export async function uploadLogo(tenantId: string, img: Blob) {
  const ext = img.type === "image/png" ? "png" : img.type === "image/jpeg" ? "jpg" : "webp";
  const path = `${tenantId}/logo-${Date.now()}.${ext}`;
  const up = await sb.storage.from("logos").upload(path, img, { contentType: img.type || "image/webp", upsert: true });
  if (up.error) throw new Error("Le logo n'a pas pu être envoyé : " + up.error.message);
  return sb.storage.from("logos").getPublicUrl(path).data.publicUrl;
}
export async function setTenantLogo(tenantId: string, url: string | null) {
  must(await sb.from("tenants").update({ logo_url: url }).eq("id", tenantId));
}

/* ---------- corrections de colis, lignes ajoutées par le super admin ---------- */
export type ParcelPatch = Partial<Pick<Parcel, "client_name" | "client_phone" | "client_id" | "description" | "weight_kg" | "cartons" | "dims" | "volume_m3" | "amount_due" | "mode">>;
export async function updateParcel(id: string, patch: ParcelPatch) {
  must(await sb.from("parcels").update(patch).eq("id", id));
}
export async function deleteParcel(id: string) {
  const { data, error } = await sb.from("parcels").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Seul le gérant peut supprimer, et seulement un colis encore à l'entrepôt.");
}
export async function saAddLine(tenantId: string, l: { origin_country: string; origin_city: string; destination_city: string; warehouse_address: string; warehouse_phone: string;
  modes: { mode: Mode; delay_label: string; price: number | null }[] }) {
  const { count } = await sb.from("lines").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId);
  const { modes, ...line } = l;
  const row = must(await sb.from("lines").insert({ ...line, tenant_id: tenantId, position: count ?? 0 }).select("id").single()) as { id: string };
  must(await sb.from("line_modes").insert(modes.map((x) => ({ ...x, line_id: row.id, unit: x.mode === "bateau" ? "m3" : "kg" }))));
}
