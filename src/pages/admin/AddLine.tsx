import { useState } from "react";
import { saAddLine } from "../../lib/api";
import { EXTRA_LINE, extraLines, MODE_DEFAULT_DELAY, MODE_LABEL, MODES, money, num, PLANS } from "../../lib/format";
import type { Mode, Plan } from "../../lib/types";
import { ErrorBox, Modal, useAction } from "../../ui";

const PRESETS: Record<string, { city: string; modes: Mode[] }> = {
  Chine: { city: "Guangzhou", modes: ["express", "fret", "bateau"] },
  "Dubaï": { city: "Deira", modes: ["express", "fret"] },
  France: { city: "Paris", modes: ["express", "fret"] },
  Turquie: { city: "Istanbul", modes: ["fret"] },
};
const ARRIVALS = ["Bamako", "Kayes", "Sikasso", "Ségou", "Mopti"];

/** Super admin : ajouter une ligne (ex. Turquie → Mali) à un transitaire déjà créé. */
export function AddLine({ tenantId, name, plan, lines, onClose, onDone }: { tenantId: string; name: string; plan: Plan; lines: number; onClose: () => void; onDone: () => void }) {
  const paid = extraLines(plan, lines + 1) > 0;   // cette ligne dépasse la formule ?
  const [agreed, setAgreed] = useState(false);
  const [country, setCountry] = useState("Turquie");
  const [other, setOther] = useState("");
  const [city, setCity] = useState(PRESETS.Turquie!.city);
  const [dest, setDest] = useState("Bamako");
  const [addr, setAddr] = useState("");
  const [phone, setPhone] = useState("");
  const [modes, setModes] = useState(MODES.map((m) => ({ mode: m, on: PRESETS.Turquie!.modes.includes(m), delay: MODE_DEFAULT_DELAY[m], price: "" })));
  const act = useAction();
  const pickCountry = (c: string) => {
    setCountry(c);
    const p = PRESETS[c]; if (p) { setCity(p.city); setModes(MODES.map((m) => ({ mode: m, on: p.modes.includes(m), delay: MODE_DEFAULT_DELAY[m], price: "" }))); }
  };
  const setMode = (i: number, patch: Partial<(typeof modes)[number]>) => setModes(modes.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = () => act.run(async () => {
    const origin = country === "Autre" ? other.trim() : country;
    if (!origin) throw new Error("Indiquez le pays de départ.");
    if (!city.trim()) throw new Error("Indiquez la ville de l'entrepôt.");
    const on = modes.filter((x) => x.on);
    if (!on.length) throw new Error("Cochez au moins un mode d'envoi.");
    await saAddLine(tenantId, { origin_country: origin, origin_city: city.trim(), destination_city: dest, warehouse_address: addr.trim(), warehouse_phone: phone.trim(),
      modes: on.map((x) => ({ mode: x.mode, delay_label: x.delay.trim(), price: num(x.price) })) });
    onDone();
  });
  return (
    <Modal title={`Nouvelle ligne · ${name}`} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 150px" }}>Départ<select value={country} onChange={(e) => pickCountry(e.target.value)}>
            {Object.keys(PRESETS).map((c) => <option key={c}>{c}</option>)}<option value="Autre">Autre…</option></select></label>
          {country === "Autre" && <label className="field" style={{ flex: "1 1 150px" }}>Pays<input value={other} onChange={(e) => setOther(e.target.value)} /></label>}
          <label className="field" style={{ flex: "1 1 150px" }}>Arrivée<select value={dest} onChange={(e) => setDest(e.target.value)}>
            {ARRIVALS.map((c) => <option key={c} value={c}>Mali ({c})</option>)}</select></label>
        </div>
        <label className="field">Ville de l'entrepôt<input value={city} onChange={(e) => setCity(e.target.value)} /></label>
        <label className="field">Adresse de l'entrepôt (dans la langue du pays)<input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Le transitaire pourra la compléter" /></label>
        <label className="field">Téléphone de l'entrepôt<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <b>Modes d'envoi</b>
        {modes.map((x, i) => (
          <div key={x.mode} className="row wrap" style={{ gap: 8, alignItems: "center" }}>
            <label className="check" style={{ flex: "1 1 130px" }}><input type="checkbox" checked={x.on} onChange={(e) => setMode(i, { on: e.target.checked })} /> {MODE_LABEL[x.mode]}</label>
            <input className="input" style={{ flex: "1 1 110px" }} disabled={!x.on} value={x.delay} onChange={(e) => setMode(i, { delay: e.target.value })} aria-label={`Délai ${MODE_LABEL[x.mode]}`} />
            <span className="priceinput" style={{ flex: "1 1 120px" }}><input disabled={!x.on} type="number" min={0} inputMode="numeric" placeholder="Prix" value={x.price} onChange={(e) => setMode(i, { price: e.target.value })} aria-label={`Tarif ${MODE_LABEL[x.mode]}`} /><span>F / {x.mode === "bateau" ? "m³" : "kg"}</span></span>
          </div>
        ))}
        <div className="lineprice">
          <span>{name} a <b>{lines} ligne{lines > 1 ? "s" : ""}</b> · formule {PLANS[plan].label}{PLANS[plan].lines != null ? ` (${PLANS[plan].lines} incluse${PLANS[plan].lines! > 1 ? "s" : ""})` : ""}.</span>
          {PLANS[plan].lines == null ? <span className="small muted">Formule Entreprise : le prix des lignes est fixé dans le devis.</span>
            : paid ? <><span><b>Cette ligne est payante : + {money(EXTRA_LINE)} / mois</b> ({money(EXTRA_LINE * 10)} à l'année), ajoutés à son prochain paiement.</span>
              <label className="check"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> Le transitaire est d'accord pour payer cette ligne</label></>
            : <span className="small muted">Cette ligne est incluse dans sa formule : pas de supplément.</span>}
        </div>
        <ErrorBox error={act.error} />
        <button type="button" className="btn orange lg" disabled={act.busy || (paid && !agreed)} onClick={save}>{act.busy ? "Ajout…" : "Ajouter la ligne"}</button>
      </div>
    </Modal>
  );
}
