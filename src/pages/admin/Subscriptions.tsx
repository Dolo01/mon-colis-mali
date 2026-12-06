import { useEffect, useState, type FormEvent } from "react";
import { paySettings, proofUrl, saRecordPayment, saRemind, savePaySettings, saValidatePayment, subPayments, tenantOverview } from "../../lib/api";
import { dateFr, dayFr, extraLines, money, num, PLANS, showPhone, SUB_METHOD, subPrice, waLink } from "../../lib/format";
import type { PaySettings, Period, Plan, SubPayment, TenantOverview } from "../../lib/types";
import { ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from "../../ui";
import AdminShell from "./Shell";

const today = () => new Date().toISOString().slice(0, 10);
const daysTo = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(today() + "T00:00:00").getTime()) / 864e5);
// Lignes : formule + 5 000 F / mois par ligne en plus (même calcul que le serveur).
const priceOf = (plan: Plan, period: Period, lines = 0) => subPrice(plan, period, lines);

/** Abonnements : qui doit payer, relance WhatsApp, et enregistrement des paiements reçus. */
export default function AdminSubscriptions() {
  const data = useLoad(async () => {
    const [tenants, pays, nums] = await Promise.all([tenantOverview(), subPayments(), paySettings()]);
    return { tenants, pays, nums };
  });
  const toast = useToast();
  const [pay, setPay] = useState<TenantOverview | null>(null);
  const tenants = [...(data.data?.tenants ?? [])].sort((a, b) => (a.paid_until ?? "9999").localeCompare(b.paid_until ?? "9999"));
  const pays = data.data?.pays ?? [];
  const late = tenants.filter((t) => t.paid_until && daysTo(t.paid_until) < 0);
  const soon = tenants.filter((t) => t.paid_until && daysTo(t.paid_until) >= 0 && daysTo(t.paid_until) <= 15);
  const monthStart = today().slice(0, 8) + "01";
  const received = pays.filter((p) => p.status === "paye" && (p.paid_at ?? p.created_at).slice(0, 10) >= monthStart).reduce((s, p) => s + Number(p.amount), 0);
  const nameOf = (id: string) => tenants.find((t) => t.id === id)?.name ?? "—";
  const pending = pays.filter((p) => p.status === "en_attente");
  const [numsOpen, setNumsOpen] = useState(false);
  const noNums = !data.data?.nums?.pay_orange && !data.data?.nums?.pay_moov && !data.data?.nums?.pay_wave;

  const remind = (t: TenantOverview) => {
    const d = t.paid_until ? daysTo(t.paid_until) : 0;
    const price = priceOf(t.plan, t.period, t.lines?.length ?? 0);
    return waLink(t.manager_phone ?? "", `Bonjour ${t.manager_name?.split(" ")[0] ?? ""}, ${d < 0 ? `votre abonnement Mon Colis Mali a expiré le ${dateFr(t.paid_until)}` : `votre abonnement Mon Colis Mali se termine le ${dateFr(t.paid_until)}`}. Formule ${PLANS[t.plan].label}${price ? ` : ${money(price).replace(" F", " FCFA")} ${t.period === "an" ? "par an" : "par mois"}` : ""}. Merci de renouveler pour que vos clients continuent à vous trouver. Mon Colis Mali`);
  };

  return (
    <AdminShell>
      <PageHead title="Abonnements" sub="Paiements à valider, qui doit payer, relances" />
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : (
        <>
          {noNums && <div className="err row between wrap" style={{ gap: 10 }}>Les transitaires ne savent pas encore où déposer : indiquez vos numéros Orange Money, Moov ou Wave.
            <button type="button" className="btn sm orange" onClick={() => setNumsOpen(true)}>Indiquer mes numéros</button></div>}

          <div className="card tablecard">
            <div className="tc-head row between wrap"><b>Paiements à valider · {pending.length}</b>
              <button type="button" className="btn sm ghost" onClick={() => setNumsOpen(true)}>Mes numéros de paiement</button></div>
            {!pending.length ? <div className="empty">Aucun paiement en attente. Quand un transitaire envoie la capture de son dépôt, il apparaît ici.</div> : (
              <div className="stack" style={{ gap: 12, padding: 16 }}>
                {pending.map((p) => <PendingCard key={p.id} p={p} name={nameOf(p.tenant_id)} onDone={(ok) => { toast(ok ? `Paiement validé : ${nameOf(p.tenant_id)} est actif` : "Paiement refusé, le transitaire est prévenu"); data.reload(); }} />)}
              </div>
            )}
          </div>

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
                  const price = priceOf(t.plan, t.period, t.lines?.length ?? 0);
                  return (
                    <tr key={t.id}>
                      <td className="full"><b>{t.name}</b>{t.status === "suspendu" && <span className="pill red" style={{ marginLeft: 6 }}>Suspendu</span>}</td>
                      <td data-l="FORMULE">{PLANS[t.plan].label} · {t.period === "an" ? "annuel" : "mensuel"}<br /><span className="small muted">{price ? money(price) : "sur devis"}</span></td>
                      <td data-l="PAYÉ JUSQU'AU">{t.paid_until ? dateFr(t.paid_until) : "—"}<br />
                        {d == null ? null : d < 0 ? <span className="small" style={{ color: "var(--red)", fontWeight: 700 }}>{-d} jour{-d > 1 ? "s" : ""} de retard</span>
                          : d <= 15 ? <span className="small" style={{ color: "var(--amber)", fontWeight: 700 }}>dans {d} jour{d > 1 ? "s" : ""}</span> : <span className="small muted">à jour</span>}</td>
                      <td data-l="GÉRANT">{t.manager_name ?? "—"}{t.manager_phone && <><br /><span className="small muted">{showPhone(t.manager_phone)}</span></>}</td>
                      <td className="act"><div className="row wrap" style={{ gap: 6, justifyContent: "flex-end" }}>
                        {t.manager_phone && d != null && d <= 15 && <a className="btn sm green" target="_blank" rel="noreferrer" href={remind(t)}
                          onClick={() => { saRemind(t.id).then(() => toast(`Relance envoyée à ${t.name} (WhatsApp + dans son espace)`)).catch(() => {}); }}>Relancer</a>}
                        <button type="button" className="btn sm" onClick={() => setPay(t)} title="Paiement reçu en espèces ou en dehors de l'application">Paiement hors appli</button>
                      </div></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </div>

          <div className="card tablecard">
            <div className="tc-head"><b>Historique des paiements</b></div>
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
                      <td data-l="MOYEN">{SUB_METHOD[p.provider] ?? p.provider}{p.provider_ref ? <span className="small muted"> · {p.provider_ref}</span> : null}{p.status !== "paye" && <span className={"pill " + (p.status === "echoue" ? "red" : "amber")} style={{ marginLeft: 6 }}>{p.status === "echoue" ? "refusé" : "en attente"}</span>}
                        {p.payer_phone && <><br /><span className="small muted">depuis le {showPhone(p.payer_phone)}</span></>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {pay && <PaymentForm t={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); data.reload(); }} />}
      {numsOpen && <NumbersForm cur={data.data?.nums ?? null} onClose={() => setNumsOpen(false)} onDone={() => { setNumsOpen(false); toast("Numéros enregistrés"); data.reload(); }} />}
    </AdminShell>
  );
}

function PaymentForm({ t, onClose, onDone }: { t: TenantOverview; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<Plan>(t.plan);
  const [period, setPeriod] = useState<Period>(t.period);
  const [amount, setAmount] = useState(String(priceOf(t.plan, t.period, t.lines?.length ?? 0) ?? ""));
  const [method, setMethod] = useState("orange_money");
  const [ref, setRef] = useState("");
  const act = useAction();
  const change = (p: Plan, per: Period) => { setPlan(p); setPeriod(per); const v = priceOf(p, per, t.lines?.length ?? 0); if (v != null) setAmount(String(v)); };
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
    <Modal title={`Paiement reçu hors appli · ${t.name}`} onClose={onClose}>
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
        {extraLines(plan, t.lines?.length ?? 0) > 0 && <span className="small muted">Montant proposé : {PLANS[plan].label} + {extraLines(plan, t.lines?.length ?? 0)} ligne(s) en plus × {money(5000)} / mois ({t.lines?.length} lignes au total).</span>}
        <label className="field">Référence de la transaction (facultatif)<input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Ex. : n° de transaction Orange Money" maxLength={80} /></label>
        <span className="small muted">L'abonnement est prolongé de {period === "an" ? "1 an" : "1 mois"} à partir de {t.paid_until && t.paid_until > today() ? `sa fin actuelle (${dateFr(t.paid_until)})` : "aujourd'hui"}, et l'espace est réactivé s'il était suspendu. Le transitaire voit ce paiement dans « Mon abonnement ».</span>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Enregistrement…" : "Enregistrer le paiement"}</button>
      </form>
    </Modal>
  );
}

