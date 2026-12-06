import { useState, type FormEvent } from "react";
import { saRecordPayment, subPayments, tenantOverview } from "../../lib/api";
import { dateFr, dayFr, money, num, PLANS, showPhone, SUB_METHOD, waLink } from "../../lib/format";
import type { Period, Plan, TenantOverview } from "../../lib/types";
import { ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from "../../ui";
import AdminShell from "./Shell";

const today = () => new Date().toISOString().slice(0, 10);
const daysTo = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(today() + "T00:00:00").getTime()) / 864e5);
const priceOf = (plan: Plan, period: Period) => (PLANS[plan].month == null ? null : period === "an" ? PLANS[plan].month! * 10 : PLANS[plan].month!);

/** Abonnements : qui doit payer, relance WhatsApp, et enregistrement des paiements reçus. */
export default function AdminSubscriptions() {
  const data = useLoad(async () => {
    const [tenants, pays] = await Promise.all([tenantOverview(), subPayments()]);
    return { tenants, pays };
  });
  const [pay, setPay] = useState<TenantOverview | null>(null);
  const tenants = [...(data.data?.tenants ?? [])].sort((a, b) => (a.paid_until ?? "9999").localeCompare(b.paid_until ?? "9999"));
  const pays = data.data?.pays ?? [];
  const late = tenants.filter((t) => t.paid_until && daysTo(t.paid_until) < 0);
  const soon = tenants.filter((t) => t.paid_until && daysTo(t.paid_until) >= 0 && daysTo(t.paid_until) <= 15);
  const monthStart = today().slice(0, 8) + "01";
  const received = pays.filter((p) => p.status === "paye" && (p.paid_at ?? p.created_at).slice(0, 10) >= monthStart).reduce((s, p) => s + Number(p.amount), 0);
  const nameOf = (id: string) => tenants.find((t) => t.id === id)?.name ?? "—";

  const remind = (t: TenantOverview) => {
    const d = t.paid_until ? daysTo(t.paid_until) : 0;
    const price = priceOf(t.plan, t.period);
    return waLink(t.manager_phone ?? "", `Bonjour ${t.manager_name?.split(" ")[0] ?? ""}, ${d < 0 ? `votre abonnement Mon Colis Mali a expiré le ${dateFr(t.paid_until)}` : `votre abonnement Mon Colis Mali se termine le ${dateFr(t.paid_until)}`}. Formule ${PLANS[t.plan].label}${price ? ` : ${money(price).replace(" F", " FCFA")} ${t.period === "an" ? "par an" : "par mois"}` : ""}. Merci de renouveler pour que vos clients continuent à vous trouver. Mon Colis Mali`);
  };

  return (
    <AdminShell>
      <PageHead title="Abonnements" sub="Qui doit payer, les relances et les paiements reçus" />
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : (
        <>
          <div className="stats4">
            <div className="stat"><span>En retard de paiement</span><b style={late.length ? { color: "var(--red)" } : undefined}>{late.length}</b></div>
            <div className="stat"><span>À renouveler sous 15 jours</span><b style={soon.length ? { color: "var(--amber)" } : undefined}>{soon.length}</b></div>
            <div className="stat"><span>Suspendus</span><b>{tenants.filter((t) => t.status === "suspendu").length}</b></div>
            <div className="stat dark"><span>Reçu ce mois</span><b>{money(received).replace(" F", " FCFA")}</b><small>paiements enregistrés</small></div>
          </div>

          <div className="card tablecard">
            <div className="tc-head"><b>Tous les abonnements</b></div>
            <div className="scroll-x">
              <table className="tbl cards">
                <thead><tr><th>TRANSITAIRE</th><th>FORMULE</th><th>PAYÉ JUSQU'AU</th><th>GÉRANT</th><th></th></tr></thead>
                <tbody>{tenants.map((t) => {
                  const d = t.paid_until ? daysTo(t.paid_until) : null;
                  const price = priceOf(t.plan, t.period);
                  return (
                    <tr key={t.id}>
                      <td className="full"><b>{t.name}</b>{t.status === "suspendu" && <span className="pill red" style={{ marginLeft: 6 }}>Suspendu</span>}</td>
                      <td data-l="FORMULE">{PLANS[t.plan].label} · {t.period === "an" ? "annuel" : "mensuel"}<br /><span className="small muted">{price ? money(price) : "sur devis"}</span></td>
                      <td data-l="PAYÉ JUSQU'AU">{t.paid_until ? dateFr(t.paid_until) : "—"}<br />
                        {d == null ? null : d < 0 ? <span className="small" style={{ color: "var(--red)", fontWeight: 700 }}>{-d} jour{-d > 1 ? "s" : ""} de retard</span>
                          : d <= 15 ? <span className="small" style={{ color: "var(--amber)", fontWeight: 700 }}>dans {d} jour{d > 1 ? "s" : ""}</span> : <span className="small muted">à jour</span>}</td>
                      <td data-l="GÉRANT">{t.manager_name ?? "—"}{t.manager_phone && <><br /><span className="small muted">{showPhone(t.manager_phone)}</span></>}</td>
                      <td className="act"><div className="row wrap" style={{ gap: 6, justifyContent: "flex-end" }}>
                        {t.manager_phone && d != null && d <= 15 && <a className="btn sm green" target="_blank" rel="noreferrer" href={remind(t)}>Relancer</a>}
                        <button type="button" className="btn sm" onClick={() => setPay(t)}>Paiement reçu</button>
                      </div></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </div>

          <div className="card tablecard">
            <div className="tc-head"><b>Paiements enregistrés</b></div>
            {!pays.length ? <div className="empty">Aucun paiement enregistré.</div> : (
              <div className="scroll-x">
                <table className="tbl cards">
                  <thead><tr><th>DATE</th><th>TRANSITAIRE</th><th>FORMULE</th><th>MONTANT</th><th>MOYEN</th></tr></thead>
                  <tbody>{pays.map((p) => (
                    <tr key={p.id}>
                      <td className="full">{dayFr(p.paid_at ?? p.created_at)}</td>
                      <td data-l="TRANSITAIRE"><b>{nameOf(p.tenant_id)}</b></td>
                      <td data-l="FORMULE">{PLANS[p.plan].label} · {p.period === "an" ? "1 an" : "1 mois"}</td>
                      <td data-l="MONTANT">{money(Number(p.amount))}</td>
                      <td data-l="MOYEN">{SUB_METHOD[p.provider] ?? p.provider}{p.provider_ref ? <span className="small muted"> · {p.provider_ref}</span> : null}{p.status !== "paye" && <span className="pill amber" style={{ marginLeft: 6 }}>{p.status === "echoue" ? "échoué" : "en attente"}</span>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {pay && <PaymentForm t={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); data.reload(); }} />}
    </AdminShell>
  );
}

function PaymentForm({ t, onClose, onDone }: { t: TenantOverview; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<Plan>(t.plan);
  const [period, setPeriod] = useState<Period>(t.period);
  const [amount, setAmount] = useState(String(priceOf(t.plan, t.period) ?? ""));
  const [method, setMethod] = useState("orange_money");
  const [ref, setRef] = useState("");
  const act = useAction();
  const change = (p: Plan, per: Period) => { setPlan(p); setPeriod(per); const v = priceOf(p, per); if (v != null) setAmount(String(v)); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      const a = num(amount);
      if (a == null || a <= 0) throw new Error("Indiquez le montant reçu.");
      const until = await saRecordPayment(t.id, plan, period, a, method, ref);
      toast(`Paiement enregistré : ${t.name} payé jusqu'au ${dateFr(until)}`);
      onDone();
    });
  };
  return (
    <Modal title={`Paiement reçu · ${t.name}`} onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 150px" }}>Formule<select value={plan} onChange={(e) => change(e.target.value as Plan, period)}>
            {(["essentiel", "pro", "entreprise"] as Plan[]).map((p) => <option key={p} value={p}>{PLANS[p].label}</option>)}</select></label>
          <label className="field" style={{ flex: "1 1 150px" }}>Durée<select value={period} onChange={(e) => change(plan, e.target.value as Period)}>
            <option value="mois">1 mois</option><option value="an">1 an</option></select></label>
        </div>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 150px" }}>Montant reçu (FCFA)<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="field" style={{ flex: "1 1 150px" }}>Reçu par<select value={method} onChange={(e) => setMethod(e.target.value)}>
            {["orange_money", "moov_money", "wave", "especes", "virement", "autre"].map((x) => <option key={x} value={x}>{SUB_METHOD[x]}</option>)}</select></label>
        </div>
        <label className="field">Référence de la transaction (facultatif)<input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Ex. : n° de transaction Orange Money" maxLength={80} /></label>
        <span className="small muted">L'abonnement est prolongé de {period === "an" ? "1 an" : "1 mois"} à partir de {t.paid_until && t.paid_until > today() ? `sa fin actuelle (${dateFr(t.paid_until)})` : "aujourd'hui"}, et l'espace est réactivé s'il était suspendu. Le transitaire voit ce paiement dans « Mon abonnement ».</span>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Enregistrement…" : "Enregistrer le paiement"}</button>
      </form>
    </Modal>
  );
}
