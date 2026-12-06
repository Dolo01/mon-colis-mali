// Tout ce qui parle au serveur passe par ici.
import { sb, SUPABASE_URL, SUPABASE_KEY } from "./supabase";
import { normPhone, phoneEmail } from "./format";
import type { DirectoryTenant, Line, Membership, Period, Plan, Profile, Tenant, TenantOverview, UiStyle } from "./types";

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
    sb.from("profiles").select("id,full_name,phone,city,platform_role,ui_style,notify_whatsapp,notify_sms").eq("id", uid).single().then(must),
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
