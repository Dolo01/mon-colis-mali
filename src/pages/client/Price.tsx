import { useState } from "react";
import { myClientTenants } from "../../lib/api";
import { lineLabel, MODE_LABEL, money, num, priceFor, volumeM3 } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Mode } from "../../lib/types";
import { CHead, ClientShell, ErrorBox, Loading, useLoad } from "../../ui";

/** Calculer un prix : tarifs de chaque transitaire, par ligne et par mode. */
export default function ClientPrice() {
  const { me } = useSession();
  const mine = useLoad(myClientTenants);
  const opts = (mine.data ?? []).flatMap((t) => t.lines.filter((l) => l.active).map((l) => ({ t, l })));
  const [key, setKey] = useState("");
  const cur = opts.find((o) => o.l.id === key) ?? opts[0];
  const modes = (cur?.l.line_modes ?? []).filter((x) => x.active);
  const [mode, setMode] = useState<Mode | "">("");
  const lm = modes.find((x) => x.mode === mode) ?? modes[0];
  const [weight, setWeight] = useState("");
  const [dims, setDims] = useState("");
  const [cartons, setCartons] = useState("1");
  const w = num(weight);
  const vol = volumeM3(dims, Math.max(1, Math.round(num(cartons) ?? 1)));
  const price = lm ? priceFor(lm.price, lm.unit, w, vol) : null;
  const byM3 = lm?.unit === "m3";

  return (
    <ClientShell>
      <CHead title="Calculer un prix" name={me!.profile.full_name} sub="Une estimation avec les tarifs de vos transitaires. Le prix exact est fixé à la pesée, à l'entrepôt." />
      <div className="cbody">
        <ErrorBox error={mine.error} onRetry={mine.reload} />
        {mine.loading && !mine.data ? <Loading /> : !opts.length ? (
          <div className="card"><b>Ajoutez d'abord un transitaire</b><span className="muted">Ses tarifs apparaîtront ici.</span></div>
        ) : (
          <div className="card ccard">
            <label className="field">Transitaire et ligne
              <select value={cur?.l.id} onChange={(e) => { setKey(e.target.value); setMode(""); }}>
                {opts.map((o) => <option key={o.l.id} value={o.l.id}>{o.t.name} · {lineLabel(o.l.origin_country)}</option>)}
              </select></label>
            <div className="stack" style={{ gap: 8 }}>
              <b style={{ fontSize: 14 }}>Mode d'envoi</b>
              {modes.map((x) => (
                <label key={x.id} className={"pick" + (lm?.id === x.id ? " on" : "")}>
                  <input type="radio" name="mode" checked={lm?.id === x.id} onChange={() => setMode(x.mode)} />
                  <span className="grow"><b>{MODE_LABEL[x.mode]}</b> <span className="small muted">· {x.delay_label}</span></span>
                  <b className="small">{x.price != null ? `${money(x.price)} / ${x.unit === "m3" ? "m³" : "kg"}` : "prix sur demande"}</b>
                </label>
              ))}
            </div>
            {byM3 ? (
              <div className="row wrap" style={{ gap: 12 }}>
                <label className="field" style={{ flex: "2 1 180px" }}>Dimensions d'un carton (cm)<input value={dims} onChange={(e) => setDims(e.target.value)} placeholder="60 × 40 × 40" /></label>
                <label className="field" style={{ flex: "1 1 90px" }}>Cartons<input inputMode="numeric" value={cartons} onChange={(e) => setCartons(e.target.value)} /></label>
              </div>
            ) : (
              <label className="field">Poids (kg)<input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="2,5" /></label>
            )}
            <div className="codecard" style={{ borderColor: "var(--primary)" }}>
              <div><small>ESTIMATION</small><b className="amt" style={{ color: "var(--ink)" }}>{price != null ? money(price).replace(" F", " FCFA") : "—"}</b></div>
              <div style={{ textAlign: "right" }}><small>DÉLAI</small><b style={{ fontSize: 14 }}>{lm?.delay_label ?? "—"}</b></div>
            </div>
            {byM3 && vol != null && <span className="small muted">Volume : {String(vol).replace(".", ",")} m³</span>}
            {lm?.price == null && <span className="small muted">Ce transitaire n'a pas encore mis de prix pour ce mode : demandez-lui.</span>}
          </div>
        )}
      </div>
    </ClientShell>
  );
}
