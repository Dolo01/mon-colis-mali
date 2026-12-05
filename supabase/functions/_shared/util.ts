// Outils communs aux fonctions serveur de Mon Colis Mali.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const phoneEmail = (phone: string) => `${phone}@clients.moncolismali.app`;

/** 8 chiffres -> 223XXXXXXXX ; garde les numéros internationaux (Chine, Dubaï…). */
export function normPhone(raw: unknown): string {
  let p = String(raw ?? "").replace(/\D/g, "");
  if (p.startsWith("00")) p = p.slice(2);
  if (p.length === 8) p = "223" + p;
  return p;
}

/** Mot de passe provisoire lisible : 4 lettres + 4 chiffres, sans caractères ambigus. */
export function tempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz", digits = "23456789";
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  return Array.from({ length: 4 }, () => pick(letters)).join("") + Array.from({ length: 4 }, () => pick(digits)).join("");
}

export const adminClient = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Client qui agit avec les droits de la personne qui appelle (son jeton). */
export const callerClient = (req: Request): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Trouve un compte par téléphone, ou le crée avec un mot de passe provisoire. */
export async function findOrCreateUser(admin: SupabaseClient, phone: string, fullName: string) {
  const { data: existing } = await admin.from("profiles").select("id").eq("phone", phone).maybeSingle();
  if (existing) return { userId: existing.id as string, tempPassword: null as string | null };
  const password = tempPassword();
  const { data, error } = await admin.auth.admin.createUser({
    email: phoneEmail(phone), password, email_confirm: true,
    user_metadata: { full_name: fullName, phone },
  });
  if (error || !data.user) throw new Error("Création du compte impossible : " + (error?.message ?? "inconnue"));
  return { userId: data.user.id, tempPassword: password };
}

export function slugify(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "transitaire";
}

export const PLAN_LIMITS: Record<string, number | null> = { essentiel: 50, pro: 150, entreprise: null };
