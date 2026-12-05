import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://locrwelslerznhsuxvgo.supabase.co";
// Clé publique : sans danger dans le navigateur, l'accès est contrôlé par les règles RLS.
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_cFLiH3HViUTM35kBuy6jkQ_7YIVZ1OG";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});
