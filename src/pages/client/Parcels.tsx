import { useState } from "react";
import { Link } from "react-router-dom";
import { myAnnouncements, myClientTenants, myDeclarations, myGroups, myParcels, requestGrouping, type ClientParcel } from "../../lib/api";
import { dayFr, GROUP_PILL, GROUP_STATUS, iata, kg, lineLabel, MODE_LABEL, money } from "../../lib/format";
import type { GroupRequest } from "../../lib/types";
import { useSession } from "../../lib/session";
import { CHead, ClientShell, ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";
import { StatusPill } from "../../ui-parcel";

const PLANE = "M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z";
const title = (p: ClientParcel) => p.description || `Colis n° ${p.number}`;

/** Mes colis (maquettes « client-colis » et « b-client-colis »). */
export default function ClientParcels() {
  const { me } = useSession();
  const billet = me!.profile.ui_style === "billet";
  const data = useLoad(async () => {
    const [parcels, tenants, decls, anns, groups] = await Promise.all([myParcels(), myClientTenants(), myDeclarations(), myAnnouncements(), myGroups()]);
    return { parcels, tenants, decls, anns, groups };
  });
  const parcels = data.data?.parcels ?? [];
  const nT = new Set(parcels.map((p) => p.tenant_id)).size || data.data?.tenants.length || 0;
  const live = parcels.filter((p) => p.status !== "remis");
  const sub = `${live.length} colis en cours chez ${nT} transitaire${nT > 1 ? "s" : ""}`;

  // groupes « à l'entrepôt » par transitaire + ligne
  const stock = new Map<string, ClientParcel[]>();
  for (const p of live.filter((x) => x.status === "entrepot")) {
    const k = `${p.tenant?.name ?? ""} · ${p.line ? lineLabel(p.line.origin_country) : ""}`;
    stock.set(k, [...(stock.get(k) ?? []), p]);
  }
  const moving = live.filter((p) => p.status !== "entrepot");
  const done = parcels.filter((p) => p.status === "remis").slice(0, 10);
  const decls = data.data?.decls ?? [];
  const groups = data.data?.groups ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const anns = (data.data?.anns ?? []).filter((a) => !a.departs_on || a.departs_on >= today).slice(0, 3);
  const annBox = anns.map((a) => <div key={a.id} className="note"><b>{a.tenant?.name} annonce :</b> {a.body}</div>);
  const tName = (id: string) => data.data?.tenants.find((t) => t.id === id)?.name ?? "";

  const empty = !parcels.length && !decls.length && (
    <div className="card">
      <b>Aucun colis pour l'instant</b>
      <span className="muted">Commandez avec votre adresse de livraison : chaque colis reçu par votre transitaire apparaîtra ici, avec son suivi.</span>
      <Link to="/c/adresses" className="btn">Mes adresses de livraison</Link>
    </div>
  );

  return (
    <ClientShell>
      <CHead title={billet ? "Mes billets colis" : "Mes colis"} name={me!.profile.full_name} sub={sub} />
      <div className="cbody">
        <ErrorBox error={data.error} onRetry={data.reload} />
        {data.loading && !data.data ? <Loading /> : billet ? (
          <>
            {annBox}
            {empty}
            {[...moving, ...[...stock.values()].flat(), ...done].map((p) => <Ticket key={p.id} p={p} />)}
            {[...stock.entries()].filter(([, list]) => list.length > 1).map(([k, list]) => <GroupBox key={k} label={k} list={list} groups={groups} billet onDone={data.reload} />)}
            {decls.length > 0 && <Decls />}
          </>
        ) : (
          <>
            {annBox}
            {empty}
            {[...stock.entries()].map(([k, list]) => (
              <section key={k} className="stack" style={{ gap: 8 }}>
                <span className="glabel">À L'ENTREPÔT · {k.toUpperCase()}</span>
                {list.length > 1 ? <GroupBox label={k} list={list} groups={groups} onDone={data.reload} />
                  : list.map((p) => <Row key={p.id} p={p} meta={`N° ${p.number} · ${kg(p.weight_kg)} · reçu le ${dayFr(p.received_at)}`} />)}
              </section>
            ))}
            {moving.length > 0 && (
              <section className="stack" style={{ gap: 8 }}>
                <span className="glabel">EN ROUTE OU ARRIVÉS</span>
                {moving.map((p) => <Row key={p.id} p={p} meta={`N° ${p.number} · ${p.line ? lineLabel(p.line.origin_country) : ""} · ${MODE_LABEL[p.mode].replace("Avion ", "")}`} pill />)}
              </section>
            )}
            {decls.length > 0 && <Decls />}
            {done.length > 0 && (
              <section className="stack" style={{ gap: 8 }}>
                <span className="glabel">RETIRÉS</span>
                {done.map((p) => <Row key={p.id} p={p} meta={`N° ${p.number} · retiré le ${dayFr(p.delivered_at)}`} />)}
              </section>
            )}
          </>
        )}
      </div>
    </ClientShell>
  );

  function Decls() {
    return (
      <section className="stack" style={{ gap: 8 }}>
        <span className="glabel">DÉCLARÉS, PAS ENCORE REÇUS</span>
        {decls.map((d) => (
          <div key={d.id} className="crow"><span className="grow"><b>{d.description || "Colis déclaré"}</b>
            <span className="small muted">{tName(d.tenant_id)} · suivi {d.tracking_no} · {MODE_LABEL[d.mode].replace("Avion ", "")}</span></span></div>
        ))}
      </section>
    );
  }
}

/** Colis à l'entrepôt chez le même transitaire et sur la même ligne : le client peut demander de les regrouper en un carton. */
function GroupBox({ label, list, groups, billet, onDone }: { label: string; list: ClientParcel[]; groups: GroupRequest[]; billet?: boolean; onDone: () => void }) {
  const [pick, setPick] = useState<Set<string>>(() => new Set(list.map((p) => p.id)));
  const act = useAction();
  const toast = useToast();
  const mine = groups.filter((g) => g.parcel_ids.some((id) => list.some((p) => p.id === id)));
  const pending = mine.find((g) => g.status === "demande");
  const last = mine[0];
  const chosen = list.filter((p) => pick.has(p.id));
  const total = Math.round(chosen.reduce((s, p) => s + Number(p.weight_kg ?? 0), 0) * 10) / 10;
  const ask = () => act.run(async () => { await requestGrouping(chosen.map((p) => p.id), ""); toast("Demande envoyée à votre transitaire"); onDone(); });
  const status = last && <span className="small">Regroupement : <span className={"pill " + GROUP_PILL[last.status]}>{GROUP_STATUS[last.status]}</span>{last.reply ? ` · ${last.reply}` : ""}</span>;
  if (billet) {
    return (
      <div className="card" style={{ gap: 10 }}>
        <span className="glabel">{label.toUpperCase()} · {list.length} COLIS À L'ENTREPÔT · {kg(total).toUpperCase()}</span>
        {status}
        <ErrorBox error={act.error} />
        {!pending && <button type="button" className="btn" disabled={act.busy} onClick={ask}>{act.busy ? "Envoi…" : `Regrouper ces ${list.length} colis en un carton`}</button>}
      </div>
    );
  }
  return (
    <>
      {list.map((p) => (
        <label key={p.id} className="crow" style={{ cursor: pending ? "default" : "pointer" }}>
          {!pending && <input type="checkbox" className="cbox" checked={pick.has(p.id)} onChange={(e) => { const s = new Set(pick); e.target.checked ? s.add(p.id) : s.delete(p.id); setPick(s); }} />}
          <span className="grow"><b>{title(p)}</b><span className="small muted">N° {p.number} · {kg(p.weight_kg)} · reçu le {dayFr(p.received_at)}</span></span>
          <Link to={`/c/colis/${p.id}`} className="muted" aria-label="Voir le suivi" style={{ textDecoration: "none", padding: "4px 6px" }}>›</Link>
        </label>
      ))}
      {status}
      <ErrorBox error={act.error} />
      {!pending && <button type="button" className="btn" disabled={act.busy || chosen.length < 2} onClick={ask}>
        {act.busy ? "Envoi…" : chosen.length < 2 ? "Cochez au moins 2 colis à regrouper" : `Regrouper ces ${chosen.length} colis en un carton`}</button>}
    </>
  );
}

function Row({ p, meta, pill }: { p: ClientParcel; meta: string; pill?: boolean }) {
  return (
    <Link to={`/c/colis/${p.id}`} className="crow">
      <span className="grow"><b>{title(p)}</b><span className="small muted">{meta}</span></span>
      {pill && <StatusPill s={p.status} />}
      <span aria-hidden="true" className="muted">›</span>
    </Link>
  );
}

function Ticket({ p }: { p: ClientParcel }) {
  const state = { entrepot: ["À L'ENTREPÔT", "var(--amber)"], en_route: [p.mode === "bateau" ? "EN MER" : "EN VOL", "var(--primary)"], arrive: ["ARRIVÉ", "var(--green)"], remis: ["RETIRÉ", "var(--muted)"] }[p.status];
  const from = iata(p.line?.origin_city); const to = iata(p.line?.destination_city || p.tenant?.city || "Bamako");
  return (
    <Link to={`/c/colis/${p.id}`} className={"ticket" + (p.status === "remis" ? " past" : "")}>
      <div className="tkmain">
        <div className="trow mono"><span>{(p.tenant?.name ?? "").toUpperCase()}</span><b style={{ color: state[1] }}>{state[0]}</b></div>
        <div className="troute">
          <b>{from}</b>
          <span className={"tline" + (p.status !== "entrepot" ? " on" : "")} />
          <svg width="18" height="18" viewBox="0 0 24 24" fill="var(--primary)" aria-hidden="true" style={{ transform: "rotate(90deg)" }}><path d={PLANE} /></svg>
          <span className={"tline" + (p.status === "arrive" || p.status === "remis" ? " on" : "")} />
          <b>{to}</b>
        </div>
        <div className="trow"><span>{p.line?.origin_city}</span><span>{p.line?.destination_city || p.tenant?.city || "Bamako"}</span></div>
        <div className="row mono" style={{ gap: 14, fontSize: 12 }}><span>N° {p.number}</span><span>{kg(p.weight_kg).toUpperCase()}</span><span>{MODE_LABEL[p.mode].replace("Avion ", "").toUpperCase()}</span></div>
      </div>
      {p.status === "arrive" && p.pickup_code ? (
        <div className="tstub orange"><span>CODE</span><b className="mono">{p.pickup_code}</b>{p.amount_due != null && <small>{money(p.amount_due)}</small>}</div>
      ) : p.shipment ? (
        <div className="tstub"><span>ENVOI</span><b className="mono" style={{ fontSize: 14 }}>{p.shipment.code}</b></div>
      ) : (
        <div className="tstub"><span>REÇU</span><b className="mono" style={{ fontSize: 14 }}>{dayFr(p.received_at).toUpperCase()}</b></div>
      )}
    </Link>
  );
}