/** Un dépôt envoyé par un transitaire : capture, numéro, montant. Valider active l'abonnement ; refuser demande une raison. */
function PendingCard({ p, name, onDone }: { p: SubPayment; name: string; onDone: (ok: boolean) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [refuse, setRefuse] = useState(false);
  const [why, setWhy] = useState("");
  const act = useAction();
  useEffect(() => { if (p.proof_path) proofUrl(p.proof_path).then(setUrl); }, [p.proof_path]);
  return (
    <div className="paycard">
      <button type="button" className="thumb" onClick={() => url && setBig(true)} aria-label="Agrandir la capture">
        {url ? <img src={url} alt="Capture du dépôt" /> : <span className="small muted" style={{ padding: 8, display: "block" }}>Capture…</span>}
      </button>
      <div className="stack" style={{ gap: 8, minWidth: 0 }}>
        <div className="row between wrap"><b style={{ fontSize: 16 }}>{name}</b><span className="small muted">envoyé le {dayFr(p.created_at)}</span></div>
        <span><b style={{ fontSize: 20 }}>{money(Number(p.amount)).replace(" F", " FCFA")}</b> · {PLANS[p.plan].label} {p.period === "an" ? "1 an" : "1 mois"}</span>
        <span className="small">{SUB_METHOD[p.provider] ?? p.provider} depuis le <b className="mono">{showPhone(p.payer_phone ?? "")}</b>{p.provider_ref ? <> · réf. <span className="mono">{p.provider_ref}</span></> : null}</span>
        <span className="small muted">Vérifiez que l'argent est bien arrivé sur votre compte avant de valider.</span>
        {refuse && <label className="field">Pourquoi refuser ? (le transitaire verra ce message)<input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Ex. : montant pas reçu, capture illisible" maxLength={300} autoFocus /></label>}
        <ErrorBox error={act.error} />
        <div className="row wrap" style={{ gap: 8 }}>
          {!refuse ? <>
            <button type="button" className="btn green" disabled={act.busy} onClick={() => act.run(async () => { await saValidatePayment(p.id, true, ""); onDone(true); })}>{act.busy ? "…" : "Valider le paiement"}</button>
            <button type="button" className="btn ghost" disabled={act.busy} onClick={() => setRefuse(true)}>Refuser</button>
          </> : <>
            <button type="button" className="btn red" disabled={act.busy || why.trim().length < 3} onClick={() => act.run(async () => { await saValidatePayment(p.id, false, why); onDone(false); })}>{act.busy ? "…" : "Confirmer le refus"}</button>
            <button type="button" className="btn ghost" onClick={() => setRefuse(false)}>Annuler</button>
          </>}
        </div>
      </div>
      {big && url && <Modal title={`Capture · ${name}`} onClose={() => setBig(false)}><img src={url} alt="Capture du dépôt" className="proofimg" style={{ maxHeight: "70vh" }} /></Modal>}
    </div>
  );
}

/** Les numéros sur lesquels les transitaires déposent. */
function NumbersForm({ cur, onClose, onDone }: { cur: PaySettings | null; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<PaySettings>(cur ?? { pay_orange: "", pay_moov: "", pay_wave: "", pay_name: "", pay_note: "" });
  const act = useAction();
  const set = (k: keyof PaySettings) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal title="Mes numéros de paiement" onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); act.run(async () => { await savePaySettings(v); onDone(); }); }}>
        <span className="small muted">Les transitaires voient ces numéros quand ils paient leur abonnement. Laissez vide un moyen que vous n'utilisez pas.</span>
        <label className="field">Orange Money<input inputMode="tel" value={v.pay_orange} onChange={set("pay_orange")} placeholder="Ex. 76 00 00 00" /></label>
        <label className="field">Moov Money<input inputMode="tel" value={v.pay_moov} onChange={set("pay_moov")} /></label>
        <label className="field">Wave<input inputMode="tel" value={v.pay_wave} onChange={set("pay_wave")} /></label>
        <label className="field">Au nom de<input value={v.pay_name} onChange={set("pay_name")} placeholder="Nom affiché sur le compte" /></label>
        <label className="field">Message pour les transitaires (facultatif)<input value={v.pay_note} onChange={set("pay_note")} maxLength={300} placeholder="Ex. : validation sous 24 h, du lundi au samedi" /></label>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Enregistrement…" : "Enregistrer"}</button>
      </form>
    </Modal>
  );
}
