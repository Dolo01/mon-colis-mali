import { Link } from "react-router-dom";
import { myClientTenants, myDeclarations, myParcels, type ClientParcel } from "../../lib/api";
import { dayFr, iata, kg, lineLabel, MODE_LABEL, money } from "../../lib/format";
import { useSession } from "../../lib/session";
import { CHead, ClientShell, ErrorBox, Loading, useLoad } from "../../ui";
import { StatusPill } from "../../ui-parcel";

const PLANE = "M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z";
const title = (p: ClientParcel) => p.description || `Colis n° ${p.number}`;

/** Mes colis (maquettes « client-colis » et « b-client-colis »). */
export default function ClientParcels() {
  const { me } = useSession();
  const billet = me!.profile.ui_style === "billet";
  const data = useLoad(async () => {
    const [parcels, tenants, decls] = await Promise.all([myParcels(), myClientTenants(), myDeclarations()]);
    return { parcels, tenants, decls };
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
            {empty}
            {[...moving, ...[...stock.values()].flat(), ...done].map((p) => <Ticket key={p.id} p={p} />)}
            {decls.length > 0 && <Decls />}
          </>
        ) : (
          <>
            {empty}
            {[...stock.entries()].map(([k, list]) => (
              <section key={k} className="stack" style={{ gap: 8 }}>
                <span className="glabel">À L'ENTREPÔT · {k.toUpperCase()}</span>
                {list.map((p) => <Row key={p.id} p={p} meta={`N° ${p.number} · ${kg(p.weight_kg)} · reçu le ${dayFr(p.received_at)}`} />)}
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
