import type { Mode, Period, Plan } from "./types";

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

export const PLANS: Record<Plan, { label: string; month: number | null; limit: number | null; lines: number | null }> = {
  essentiel: { label: "Essentiel", month: 15000, limit: 50, lines: 1 },
  pro: { label: "Pro", month: 30000, limit: 150, lines: 3 },
  entreprise: { label: "Entreprise", month: null, limit: null, lines: null },
};
/** Prix d'une ligne en plus de celles incluses dans la formule (par mois). */
export const EXTRA_LINE = 5000;
/** Lignes au-delà de la formule. */
export const extraLines = (plan: Plan, lines: number) => (PLANS[plan].lines == null ? 0 : Math.max(0, lines - PLANS[plan].lines!));
/** Prix de l'abonnement (même calcul que sub_price côté serveur). null = sur devis. */
export const subPrice = (plan: Plan, period: Period, lines: number) => {
  const m = PLANS[plan].month; if (m == null) return null;
  return (m + extraLines(plan, lines) * EXTRA_LINE) * (period === "an" ? 10 : 1);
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

export const STATUS_LABEL = { entrepot: "À l'entrepôt", en_route: "En route", arrive: "Arrivé", remis: "Remis" } as const;
export const STATUS_PILL = { entrepot: "amber", en_route: "blue", arrive: "green", remis: "" } as const;
export const PAY_LABEL = { especes: "Espèces", orange_money: "Orange Money", moov_money: "Moov Money", wave: "Wave", autre: "Autre" } as const;

/** « 2,4 kg » */
export const kg = (n: number | null | undefined) => (n == null ? "—" : `${String(Number(n)).replace(".", ",")} kg`);
/** Lit « 2,4 » ou « 2.4 » -> 2.4 */
export const num = (s: string) => { const v = Number(String(s).replace(",", ".").replace(/\s/g, "")); return Number.isFinite(v) && s.trim() !== "" ? v : null; };
/** « 40 × 30 × 15 » (cm) x cartons -> m³ */
export function volumeM3(dims: string, cartons = 1) {
  const n = (dims.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));
  if (n.length < 3) return null;
  return Math.round(((n[0]! * n[1]! * n[2]!) / 1_000_000) * cartons * 1000) / 1000;
}
/** Prix à payer au retrait : prix au kg × poids, ou prix au m³ × volume (bateau). */
export function priceFor(price: number | null | undefined, unit: "kg" | "m3", weight: number | null, volume: number | null) {
  if (price == null) return null;
  const q = unit === "m3" ? volume : weight;
  return q == null ? null : Math.round(price * q);
}
export const timeFr = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ") : "");
export const shortName = (n: string) => { const [a, b] = n.trim().split(/\s+/); return b ? `${a} ${b[0]!.toUpperCase()}.` : a ?? ""; };
/** Lien WhatsApp avec message prérempli. */
export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

/** Code à 3 lettres affiché sur les billets (codes d'aéroport connus, sinon 3 premières lettres). */
const IATA: Record<string, string> = { guangzhou: "CAN", canton: "CAN", shenzhen: "SZX", shanghai: "PVG", yiwu: "YIW", pekin: "PEK", beijing: "PEK", dubai: "DXB", "dubaï": "DXB", paris: "CDG", istanbul: "IST", bamako: "BKO", abidjan: "ABJ", dakar: "DSS", casablanca: "CMN", bruxelles: "BRU", "new york": "JFK" };
export const iata = (city: string | null | undefined) => { const c = (city ?? "").trim().toLowerCase(); return IATA[c] ?? (c.normalize("NFD").replace(/[^a-z]/g, "").slice(0, 3).toUpperCase() || "—"); };
/** Date courte sans l'année : « 28 nov. ». */
export const dayFr = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");

export const CLAIM_KIND: Record<string, string> = { abime: "Colis abîmé", manquant: "Colis ou article manquant", retard: "Retard", montant: "Montant à payer", autre: "Autre problème" };
export const CLAIM_STATUS: Record<string, string> = { ouverte: "Ouverte", en_cours: "En cours", resolue: "Résolue" };
export const CLAIM_PILL: Record<string, string> = { ouverte: "red", en_cours: "amber", resolue: "green" };
export const GROUP_STATUS: Record<string, string> = { demande: "Demandé", fait: "Regroupé", refuse: "Refusé" };
export const GROUP_PILL: Record<string, string> = { demande: "amber", fait: "green", refuse: "red" };

/** Fichier tableur (CSV « ; ») qu'Excel ouvre directement, accents compris. */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => { const s = v == null ? "" : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(["﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export const SUB_METHOD: Record<string, string> = { especes: "Espèces", orange_money: "Orange Money", moov_money: "Moov Money", wave: "Wave", virement: "Virement", autre: "Autre", geniuspay: "GeniusPay" };
