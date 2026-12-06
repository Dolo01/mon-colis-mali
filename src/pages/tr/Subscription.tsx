import { useState, type FormEvent } from "react";
import { paySettings, submitPayment, subPayments, tenantClientCount, tenantLineCount, tenantSubscription } from "../../lib/api";
import { dateFr, dayFr, EXTRA_LINE, extraLines, money, PLANS, showPhone, SUB_METHOD, subPrice } from "../../lib/format";
import { shrinkPhoto } from "../../lib/image";
import type { PaySettings, Period, Plan } from "../../lib/types";
import { ErrorBox, Loading, Modal, useAction, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

type Way = "depot" | "geniuspay";
const DEPOSIT = [
  { id: "orange_money", label: "Orange Money", key: "pay_orange" },
  { id: "moov_money", label: "Moov Money", key: "pay_moov" },
  { id: "wave", label: "Wave", key: "pay_wave" },
] as const;
const PAY_STATUS = { en_attente: ["En attente de validation", "amber"], paye: ["Validé", "green"], echoue: ["Refusé", "red"] } as const;

/** Mon abonnement (maquette « tr-abonnement »). Pour l'instant : dépôt + capture validés par Mon Colis Mali. GeniusPay arrive plus tard. */
export default function TrSubscription() {
  const { m } = useTr();
  const toast = useToast();
  const data = useLoad(async () => {
    const [sub, clients, pays, nums, lines] = await Promise.all([tenantSubscription(m.tenant_id), tenantClientCount(m.tenant_id), subPayments(m.tenant_id), paySettings(), tenantLineCount(m.tenant_id)]);
    return { sub, clients, pays, nums, lines };
  }, [m.tenant_id]);
  const sub = data.data?.sub;
  const [period, setPeriod] = useState<Period>("an");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [way, setWay] = useState<Way>("depot");
  const [form, setForm] = useState(false);

  if (data.loading && !data.data) return <Loading />;
  const cur = sub ? PLANS[sub.plan] : null;
  const clients = data.data?.clients ?? 0;
  const limit = sub?.client_limit ?? null;
  const pct = limit ? Math.min(100, Math.round((clients / limit) * 100)) : 0;
  const nextPlan: Plan | null = sub?.plan === "essentiel" ? "pro" : sub?.plan === "pro" ? "entreprise" : null;
  const chosen: Plan = plan ?? nextPlan ?? sub?.plan ?? "essentiel";
  const lines = data.data?.lines ?? 0;
  const price = (p: Plan) => subPrice(p, period, lines);
  const extra = extraLines(chosen, lines);
  const until = new Date(); until.setMonth(until.getMonth() + (period === "an" ? 12 : 1));
  const pays = data.data?.pays ?? [];
  const pending = pays.find((p) => p.status === "en_attente");
  const lastRefused = pays[0]?.status === "echoue" ? pays[0] : null;

  return (
    <div className="stack" style={{ gap: 20, maxWidth: 1060 }}>
      <div><span className="small muted">{cur && sub ? `Formule actuelle : ${cur.label}${cur.month ? ` · ${money(subPrice(sub.plan, "mois", lines)!)} / mois` : ""}` : "Aucune formule"}</span>
        <h1 style={{ marginTop: 4 }}>Mon abonnement</h1></div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {sub?.status === "suspendu" && <div className="err">Votre espace est suspendu. Contactez Mon Colis Mali.</div>}
      {pending && <div className="note"><b>Paiement envoyé, en attente de validation.</b> {money(Number(pending.amount))} · {PLANS[pending.plan].label} {pending.period === "an" ? "1 an" : "1 mois"} · envoyé le {dayFr(pending.created_at)}. Mon Colis Mali vérifie votre dépôt puis active l'abonnement. Vous serez prévenu ici.</div>}
      {!pending && lastRefused && <div className="err"><b>Votre dernier paiement a été refusé.</b> {lastRefused.note || ""} Vous pouvez renvoyer un paiement ci-dessous.</div>}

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
                  <span className="small muted">{PLANS[p].limit ? `${period === "an" ? "par an" : "par mois"} · ${PLANS[p].limit} clients` : "plusieurs agents"}</span>
                  <span className="small muted">{PLANS[p].lines == null ? "lignes sur devis" : `${PLANS[p].lines} ligne${PLANS[p].lines! > 1 ? "s" : ""} incluse${PLANS[p].lines! > 1 ? "s" : ""}`}{extraLines(p, lines) ? ` + ${extraLines(p, lines)} en plus` : ""}</span></span>
              </label>
            ))}
          </div>

          <div className="lineprice">
            <span>Vous avez <b>{lines} ligne{lines > 1 ? "s" : ""}</b>{PLANS[chosen].lines != null ? ` · ${PLANS[chosen].lines} incluse${PLANS[chosen].lines! > 1 ? "s" : ""} dans ${PLANS[chosen].label}` : ""}.</span>
            {PLANS[chosen].month != null && <span className="small muted">{PLANS[chosen].label} {money(PLANS[chosen].month! * (period === "an" ? 10 : 1))}
              {extra ? ` + ${extra} ligne${extra > 1 ? "s" : ""} en plus × ${money(EXTRA_LINE * (period === "an" ? 10 : 1))} = ${money(price(chosen)!)}` : ""} {period === "an" ? "par an" : "par mois"}</span>}
            <span className="small muted">Une nouvelle ligne (par ex. Turquie → Mali) est ajoutée par Mon Colis Mali : {money(EXTRA_LINE)} / mois par ligne en plus de votre formule.</span>
          </div>

          <div className="stack" style={{ gap: 10, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            <b style={{ fontSize: 15 }}>Comment payer</b>
            <div className="ways" role="radiogroup">
              <label className={"pick top" + (way === "depot" ? " on" : "")}>
                <input type="radio" name="way" checked={way === "depot"} onChange={() => setWay("depot")} />
                <span className="stack" style={{ gap: 3 }}><b>Dépôt Orange Money, Moov ou Wave</b>
                  <span className="small muted">Vous faites le dépôt, vous envoyez la capture, Mon Colis Mali valide et votre abonnement s'active.</span></span>
              </label>
              <label className="pick top off" aria-disabled="true">
                <input type="radio" name="way" disabled />
                <span className="stack" style={{ gap: 3 }}><b>GeniusPay <span className="pill">Bientôt</span></b>
                  <span className="small muted">Paiement en ligne avec activation immédiate, dans une prochaine mise à jour.</span></span>
              </label>
            </div>
          </div>

          <div className="paybar">
            <span>{PLANS[chosen].label} · {period === "an" ? "1 an" : "1 mois"}{price(chosen) != null ? ` · valable jusqu'au ${dateFr(until.toISOString().slice(0, 10))}` : ""}</span>
            <button type="button" className="btn orange" disabled={!!pending && price(chosen) != null} onClick={() => price(chosen) == null
              ? toast("Pour la formule Entreprise, contactez Mon Colis Mali.")
              : setForm(true)}>
              {price(chosen) == null ? "Demander un devis" : pending ? "Paiement en attente" : `Payer ${money(price(chosen))}`}</button>
          </div>
        </section>

        <section className="card tablecard" style={{ flex: "1 1 300px" }}>
          <div className="tc-head"><h2>Mes paiements</h2></div>
          <table className="tbl">
            <thead><tr><th>DATE</th><th>FORMULE</th><th>MONTANT</th></tr></thead>
            <tbody>{!pays.length ? <tr><td colSpan={3} className="muted" style={{ textAlign: "center", padding: "20px 14px" }}>Aucun paiement pour l'instant.</td></tr>
              : pays.map((p) => (
                <tr key={p.id}><td>{dayFr(p.paid_at ?? p.created_at)}</td><td>{PLANS[p.plan].label} · {p.period === "an" ? "1 an" : "1 mois"}<br /><span className="small muted">{SUB_METHOD[p.provider] ?? p.provider}</span>
                  {p.status !== "paye" && <><br /><span className={"pill " + PAY_STATUS[p.status][1]}>{PAY_STATUS[p.status][0]}</span></>}</td><td>{money(Number(p.amount))}</td></tr>
              ))}</tbody>
          </table>
          <span className="small muted" style={{ padding: "14px 18px" }}>
            {sub?.paid_until ? `Votre abonnement est payé jusqu'au ${dateFr(sub.paid_until)}. ` : ""}Chaque paiement apparaît ici, avec son état.</span>
        </section>
      </div>
      {form && price(chosen) != null && <DepositForm plan={chosen} period={period} amount={price(chosen)!} nums={data.data?.nums ?? null}
        onClose={() => setForm(false)} onDone={() => { setForm(false); toast("Paiement envoyé. Mon Colis Mali va le vérifier."); data.reload(); }} />}
    </div>
  );

  function DepositForm({ plan: p, period: per, amount, nums, onClose, onDone }: { plan: Plan; period: Period; amount: number; nums: PaySettings | null; onClose: () => void; onDone: () => void }) {
    const [method, setMethod] = useState<(typeof DEPOSIT)[number]["id"]>("orange_money");
    const [phone, setPhone] = useState("");
    const [ref, setRef] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const act = useAction();
    const cur = DEPOSIT.find((d) => d.id === method)!;
    const num = nums?.[cur.key] ?? "";
    const submit = (e: FormEvent) => {
      e.preventDefault();
      act.run(async () => {
        if (!file) throw new Error("Ajoutez la capture d'écran du dépôt.");
        await submitPayment(m.tenant_id, p, per, method, phone, await shrinkPhoto(file, 1600), ref);
        onDone();
      });
    };
    return (
      <Modal title={`Payer ${money(amount)} · ${PLANS[p].label} ${per === "an" ? "1 an" : "1 mois"}`} onClose={onClose}>
        <form className="stack" style={{ gap: 14 }} onSubmit={submit}>
          <div className="stack" style={{ gap: 8 }}>
            <b>1. Choisissez le moyen</b>
            <div className="row wrap">{DEPOSIT.map((d) => (
              <button key={d.id} type="button" className={"btn ghost" + (method === d.id ? " sel" : "")} aria-pressed={method === d.id} onClick={() => setMethod(d.id)}>{d.label}</button>
            ))}</div>
          </div>
          <div className="paybox">
            <div className="stack" style={{ gap: 4 }}>
              <span className="small muted">2. Envoyez {money(amount).replace(" F", " FCFA")} au numéro {cur.label}</span>
              <b style={{ fontSize: 22 }} className="mono">{num ? showPhone(num) : "Numéro pas encore renseigné"}</b>
              {nums?.pay_name && <span className="small">Au nom de {nums.pay_name}</span>}
            </div>
          </div>
          {!num && <span className="small muted">Mon Colis Mali n'a pas encore indiqué ce numéro. Contactez-nous ou choisissez un autre moyen.</span>}
          {nums?.pay_note && <span className="small muted">{nums.pay_note}</span>}
          <b>3. Dites-nous comment vous avez payé</b>
          <label className="field">Numéro qui a fait le dépôt<input inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ex. 76 12 34 56" /></label>
          <label className="field">Référence de la transaction (facultatif)<input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Ex. CI241207.1530.A12345" /></label>
          <label className="field">Capture d'écran du dépôt
            <input type="file" accept="image/*" required onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); setPreview(f ? URL.createObjectURL(f) : null); }} /></label>
          {preview && <img src={preview} alt="Capture du dépôt" style={{ maxHeight: 220, objectFit: "contain", borderRadius: 12, border: "1px solid var(--line)" }} />}
          <ErrorBox error={act.error} />
          <button className="btn orange lg" disabled={act.busy || !num}>{act.busy ? "Envoi…" : "Envoyer pour validation"}</button>
          <span className="small muted">Votre abonnement s'active dès que Mon Colis Mali a vérifié le dépôt.</span>
        </form>
      </Modal>
    );
  }
}
