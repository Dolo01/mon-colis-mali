import { useState } from "react";
import { subPayments, tenantClientCount, tenantSubscription } from "../../lib/api";
import { dateFr, dayFr, money, PLANS, SUB_METHOD } from "../../lib/format";
import type { Period, Plan } from "../../lib/types";
import { ErrorBox, Loading, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

const PAY = ["Orange Money", "Moov Money", "Wave", "Carte bancaire"];

/** Mon abonnement (maquette « tr-abonnement »). Le paiement GeniusPay sera branché plus tard. */
export default function TrSubscription() {
  const { m } = useTr();
  const toast = useToast();
  const data = useLoad(async () => {
    const [sub, clients, pays] = await Promise.all([tenantSubscription(m.tenant_id), tenantClientCount(m.tenant_id), subPayments(m.tenant_id)]);
    return { sub, clients, pays };
  }, [m.tenant_id]);
  const sub = data.data?.sub;
  const [period, setPeriod] = useState<Period>("an");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [pay, setPay] = useState(PAY[0]);

  if (data.loading && !data.data) return <Loading />;
  const cur = sub ? PLANS[sub.plan] : null;
  const clients = data.data?.clients ?? 0;
  const limit = sub?.client_limit ?? null;
  const pct = limit ? Math.min(100, Math.round((clients / limit) * 100)) : 0;
  const nextPlan: Plan | null = sub?.plan === "essentiel" ? "pro" : sub?.plan === "pro" ? "entreprise" : null;
  const chosen: Plan = plan ?? nextPlan ?? sub?.plan ?? "essentiel";
  const price = (p: Plan) => (PLANS[p].month == null ? null : period === "an" ? PLANS[p].month! * 10 : PLANS[p].month!);
  const until = new Date(); until.setMonth(until.getMonth() + (period === "an" ? 12 : 1));

  return (
    <div className="stack" style={{ gap: 20, maxWidth: 1060 }}>
      <div><span className="small muted">{cur ? `Formule actuelle : ${cur.label}${cur.month ? ` · ${money(cur.month)} / mois` : ""}` : "Aucune formule"}</span>
        <h1 style={{ marginTop: 4 }}>Mon abonnement</h1></div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {sub?.status === "suspendu" && <div className="err">Votre espace est suspendu. Contactez Mon Colis Mali.</div>}

      {limit != null && (
        <div className="usage">
          <div className="grow stack" style={{ gap: 8, minWidth: 260 }}>
            <b style={{ fontSize: 15 }}>Vous avez {clients} client{clients > 1 ? "s" : ""} sur {limit}.</b>
            <div className="bar"><i style={{ width: pct + "%" }} /></div>
            <span className="small">À {limit}, les nouveaux clients ne pourront plus vous choisir. Vos clients actuels ne sont pas touchés.</span>
          </div>
          {nextPlan && <a href="#payer" className="btn dark" onClick={() => setPlan(nextPlan)}>Passer à {PLANS[nextPlan].label}</a>}
        </div>
      )}

      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <section id="payer" className="card" style={{ flex: "2 1 520px", padding: 22, gap: 16 }}>
          <div className="row between wrap">
            <h2>Choisir et payer</h2>
            <div className="seg" role="tablist" aria-label="Durée">
              <button type="button" role="tab" aria-selected={period === "mois"} onClick={() => setPeriod("mois")}>Par mois</button>
              <button type="button" role="tab" aria-selected={period === "an"} onClick={() => setPeriod("an")}>Par an · 2 mois offerts</button>
            </div>
          </div>
          <div className="plans3" role="radiogroup">
            {(["essentiel", "pro", "entreprise"] as Plan[]).map((p) => (
              <label key={p} className={"pick top" + (chosen === p ? " on" : "")}>
                <input type="radio" name="plan" checked={chosen === p} onChange={() => setPlan(p)} />
                <span className="stack" style={{ gap: 3 }}><b>{PLANS[p].label}</b>
                  <b className="pprice">{price(p) == null ? "Sur devis" : money(price(p))}</b>
                  <span className="small muted">{PLANS[p].limit ? `${period === "an" ? "par an" : "par mois"} · ${PLANS[p].limit} clients` : "plusieurs agents"}</span></span>
              </label>
            ))}
          </div>

          <div className="stack" style={{ gap: 10, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            <b style={{ fontSize: 15 }}>Payer avec</b>
            <div className="row wrap">
              {PAY.map((x) => <button key={x} type="button" className={"btn ghost" + (pay === x ? " sel" : "")} aria-pressed={pay === x} onClick={() => setPay(x)}>{x}</button>)}
            </div>
            <span className="small muted">Paiement sécurisé par GeniusPay. Les moyens affichés dépendront de ce que GeniusPay propose au Mali.</span>
          </div>

          <div className="paybar">
            <span>{PLANS[chosen].label} · {period === "an" ? "1 an" : "1 mois"}{price(chosen) != null ? ` · valable jusqu'au ${dateFr(until.toISOString().slice(0, 10))}` : ""}</span>
            <button type="button" className="btn orange" onClick={() => toast(price(chosen) == null
              ? "Pour la formule Entreprise, contactez Mon Colis Mali."
              : "Le paiement en ligne GeniusPay arrive bientôt. En attendant, contactez Mon Colis Mali.")}>
              {price(chosen) == null ? "Demander un devis" : `Payer ${money(price(chosen))}`}</button>
          </div>
        </section>

        <section className="card tablecard" style={{ flex: "1 1 300px" }}>
          <div className="tc-head"><h2>Mes paiements</h2></div>
          <table className="tbl">
            <thead><tr><th>DATE</th><th>FORMULE</th><th>MONTANT</th></tr></thead>
            <tbody>{!data.data?.pays.length ? <tr><td colSpan={3} className="muted" style={{ textAlign: "center", padding: "20px 14px" }}>Aucun paiement enregistré pour l'instant.</td></tr>
              : data.data.pays.filter((p) => p.status === "paye").map((p) => (
                <tr key={p.id}><td>{dayFr(p.paid_at ?? p.created_at)}</td><td>{PLANS[p.plan].label} · {p.period === "an" ? "1 an" : "1 mois"}<br /><span className="small muted">{SUB_METHOD[p.provider] ?? p.provider}</span></td><td>{money(Number(p.amount))}</td></tr>
              ))}</tbody>
          </table>
          <span className="small muted" style={{ padding: "14px 18px" }}>
            {sub?.paid_until ? `Votre abonnement est payé jusqu'au ${dateFr(sub.paid_until)}. ` : ""}Un paiement fait à Mon Colis Mali (Orange Money, Wave, espèces…) apparaît ici dès qu'il est enregistré.</span>
        </section>
      </div>
    </div>
  );
}
