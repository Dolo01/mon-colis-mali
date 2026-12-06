import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { tenantClaims, tenantClientCount, tenantDeclarations, tenantGroups, tenantParcels, tenantShipments, tenantSubscription } from "../../lib/api";
import { dateFr, iata, kg, lineLabel, MODE_LABEL, money, PLANS, showPhone, todayFr } from "../../lib/format";
import { StatusPill } from "../../ui-parcel";
import { ErrorBox, Loading, useLoad } from "../../ui";
import { useTr } from "./Layout";
import { AnnounceCard, useExport } from "./Announce";

/** Tableau de bord (maquettes « tr-dashboard » et « b-tr-dashboard »). */
export default function TrDashboard() {
  const { m, isManager, lines } = useTr();
  const [tab, setTab] = useState<string>("all");
  const data = useLoad(async () => {
    const [clients, sub, open, recent, ships, decls, claims, groups] = await Promise.all([tenantClientCount(m.tenant_id), tenantSubscription(m.tenant_id),
      tenantParcels(m.tenant_id, { status: ["entrepot", "en_route", "arrive"], limit: 2000 }), tenantParcels(m.tenant_id, { limit: 8 }), tenantShipments(m.tenant_id), tenantDeclarations(m.tenant_id), tenantClaims(m.tenant_id), tenantGroups(m.tenant_id)]);
    return { clients, sub, open, recent, ships, decls, claims, groups };
  }, [m.tenant_id]);

  const nav = useNavigate();
  const active = (lines ?? []).filter((l) => l.active);
  const origins = [...new Set(active.map((l) => l.origin_country))];
  const inTab = (lineId: string) => tab === "all" || (lines ?? []).find((l) => l.id === lineId)?.origin_country === tab;
  const open = (data.data?.open ?? []).filter((p) => inTab(p.line_id));
  const stock = open.filter((p) => p.status === "entrepot");
  const arrived = open.filter((p) => p.status === "arrive");
  const toCollect = arrived.reduce((s, p) => s + Number(p.amount_due ?? 0), 0);
  const unknown = stock.filter((p) => !p.client_phone).length;
  const ships = (data.data?.ships ?? []).filter((x) => inTab(x.line_id));
  const enRoute = ships.filter((x) => x.status === "en_route");
  const countFor = (lineId: string) => stock.filter((p) => p.line_id === lineId).length;
  const warehouses = active.filter((l) => inTab(l.id)).map((l) => `${l.origin_city} ${countFor(l.id)}`).join(" · ");
  const recent = (data.data?.recent ?? []).filter((p) => inTab(p.line_id));
  const lineOf = (id: string) => (lines ?? []).find((l) => l.id === id);
  const shipCount = (id: string) => (data.data?.open ?? []).filter((p) => p.shipment_id === id).length;
  const declared = (data.data?.decls ?? []).filter((d) => inTab(d.line_id)).length;
  const openClaims = (data.data?.claims ?? []).filter((c) => c.status !== "resolue").length;
  const pendingGroups = (data.data?.groups ?? []).filter((g) => g.status === "demande").length;
  const exp = useExport();
  const limit = data.data?.sub?.client_limit ?? null;
  const clients = data.data?.clients ?? 0;
  const nearLimit = limit != null && clients >= Math.floor(limit * 0.8);
  const plan = data.data?.sub ? PLANS[data.data.sub.plan] : null;
  const next = data.data?.sub?.plan === "essentiel" ? PLANS.pro : data.data?.sub?.plan === "pro" ? PLANS.entreprise : null;

  const limitBanner = nearLimit && plan && (
    <div className="limitbar">
      <span><b>{clients} clients sur {limit}</b> avec votre formule {plan.label}.{" "}
        {next ? `Passez à ${next.label}${next.limit ? ` (${next.limit} clients)` : ""} pour continuer à en accueillir.` : ""}</span>
      {isManager && <Link to="abonnement" className="btn dark sm">Voir les formules</Link>}
    </div>
  );

  if (data.loading && !data.data) return <Loading />;

  if (m.tenant.ui_style === "billet") {
    const now = new Date();
    const stamp = now.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }).toUpperCase() + " · " + now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    return (
      <>
        <div className="row between wrap" style={{ alignItems: "flex-end" }}>
          <h1 className="bh1">Tableau des départs</h1>
          <span className="mono small muted">{stamp}</span>
        </div>
        <ErrorBox error={data.error} onRetry={data.reload} />
        {limitBanner}
        <div className="row wrap" style={{ gap: 20, alignItems: "flex-start" }}>
          <div className="dboard" style={{ flex: "3 1 640px" }}>
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead><tr><th>ENVOI</th><th>LIGNE</th><th>MODE</th><th>COLIS</th><th>DÉPART</th><th>STATUT</th></tr></thead>
                <tbody>{!ships.length ? <tr><td colSpan={6} className="dempty">AUCUN ENVOI POUR L'INSTANT</td></tr> : ships.slice(0, 12).map((x) => {
                  const l = lineOf(x.line_id);
                  return (
                    <tr key={x.id} onClick={() => nav("envois")} style={{ cursor: "pointer" }}>
                      <td>{x.code}</td><td>{iata(l?.origin_city)} → {iata(l?.destination_city || m.tenant.city)}</td><td>{MODE_LABEL[x.mode].replace("Avion ", "").toUpperCase()}</td>
                      <td>{x.status === "arrive" ? shipCount(x.id) || "—" : shipCount(x.id)}</td><td>{dateFr(x.departed_on).toUpperCase()}</td>
                      <td className={x.status === "arrive" ? "g" : "o"}>{x.status === "arrive" ? "ARRIVÉ" : x.mode === "bateau" ? "EN MER" : "EN VOL"}</td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          </div>
          <div className="stack" style={{ flex: "1 1 280px", minWidth: 0 }}>
            <div className="tick">
              <div className="tl"><span className="tlab">À REMETTRE À {(m.tenant.city || "Bamako").toUpperCase()}</span><b>{arrived.length}</b></div>
              <div className="tr orange"><span>À ENCAISSER</span><b className="mono">{money(toCollect)}</b></div>
            </div>
            <div className="tick">
              <div className="tl"><span className="tlab">DANS LES ENTREPÔTS</span><b>{stock.length}</b></div>
              <div className="tr navy mono">{active.map((l) => <span key={l.id}>{iata(l.origin_city)} {countFor(l.id)}</span>)}</div>
            </div>
            <div className="card" style={{ gap: 10, padding: "14px 16px" }}>
              <span className="tlab">AU COMPTOIR</span>
              <Link to="colis" className="btn orange">Enregistrer un colis</Link>
              <Link to="remise" className="btn">Remettre un colis (code)</Link>
              <button type="button" className="btn ghost" disabled={exp.busy} onClick={exp.run}>{exp.busy ? "Export…" : "Exporter (Excel)"}</button>
              <Link to="reclamations" className="row between" style={{ color: "var(--red)", fontSize: 14, textDecoration: "none" }}><span>Réclamations</span><b>{openClaims}</b></Link>
              <Link to="reclamations" className="row between" style={{ fontSize: 14, color: "var(--ink)", textDecoration: "none" }}><span>Regroupements</span><b>{pendingGroups}</b></Link>
              <div className="row between" style={{ fontSize: 14, color: "var(--amber)" }}><span>Colis non identifiés</span><b>{unknown}</b></div>
              <Link to="colis" className="row between" style={{ fontSize: 14, color: "var(--primary)", textDecoration: "none" }}><span>Colis déclarés à recevoir</span><b>{declared}</b></Link>
            </div>
            <AnnounceCard billet />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
        <div><span className="small muted">{todayFr()}</span><h1 style={{ marginTop: 4 }}>Tableau de bord</h1></div>
        <div className="row wrap">
          <button type="button" className="btn ghost" disabled={exp.busy} onClick={exp.run}>{exp.busy ? "Export…" : "Exporter (Excel)"}</button>
          <Link to="colis" className="btn orange">Enregistrer un colis</Link>
        </div>
      </div>
      <ErrorBox error={data.error ?? exp.error} onRetry={data.error ? data.reload : undefined} />
      {limitBanner}

      {origins.length > 1 && (
        <div className="chips" role="tablist" aria-label="Lignes">
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>Toutes les lignes</button>
          {origins.map((o) => <button key={o} type="button" role="tab" aria-selected={tab === o} onClick={() => setTab(o)}>{lineLabel(o)}</button>)}
        </div>
      )}

      <div className="stats4">
        <div className="stat"><span>Dans les entrepôts</span><b>{stock.length} colis</b><small>{warehouses || "—"}</small></div>
        <div className="stat"><span>En route</span><b>{enRoute.length} envoi{enRoute.length > 1 ? "s" : ""}</b><small>{enRoute.length ? enRoute.slice(0, 3).map((x) => x.code).join(" · ") : "Aucun envoi en cours"}</small></div>
        <div className="stat"><span>Arrivés, à remettre</span><b>{arrived.length} colis</b><small>{m.tenant.pickup_address || m.tenant.city || "—"}</small></div>
        <div className="stat dark"><span>À encaisser au retrait</span><b>{money(toCollect).replace(" F", " FCFA")}</b><small>sur {arrived.length} colis</small></div>
      </div>
      {unknown > 0 && <div className="note"><b>{unknown} colis non identifié{unknown > 1 ? "s" : ""}</b> à l'entrepôt : sans numéro de téléphone. Ils restent à attribuer.</div>}

      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <div className="card tablecard" style={{ flex: "2 1 520px" }}>
          <div className="tc-head"><b>Derniers colis enregistrés</b></div>
          <div style={{ overflowX: "auto" }}>
            <table className="tbl">
              <thead><tr><th>N°</th><th>CLIENT</th><th>LIGNE</th><th>POIDS</th><th>STATUT</th></tr></thead>
              <tbody>{!recent.length ? <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: "28px 14px" }}>Aucun colis enregistré pour l'instant.</td></tr> : recent.map((p) => (
                <tr key={p.id}><td className="mono">{p.number}</td>
                  <td>{p.client_name || showPhone(p.client_phone) || <span style={{ color: "var(--red)" }}>Non identifié</span>}</td>
                  <td>{lineOf(p.line_id) ? lineLabel(lineOf(p.line_id)!.origin_country) : ""}</td><td>{kg(p.weight_kg)}</td><td><StatusPill s={p.status} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        <div className="stack" style={{ flex: "1 1 280px", minWidth: 0, gap: 16 }}>
          <AnnounceCard />
          <div className="card" style={{ gap: 10, padding: 18 }}>
            <b style={{ fontSize: 16 }}>À traiter</b>
            <Link to="reclamations" className="row between" style={{ fontSize: 14, color: "var(--red)", textDecoration: "none" }}><span>Réclamations ouvertes</span><b>{openClaims}</b></Link>
            <Link to="reclamations" className="row between" style={{ fontSize: 14, color: "var(--primary)", textDecoration: "none" }}><span>Demandes de regroupement</span><b>{pendingGroups}</b></Link>
            <Link to="colis" className="row between" style={{ fontSize: 14, color: "var(--ink)", textDecoration: "none" }}><span>Colis déclarés par les clients, à recevoir</span><b>{declared}</b></Link>
          </div>
        </div>
      </div>
    </>
  );
}
