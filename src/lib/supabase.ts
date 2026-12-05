import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://xoaoinajanpdhrweohrt.supabase.co";
// Clé publique : sans danger dans le navigateur, l'accès est contrôlé par les règles RLS.
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_6H2aZnQmNOSS_4MfTIyjhA_pQP5ZS8P";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});
