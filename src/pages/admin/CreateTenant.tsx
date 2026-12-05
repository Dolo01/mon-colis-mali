import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { createTenant, type NewTenantInput } from "../../lib/api";
import { MODE_DEFAULT_DELAY, MODE_LABEL, MODES, PLANS, showPhone } from "../../lib/format";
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

const newLine = (country = "Chine"): LineDraft => {
  const p = PRESETS[country] ?? { city: "", modes: ["fret"] as Mode[] };
  return {
    origin_country: country, origin_city: p.city, destination_city: "Bamako", warehouse_address: "", warehouse_phone: "",
    modes: MODES.map((m) => ({ mode: m, on: p.modes.includes(m), delay_label: MODE_DEFAULT_DELAY[m], price: "" })),
  };
};

export default function AdminCreate() {
  const [tenant, setTenant] = useState({ name: "", pickup_address: "", city: "Bamako", whatsapp: "", visible: true });
  const [manager, setManager] = useState({ full_name: "", phone: "" });
  const [plan, setPlan] = useState<Plan>("essentiel");
  const [period, setPeriod] = useState<Period>("mois");
  const [lines, setLines] = useState<LineDraft[]>([newLine("Chine")]);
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
        tenant, manager, subscription: { plan, period },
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

  return (
    <AdminShell>
      <PageHead title="Créer un transitaire" sub="Vous seul pouvez créer un espace transitaire" />
      <form className="stack" onSubmit={submit} style={{ gap: 16 }}>
        <div className="grid2">
          <section className="card">
            <h2>L'entreprise</h2>
            <label className="field">Nom du transitaire<input required minLength={2} maxLength={80} value={tenant.name} onChange={(e) => setTenant({ ...tenant, name: e.target.value })} placeholder="Sahel Express Transit" /></label>
            <label className="field">Adresse de retrait au Mali<input value={tenant.pickup_address} onChange={(e) => setTenant({ ...tenant, pickup_address: e.target.value })} placeholder="ACI 2000, rue 123" /></label>
            <div className="row wrap">
              <label className="field grow">Ville<input value={tenant.city} onChange={(e) => setTenant({ ...tenant, city: e.target.value })} /></label>
              <label className="field grow">WhatsApp de l'entreprise<input type="tel" value={tenant.whatsapp} onChange={(e) => setTenant({ ...tenant, whatsapp: e.target.value })} placeholder="70 00 00 00" /></label>
            </div>
            <label className="check"><input type="checkbox" checked={tenant.visible} onChange={(e) => setTenant({ ...tenant, visible: e.target.checked })} /> Visible dans la liste à l'inscription des clients</label>
          </section>

          <section className="card">
            <h2>Le gérant</h2>
            <label className="field">Nom complet<input required minLength={2} value={manager.full_name} onChange={(e) => setManager({ ...manager, full_name: e.target.value })} /></label>
            <label className="field">Téléphone<input required type="tel" value={manager.phone} onChange={(e) => setManager({ ...manager, phone: e.target.value })} placeholder="76 00 00 00" />
              <span className="hint">Un mot de passe provisoire sera créé ; il le changera à sa première connexion.</span></label>
            <h2 style={{ marginTop: 6 }}>Abonnement</h2>
            <div className="stack" style={{ gap: 8 }}>
              {(Object.keys(PLANS) as Plan[]).map((p) => (
                <label key={p} className={"pick" + (plan === p ? " on" : "")}>
                  <input type="radio" name="plan" checked={plan === p} onChange={() => setPlan(p)} />
                  <span className="grow"><b>{PLANS[p].label}</b> <span className="small muted">
                    {PLANS[p].month ? `${new Intl.NumberFormat("fr-FR").format(PLANS[p].month!)} F / mois · ${PLANS[p].limit} clients` : "Plusieurs agents, clients illimités · prix à discuter"}</span></span>
                </label>
              ))}
            </div>
            <div className="row">
              <label className="check"><input type="radio" name="period" checked={period === "mois"} onChange={() => setPeriod("mois")} /> Au mois</label>
              <label className="check"><input type="radio" name="period" checked={period === "an"} onChange={() => setPeriod("an")} /> À l'année</label>
            </div>
          </section>
        </div>

        <section className="card">
          <div className="row between wrap"><h2>Lignes de transport</h2>
            <div className="row wrap">{Object.keys(PRESETS).map((c) => <button key={c} type="button" className="btn sm ghost" onClick={() => setLines([...lines, newLine(c)])}>+ {c}</button>)}
              <button type="button" className="btn sm ghost" onClick={() => setLines([...lines, newLine("")])}>+ Autre</button></div>
          </div>
          {lines.map((l, i) => (
            <div key={i} className="card flat">
              <div className="row between"><b>{l.origin_country || "Nouvelle ligne"} → {l.destination_city || "Bamako"}</b>
                {lines.length > 1 && <button type="button" className="btn sm ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Retirer</button>}</div>
              <div className="row wrap">
                <label className="field grow">Pays de départ<input required value={l.origin_country} onChange={(e) => setLine(i, { origin_country: e.target.value })} /></label>
                <label className="field grow">Ville de l'entrepôt<input required value={l.origin_city} onChange={(e) => setLine(i, { origin_city: e.target.value })} /></label>
                <label className="field grow">Arrivée<input value={l.destination_city} onChange={(e) => setLine(i, { destination_city: e.target.value })} /></label>
              </div>
              <label className="field">Adresse de l'entrepôt (dans la langue du pays)<textarea rows={2} value={l.warehouse_address} onChange={(e) => setLine(i, { warehouse_address: e.target.value })} placeholder="广州市白云区…" /></label>
              <label className="field">Téléphone de l'entrepôt<input value={l.warehouse_phone} onChange={(e) => setLine(i, { warehouse_phone: e.target.value })} /></label>
              <div className="stack" style={{ gap: 8 }}>
                {l.modes.map((m, k) => (
                  <div key={m.mode} className="moderow">
                    <label className="check"><input type="checkbox" checked={m.on} onChange={(e) => setMode(i, k, { on: e.target.checked })} /> {MODE_LABEL[m.mode]}</label>
                    <input className="input" disabled={!m.on} value={m.delay_label} onChange={(e) => setMode(i, k, { delay_label: e.target.value })} aria-label={`Délai ${MODE_LABEL[m.mode]}`} />
                    <input className="input" style={{ width: 140 }} disabled={!m.on} type="number" min={0} inputMode="numeric" placeholder={`Prix / ${m.mode === "bateau" ? "m³" : "kg"}`} value={m.price} onChange={(e) => setMode(i, k, { price: e.target.value })} aria-label={`Prix ${MODE_LABEL[m.mode]}`} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <span className="small muted">Le gérant pourra changer ses prix et délais, mais pas ajouter de ligne : c'est vous qui les créez.</span>
        </section>

        <ErrorBox error={act.error} />
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Link to="/admin" className="btn ghost">Annuler</Link>
          <button className="btn orange" disabled={act.busy}>{act.busy ? "Création…" : "Créer le transitaire"}</button>
        </div>
      </form>
    </AdminShell>
  );
}
