import type { Mode, Plan } from "./types";

export const normPhone = (raw: string) => {
  let p = String(raw).replace(/\D/g, "");
  if (p.startsWith("00")) p = p.slice(2);
  if (p.length === 8) p = "223" + p;
  return p;
};
export const phoneEmail = (phone: string) => `${phone}@clients.moncolismali.app`;

/** 22376112233 -> 76 11 22 33 ; les numéros étrangers gardent leur indicatif. */
export function showPhone(p: string | null | undefined) {
  if (!p) return "";
  if (p.startsWith("223") && p.length === 11) return p.slice(3).replace(/(\d{2})(?=\d)/g, "$1 ");
  return "+" + p;
}
/** Numéro court utilisé comme marque sur les colis. */
export const shortPhone = (p: string) => (p.startsWith("223") && p.length === 11 ? p.slice(3) : p);

export const money = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("fr-FR").format(n).replace(/ /g, " ") + " F";

export const MODE_LABEL: Record<Mode, string> = { express: "Avion express", fret: "Avion fret", bateau: "Bateau" };
export const MODE_DEFAULT_DELAY: Record<Mode, string> = { express: "2 à 5 jours", fret: "1 à 2 semaines", bateau: "45 à 65 jours" };
export const MODES: Mode[] = ["express", "fret", "bateau"];

export const PLANS: Record<Plan, { label: string; month: number | null; limit: number | null }> = {
  essentiel: { label: "Essentiel", month: 15000, limit: 50 },
  pro: { label: "Pro", month: 30000, limit: 150 },
  entreprise: { label: "Entreprise", month: null, limit: null },
};

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const dateFr = (d: string | null | undefined) =>
  d ? new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** « Chine → Mali » : les maquettes nomment toujours la ligne par son pays d'arrivée. */
export const lineLabel = (origin: string) => `${origin} → Mali`;
/** « Chine · Dubaï → Mali » sous le nom du transitaire. */
export const linesSubtitle = (origins: string[]) => (origins.length ? `${origins.join(" · ")} → Mali` : "");
/** « 3 décembre » ou « mercredi 3 décembre ». */
export const todayFr = () => {
  const s = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
