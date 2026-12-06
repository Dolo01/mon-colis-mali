import { Fragment, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { createTenant, type NewTenantInput } from "../../lib/api";
import { MODE_DEFAULT_DELAY, MODE_LABEL, MODES, money, PLANS, showPhone } from "../../lib/format";
import type { Mode, Period, Plan } from "../../lib/types";
import { ErrorBox, PageHead, copyText, useAction, useToast } from "../../ui";
import AdminShell from "./Shell";

interface ModeDraft { mode: Mode; on: boolean; delay_label: string; price: string }
interface LineDraft { origin_country: string; origin_city: string; destination_city: string; warehouse_address: string; warehouse_phone: string; modes: ModeDraft[] }

const PRESETS: Record<string, { city: string; modes: Mode[] }> = {
  Chine: { city: "Guangzhou", modes: ["express", "fret", "bateau"] },
  "Dubaï": { city: "Deira", modes: ["express", "fret"] },
  France: { city: "Paris", modes: ["express", "fret"] },
  Turquie: { city: "Istanbul", modes: ["fret"] },
};

const ARRIVALS = ["Bamako", "Kayes", "Sikasso", "Ségou", "Mopti"];

const newLine = (country = "Chine"): LineDraft => {
  const p = PRESETS[country] ?? { city: "", modes: ["fret"] as Mode[] };
  return {
    origin_country: country, origin_city: p.city, destination_city: "Bamako", warehouse_address: "", warehouse_phone: "",
    modes: MODES.map((m) => ({ mode: m, on: p.modes.includes(m), delay_label: MODE_DEFAULT_DELAY[m], price: "" })),
  };
};

export default function AdminCreate() {
  const [tenant, setTenant] = useState({ name: "", pickup_address: "", whatsapp: "", visible: true });
  const [manager, setManager] = useState({ full_name: "", phone: "" });
  const [plan, setPlan] = useState<Plan>("essentiel");
  const [period, setPeriod] = useState<Period>("mois");
  const [lines, setLines] = useState<LineDraft[]>([newLine("Chine")]);
  const [open, setOpen] = useState(0);
  const [done, setDone] = useState<{ name: string; phone: string; password: string | null } | null>(null);
  const act = useAction();
  const toast = useToast();

  const setLine = (i: number, patch: Partial<LineDraft>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setMode = (i: number, k: number, patch: Partial<ModeDraft>) =>
    setLine(i, { modes: lines[i]!.modes.map((m, j) => (j === k ? { ...m, ...patch } : m)) });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (lines.some((l) => !l.modes.some((m) => m.on))) throw new Error("Chaque ligne doit avoir au moins un mode d'envoi coché.");
      const body: NewTenantInput = {
        tenant: { ...tenant, city: lines[0]?.destination_city || "Bamako" }, manager, subscription: { plan, period },
        lines: lines.map((l) => ({
          origin_country: l.origin_country.trim(), origin_city: l.origin_city.trim(), destination_city: l.destination_city.trim() || "Bamako",
          warehouse_address: l.warehouse_address.trim(), warehouse_phone: l.warehouse_phone.trim(),
          modes: l.modes.filter((m) => m.on).map((m) => ({ mode: m.mode, delay_label: m.delay_label.trim(), price: m.price ? Number(m.price) : null, active: true })),
        })),
      };
      const r = await createTenant(body);
      setDone({ name: tenant.name, phone: r.manager_phone, password: r.temp_password });
    });
  };

  if (done) {
    const msg = `Bonjour ${manager.full_name}, votre espace ${done.name} est prêt sur Mon Colis Mali.\n` +
      `Connexion : ${location.origin}/connexion\nNuméro : ${showPhone(done.phone)}\n` +
      (done.password ? `Mot de passe provisoire : ${done.password}\nVous choisirez votre propre mot de passe à la première connexion.` : "Connectez-vous avec votre mot de passe habituel.");
    return (
      <AdminShell>
        <PageHead title={`${done.name} est créé`} sub="Transitaire" />
        <div className="card" style={{ maxWidth: 560 }}>
          <p style={{ margin: 0 }}>Envoyez ces informations au gérant. <b>Le mot de passe provisoire ne sera plus affiché ensuite.</b></p>
          <div className="row between"><span className="muted">Numéro</span><b className="mono">{showPhone(done.phone)}</b></div>
          {done.password ? <div className="secret" aria-label="Mot de passe provisoire">{done.password}</div>
            : <div className="ok">Ce numéro avait déjà un compte : il garde son mot de passe.</div>}
          <div className="row wrap">
            <a className="btn green grow" target="_blank" rel="noreferrer" href={`https://wa.me/${done.phone}?text=${encodeURIComponent(msg)}`}>Envoyer par WhatsApp</a>
            <button type="button" className="btn ghost" onClick={async () => toast((await copyText(msg)) ? "Message copié" : "Copie impossible")}>Copier</button>
          </div>
          <Link to="/admin" className="btn ghost">Retour aux transitaires</Link>
        </div>
      </AdminShell>
    );
  }

  const countries = Object.keys(PRESETS);
  return (
    <AdminShell>
      <div><Link to="/admin" className="small" style={{ textDecoration: "none" }}>‹ Transitaires</Link><h1 style={{ marginTop: 4 }}>Créer un transitaire</h1></div>
      <form className="stack" onSubmit={submit} style={{ gap: 20 }}>
        <div className="row wrap" style={{ gap: 16, alignItems: "stretch" }}>
          <section className="card" style={{ flex: "1 1 380px", padding: 22 }}>
            <h2>1. L'entreprise</h2>
            <label className="field">Nom<input required minLength={2} maxLength={80} value={tenant.name} onChange={(e) => setTenant({ ...tenant, name: e.target.value })} placeholder="Kayes Cargo" /></label>
            <label className="field">Adresse de retrait au Mali<input value={tenant.pickup_address} onChange={(e) => setTenant({ ...tenant, pickup_address: e.target.value })} placeholder="Kayes, quartier Plateau" /></label>
            <label className="check"><input type="checkbox" checked={tenant.visible} onChange={(e) => setTenant({ ...tenant, visible: e.target.checked })} /> Visible dans la liste des clients à l'inscription</label>
          </section>
          <section className="card" style={{ flex: "1 1 380px", padding: 22 }}>
            <h2>2. Le gérant</h2>
            <label className="field">Nom<input required minLength={2} value={manager.full_name} onChange={(e) => setManager({ ...manager, full_name: e.target.value })} placeholder="Bakary Sissoko" /></label>
            <label className="field">Téléphone (identifiant de connexion)<input required type="tel" value={manager.phone} onChange={(e) => setManager({ ...manager, phone: e.target.value })} placeholder="76 00 00 00" /></label>
            <span className="small muted">Un mot de passe provisoire est créé : vous le lui envoyez par WhatsApp. Il le change à la première connexion.</span>
          </section>
        </div>

        <section className="card" style={{ padding: 22 }}>
          <div className="row between wrap"><h2>3. Ses lignes</h2><span className="small muted">Chaque ligne a son entrepôt, ses modes et ses délais.</span></div>
          {lines.map((l, i) => i !== open ? (
            <div key={i} className="lsum">
              <span><b>{l.origin_country || "Nouvelle ligne"} → Mali ({l.destination_city})</b> · entrepôt {l.origin_city || "—"} · {l.modes.filter((m) => m.on).map((m) => `${MODE_LABEL[m.mode].toLowerCase()} ${m.delay_label}`).join(", ")}</span>
              <span className="row">
                <button type="button" className="btn sm ghost" onClick={() => setOpen(i)}>Modifier</button>
                <button type="button" className="btn sm ghost" onClick={() => { setLines(lines.filter((_, j) => j !== i)); if (open > i) setOpen(open - 1); }}>Retirer</button>
              </span>
            </div>
          ) : (
            <div key={i} className="lopen">
              <div className="row wrap" style={{ gap: 12, alignItems: "flex-end" }}>
                <label className="field" style={{ flex: "1 1 200px" }}>Départ
                  <select value={countries.includes(l.origin_country) ? l.origin_country : "Autre"} onChange={(e) => {
                    const c = e.target.value;
                    if (c === "Autre") setLine(i, { origin_country: "" });
                    else { const n = newLine(c); setLine(i, { origin_country: c, origin_city: n.origin_city, modes: n.modes }); }
                  }}>
                    {countries.map((c) => <option key={c}>{c}</option>)}<option value="Autre">Autre…</option>
                  </select></label>
                {!countries.includes(l.origin_country) && <label className="field" style={{ flex: "1 1 160px" }}>Pays<input required value={l.origin_country} onChange={(e) => setLine(i, { origin_country: e.target.value })} /></label>}
                <label className="field" style={{ flex: "1 1 200px" }}>Arrivée
                  <select value={l.destination_city} onChange={(e) => setLine(i, { destination_city: e.target.value })}>
                    {ARRIVALS.map((c) => <option key={c} value={c}>Mali ({c})</option>)}
                  </select></label>
                <label className="field" style={{ flex: "1 1 200px" }}>Ville de l'entrepôt<input required value={l.origin_city} onChange={(e) => setLine(i, { origin_city: e.target.value })} /></label>
              </div>
              <div className="row wrap" style={{ gap: 12 }}>
                <label className="field" style={{ flex: "3 1 320px" }}>Adresse complète de l'entrepôt (dans la langue du pays)<input value={l.warehouse_address} onChange={(e) => setLine(i, { warehouse_address: e.target.value })} placeholder="Adresse telle que les vendeurs doivent l'écrire" /></label>
                <label className="field" style={{ flex: "1 1 180px" }}>Téléphone de l'entrepôt<input value={l.warehouse_phone} onChange={(e) => setLine(i, { warehouse_phone: e.target.value })} /></label>
              </div>
              <div className="mgrid">
                <span /><span className="eyebrow">Mode</span><span className="eyebrow">Délai</span><span className="eyebrow">Tarif</span>
                {l.modes.map((m, k) => (
                  <Fragment key={m.mode}>
                    <input type="checkbox" checked={m.on} onChange={(e) => setMode(i, k, { on: e.target.checked })} aria-label={MODE_LABEL[m.mode]} />
                    <span>{MODE_LABEL[m.mode]}</span>
                    <input className="input" disabled={!m.on} value={m.delay_label} onChange={(e) => setMode(i, k, { delay_label: e.target.value })} aria-label={`Délai ${MODE_LABEL[m.mode]}`} />
                    <span className="priceinput"><input disabled={!m.on} type="number" min={0} inputMode="numeric" placeholder="Prix" value={m.price} onChange={(e) => setMode(i, k, { price: e.target.value })} aria-label={`Tarif ${MODE_LABEL[m.mode]}`} /><span>F / {m.mode === "bateau" ? "m³" : "kg"}</span></span>
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="addline" onClick={() => { setLines([...lines, newLine("France")]); setOpen(lines.length); }}>+ Ajouter une ligne (ex. France → Mali)</button>
        </section>

        <section className="card" style={{ padding: 22 }}>
          <div className="row between wrap">
            <h2>4. Abonnement</h2>
            <div className="seg" role="tablist" aria-label="Durée">
              <button type="button" role="tab" aria-selected={period === "mois"} onClick={() => setPeriod("mois")}>Par mois</button>
              <button type="button" role="tab" aria-selected={period === "an"} onClick={() => setPeriod("an")}>Par an</button>
            </div>
          </div>
          <div className="plans3" role="radiogroup">
            {(Object.keys(PLANS) as Plan[]).map((p) => {
              const P = PLANS[p];
              return (
                <label key={p} className={"pick top" + (plan === p ? " on" : "")}>
                  <input type="radio" name="plan" checked={plan === p} onChange={() => setPlan(p)} />
                  <span className="stack" style={{ gap: 3 }}><b>{P.label}</b>
                    <b className="pprice" style={{ fontSize: 22 }}>{P.month == null ? "Sur devis" : <>{money(period === "an" ? P.month * 10 : P.month)} <span className="small muted">/ {period === "an" ? "an" : "mois"}</span></>}</b>
                    <span className="small muted">{P.month == null ? "Plus de 150 clients, plusieurs agents · prix discuté avec toi"
                      : `Jusqu'à ${P.limit} clients · ou ${period === "an" ? `${money(P.month)} / mois` : `${money(P.month * 10)} / an`}`}</span></span>
                </label>
              );
            })}
          </div>
          <span className="small muted">SMS et WhatsApp compris. Prix annuels proposés : 10 mois payés, 2 mois offerts (à confirmer).</span>
        </section>

        <ErrorBox error={act.error} />
        <div className="row wrap" style={{ justifyContent: "flex-end" }}>
          <Link to="/admin" className="btn ghost lg">Annuler</Link>
          <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Création…" : "Créer le transitaire et envoyer ses accès"}</button>
        </div>
      </form>
    </AdminShell>
  );
}
