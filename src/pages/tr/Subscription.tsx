import { tenantClientCount, tenantSubscription } from "../../lib/api";
import { dateFr, PLANS } from "../../lib/format";
import { ErrorBox, Loading, PageHead, useLoad } from "../../ui";
import { useTr } from "./Layout";

export default function TrSubscription() {
  const { m } = useTr();
  const data = useLoad(async () => {
    const [sub, clients] = await Promise.all([tenantSubscription(m.tenant_id), tenantClientCount(m.tenant_id)]);
    return { sub, clients };
  }, [m.tenant_id]);
  const sub = data.data?.sub;
  const late = sub?.paid_until && sub.paid_until < new Date().toISOString().slice(0, 10);
  const full = sub?.client_limit != null && (data.data?.clients ?? 0) >= sub.client_limit;

  return (
    <>
      <PageHead title="Mon abonnement" sub={m.tenant.name} />
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : sub && (
        <div className="grid2">
          <section className="card">
            <span className="eyebrow">Formule actuelle</span>
            <div className="row between wrap"><b style={{ fontSize: 24 }}>{PLANS[sub.plan].label}</b>
              {sub.status === "suspendu" ? <span className="pill red">Suspendu</span> : late ? <span className="pill amber">Paiement en retard</span> : <span className="pill green">Actif</span>}</div>
            <div className="row between"><span className="muted">Clients</span><b>{data.data!.clients} / {sub.client_limit ?? "illimité"}</b></div>
            <div className="row between"><span className="muted">Payé jusqu'au</span><b>{dateFr(sub.paid_until)}</b></div>
            <div className="row between"><span className="muted">Paiement</span><b>{sub.period === "an" ? "À l'année" : "Au mois"}</b></div>
            {full && <div className="note">Vous avez atteint votre limite de clients : les nouveaux clients ne peuvent plus vous choisir. Passez à la formule suivante pour continuer à grandir.</div>}
          </section>
          <section className="card">
            <h2>Les formules</h2>
            {(["essentiel", "pro", "entreprise"] as const).map((p) => (
              <div key={p} className={"pick" + (sub.plan === p ? " on" : "")} style={{ cursor: "default" }}>
                <span className="grow"><b>{PLANS[p].label}</b><span className="small muted" style={{ display: "block" }}>
                  {PLANS[p].month ? `${new Intl.NumberFormat("fr-FR").format(PLANS[p].month!)} F / mois · jusqu'à ${PLANS[p].limit} clients` : "Plusieurs agents, clients illimités · prix à discuter"}</span></span>
              </div>
            ))}
            <p className="small muted" style={{ margin: 0 }}>Le paiement en ligne de l'abonnement arrive bientôt. En attendant, contactez Mon Colis Mali pour renouveler ou changer de formule.</p>
          </section>
        </div>
      )}
    </>
  );
}
