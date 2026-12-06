import { useState } from "react";
import { Link } from "react-router-dom";
import { tenantClientCount, tenantSubscription } from "../../lib/api";
import { lineLabel, PLANS, todayFr } from "../../lib/format";
import { ErrorBox, Loading, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

/**
 * Tableau de bord (maquettes « tr-dashboard » et « b-tr-dashboard »).
 * Les colis, envois et réclamations arrivent à l'étape 2 : pour l'instant les compteurs sont à zéro.
 */
export default function TrDashboard() {
  const { m, isManager, lines } = useTr();
  const toast = useToast();
  const [tab, setTab] = useState<string>("all");
  const data = useLoad(async () => {
    const [clients, sub] = await Promise.all([tenantClientCount(m.tenant_id), tenantSubscription(m.tenant_id)]);
    return { clients, sub };
  }, [m.tenant_id]);

  const active = (lines ?? []).filter((l) => l.active);
  const origins = [...new Set(active.map((l) => l.origin_country))];
  const warehouses = active.filter((l) => tab === "all" || l.origin_country === tab).map((l) => `${l.origin_city} 0`).join(" · ");
  const soon = () => toast("Cette fonction arrive à la prochaine étape.");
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
                <tbody><tr><td colSpan={6} className="dempty">AUCUN ENVOI POUR L'INSTANT</td></tr></tbody>
              </table>
            </div>
          </div>
          <div className="stack" style={{ flex: "1 1 280px", minWidth: 0 }}>
            <div className="tick">
              <div className="tl"><span className="tlab">À REMETTRE À {(m.tenant.city || "Bamako").toUpperCase()}</span><b>0</b></div>
              <div className="tr orange"><span>À ENCAISSER</span><b className="mono">0 F</b></div>
            </div>
            <div className="tick">
              <div className="tl"><span className="tlab">DANS LES ENTREPÔTS</span><b>0</b></div>
              <div className="tr navy mono">{active.map((l) => <span key={l.id}>{l.origin_city.slice(0, 3).toUpperCase()} 0</span>)}</div>
            </div>
            <div className="card" style={{ gap: 10, padding: "14px 16px" }}>
              <span className="tlab">AU COMPTOIR</span>
              <button type="button" className="btn orange" onClick={soon}>Enregistrer un colis</button>
              <button type="button" className="btn" onClick={soon}>Remettre un colis (code)</button>
              <div className="row between small" style={{ color: "var(--red)", fontSize: 14 }}><span>Réclamations</span><b>0</b></div>
              <div className="row between" style={{ fontSize: 14 }}><span>Regroupements</span><b>0</b></div>
              <div className="row between" style={{ fontSize: 14, color: "var(--amber)" }}><span>Colis non identifiés</span><b>0</b></div>
            </div>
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
          <button type="button" className="btn ghost" onClick={soon}>Exporter (Excel)</button>
          <button type="button" className="btn orange" onClick={soon}>Enregistrer un colis</button>
        </div>
      </div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {limitBanner}

      {origins.length > 1 && (
        <div className="chips" role="tablist" aria-label="Lignes">
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>Toutes les lignes</button>
          {origins.map((o) => <button key={o} type="button" role="tab" aria-selected={tab === o} onClick={() => setTab(o)}>{lineLabel(o)}</button>)}
        </div>
      )}

      <div className="stats4">
        <div className="stat"><span>Dans les entrepôts</span><b>0 colis</b><small>{warehouses || "—"}</small></div>
        <div className="stat"><span>En route</span><b>0 envoi</b><small>Aucun envoi en cours</small></div>
        <div className="stat"><span>Arrivés, à remettre</span><b>0 colis</b><small>{m.tenant.pickup_address || m.tenant.city || "—"}</small></div>
        <div className="stat dark"><span>À encaisser au retrait</span><b>0 FCFA</b><small>sur 0 colis</small></div>
      </div>

      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <div className="card tablecard" style={{ flex: "2 1 520px" }}>
          <div className="tc-head"><b>Derniers colis enregistrés</b></div>
          <div style={{ overflowX: "auto" }}>
            <table className="tbl">
              <thead><tr><th>N°</th><th>CLIENT</th><th>LIGNE</th><th>POIDS</th><th>STATUT</th></tr></thead>
              <tbody><tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: "28px 14px" }}>Aucun colis enregistré pour l'instant.</td></tr></tbody>
            </table>
          </div>
        </div>
        <div className="stack" style={{ flex: "1 1 280px", minWidth: 0, gap: 16 }}>
          <div className="card" style={{ gap: 10, padding: 18 }}>
            <b style={{ fontSize: 16 }}>Prochains départs</b>
            <span className="small muted">Aucun départ annoncé.</span>
            <button type="button" className="btn ghost" onClick={soon}>Annoncer un départ aux clients</button>
          </div>
          <div className="card" style={{ gap: 10, padding: 18 }}>
            <b style={{ fontSize: 16 }}>À traiter</b>
            <div className="row between" style={{ fontSize: 14, color: "var(--red)" }}><span>Réclamations ouvertes</span><b>0</b></div>
            <div className="row between" style={{ fontSize: 14, color: "var(--primary)" }}><span>Demandes de regroupement</span><b>0</b></div>
          </div>
        </div>
      </div>
    </>
  );
}
