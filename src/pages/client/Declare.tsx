import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { declareParcel, myClientTenants } from "../../lib/api";
import { lineLabel, MODE_LABEL } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Mode } from "../../lib/types";
import { CHead, ClientShell, ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";

/** Déclarer un colis (maquette « client-declarer »). Facultatif. */
export default function ClientDeclare() {
  const { me } = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const mine = useLoad(myClientTenants);
  const opts = (mine.data ?? []).flatMap((t) => t.lines.filter((l) => l.active).map((l) => ({ t, l })));
  const [key, setKey] = useState("");
  const cur = opts.find((o) => o.l.id === key) ?? opts[0];
  const modes = (cur?.l.line_modes ?? []).filter((x) => x.active);
  const [mode, setMode] = useState<Mode | "">("");
  const md = (modes.some((x) => x.mode === mode) ? mode : modes[0]?.mode) as Mode | undefined;
  const [tracking, setTracking] = useState("");
  const [desc, setDesc] = useState("");
  const act = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (!cur || !md) throw new Error("Choisissez un transitaire et un mode.");
      if (!tracking.trim()) throw new Error("Indiquez le numéro de suivi du vendeur.");
      await declareParcel({ tenant_id: cur.t.id, client_id: me!.profile.id, line_id: cur.l.id, mode: md, tracking_no: tracking.trim(), description: desc.trim() });
      toast("Colis déclaré : votre transitaire le retrouvera plus vite");
      nav("/c");
    });
  };

  return (
    <ClientShell>
      <CHead title="Déclarer un colis" back={{ to: "/c", label: "Mes colis" }} name={me!.profile.full_name}
        sub="Facultatif : sans déclaration, le colis est quand même enregistré avec votre numéro." />
      <div className="cbody">
        <ErrorBox error={mine.error} onRetry={mine.reload} />
        {mine.loading && !mine.data ? <Loading /> : !opts.length ? (
          <div className="card"><b>Ajoutez d'abord un transitaire</b><span className="muted">Vous pourrez ensuite lui déclarer vos colis.</span></div>
        ) : (
          <form className="card ccard" onSubmit={submit}>
            <label className="field">Transitaire et ligne
              <select value={cur?.l.id} onChange={(e) => { setKey(e.target.value); setMode(""); }}>
                {opts.map((o) => <option key={o.l.id} value={o.l.id}>{o.t.name} · {lineLabel(o.l.origin_country)}</option>)}
              </select></label>
            <label className="field">Numéro de suivi du vendeur<input className="mono" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="YT2348812345678" autoComplete="off" required maxLength={80} /></label>
            <label className="field">Contenu du colis<input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="2 paires de chaussures" maxLength={200} /></label>
            <div className="stack" style={{ gap: 8 }}>
              <b style={{ fontSize: 14 }}>Mode d'envoi</b>
              {modes.map((x) => (
                <label key={x.id} className={"pick" + (md === x.mode ? " on" : "")}>
                  <input type="radio" name="mode" checked={md === x.mode} onChange={() => setMode(x.mode)} />
                  <span className="grow"><b>{MODE_LABEL[x.mode]}</b> <span className="small muted">· {x.delay_label}</span></span>
                </label>
              ))}
              <span className="small muted">Les modes et délais changent selon la ligne choisie.</span>
            </div>
            <ErrorBox error={act.error} />
            <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Un instant…" : "Déclarer le colis"}</button>
          </form>
        )}
      </div>
    </ClientShell>
  );
}
