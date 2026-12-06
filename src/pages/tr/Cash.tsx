import { useState } from "react";
import { cashClosing, cashDay, closeCash, reopenCash } from "../../lib/api";
import { dateFr, downloadCsv, money, num, PAY_LABEL, showPhone, timeFr } from "../../lib/format";
import { ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";
import { ReceiptModal } from "../../ui-extra";
import { useTr } from "./Layout";

const today = () => new Date().toISOString().slice(0, 10);   // Mali = UTC
const METHODS = ["especes", "orange_money", "moov_money", "wave", "autre"] as const;
const label = (k: string) => PAY_LABEL[k as keyof typeof PAY_LABEL] ?? k;

/** Caisse du jour : ce qui a été encaissé aux remises, par moyen et par agent, puis clôture le soir. */
export default function TrCash() {
  const { m, isManager } = useTr();
  const toast = useToast();
  const [day, setDay] = useState(today());
  const data = useLoad(async () => {
    const [rows, closing] = await Promise.all([cashDay(m.tenant_id, day), cashClosing(m.tenant_id, day)]);
    return { rows, closing };
  }, [m.tenant_id, day]);
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [rec, setRec] = useState<string | null>(null);
  const act = useAction();

  const rows = data.data?.rows ?? [];
  const closing = data.data?.closing ?? null;
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const by = (k: string) => rows.filter((r) => r.method === k).reduce((s, r) => s + r.amount, 0);
  const cash = by("especes");
  const agents = [...new Set(rows.map((r) => r.agent))].map((a) => ({ a, n: rows.filter((r) => r.agent === a).length, sum: rows.filter((r) => r.agent === a).reduce((s, r) => s + r.amount, 0) }));
  const c = num(counted);
  const gap = c == null ? null : c - cash;
  const shift = (d: number) => { const x = new Date(day + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + d); const v = x.toISOString().slice(0, 10); if (v <= today()) setDay(v); };

  const exportXls = () => downloadCsv(`caisse-${day}`, [
    ["Heure", "Colis", "Client", "Téléphone", "Montant (F)", "Moyen", "Agent"],
    ...rows.map((r) => [timeFr(r.delivered_at), r.number, r.client_name, showPhone(r.client_phone), r.amount, label(r.method), r.agent]),
    [], ["", "", "", "TOTAL", total],
    ...METHODS.filter((k) => by(k)).map((k) => ["", "", "", label(k), by(k)]),
  ]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
        <div><span className="small muted">Argent encaissé à la remise des colis</span><h1 style={{ marginTop: 4 }}>Caisse {day === today() ? "du jour" : `du ${dateFr(day)}`}</h1></div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="btn ghost sm" style={{ whiteSpace: "nowrap" }} onClick={() => shift(-1)} aria-label="Jour précédent">‹ Veille</button>
          <input type="date" className="input" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Choisir le jour" style={{ width: 160 }} />
          <button type="button" className="btn ghost sm" style={{ whiteSpace: "nowrap" }} onClick={() => shift(1)} disabled={day >= today()} aria-label="Jour suivant">Lendemain ›</button>
          <button type="button" className="btn ghost sm" onClick={exportXls} disabled={!rows.length}>Exporter (Excel)</button>
        </div>
      </div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : (
        <>
          <div className="stats4">
            <div className="stat dark"><span>Total encaissé</span><b>{money(total).replace(" F", " FCFA")}</b><small>{rows.length} colis remis</small></div>
            <div className="stat"><span>Espèces (dans la caisse)</span><b>{money(cash)}</b></div>
            <div className="stat"><span>Mobile money</span><b>{money(by("orange_money") + by("moov_money") + by("wave"))}</b><small>Orange, Moov, Wave</small></div>
            <div className="stat"><span>Autre</span><b>{money(by("autre"))}</b></div>
          </div>

          <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
            <div className="card tablecard" style={{ flex: "2 1 520px" }}>
              <div className="tc-head"><b>Remises du jour · {rows.length}</b></div>
              {!rows.length ? <div className="empty">Aucun colis remis ce jour-là.</div> : (
                <div className="scroll-x"><table className="tbl cards">
                  <thead><tr><th>HEURE</th><th>COLIS</th><th>CLIENT</th><th>MONTANT</th><th>MOYEN</th><th>AGENT</th><th></th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.parcel_id}>
                      <td className="full mono">{timeFr(r.delivered_at)}</td>
                      <td data-l="COLIS"><b>N° {r.number}</b></td>
                      <td data-l="CLIENT">{r.client_name || showPhone(r.client_phone) || "—"}</td>
                      <td data-l="MONTANT"><b>{money(r.amount)}</b></td>
                      <td data-l="MOYEN">{label(r.method)}</td>
                      <td data-l="AGENT">{r.agent.split(" ")[0]}</td>
                      <td className="act"><button type="button" className="btn sm ghost" onClick={() => setRec(r.parcel_id)}>Reçu</button></td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </div>

            <div className="stack" style={{ flex: "1 1 300px", gap: 16 }}>
              <div className="card" style={{ padding: 18, gap: 10 }}>
                <b>Par moyen</b>
                {METHODS.map((k) => <div key={k} className="row between" style={{ fontSize: 14 }}><span>{label(k)}</span><b>{money(by(k))}</b></div>)}
                {!!agents.length && <><b style={{ marginTop: 6 }}>Par agent</b>
                  {agents.map((x) => <div key={x.a} className="row between" style={{ fontSize: 14 }}><span>{x.a} · {x.n} colis</span><b>{money(x.sum)}</b></div>)}</>}
              </div>

              <div className="card" style={{ padding: 18, gap: 12 }}>
                <b>Clôture de caisse</b>
                {closing ? (
                  <>
                    <div className="closed">Journée clôturée à {timeFr(closing.closed_at)}.<br />
                      Espèces attendues : <b>{money(closing.cash_expected)}</b> · comptées : <b>{money(closing.cash_counted)}</b>
                      {closing.cash_counted !== closing.cash_expected && <><br /><b style={{ color: closing.cash_counted < closing.cash_expected ? "var(--red)" : "var(--amber)" }}>
                        {closing.cash_counted < closing.cash_expected ? "Manque" : "Surplus"} : {money(Math.abs(closing.cash_counted - closing.cash_expected))}</b></>}
                      {closing.note && <><br /><span className="small">{closing.note}</span></>}</div>
                    {closing.total !== total && <span className="small" style={{ color: "var(--amber)" }}>Des remises ont été faites après la clôture : le total a changé.</span>}
                    {isManager && <button type="button" className="btn sm ghost" disabled={act.busy}
                      onClick={() => act.run(async () => { await reopenCash(closing.id); toast("Caisse rouverte"); data.reload(); })}>Rouvrir la caisse</button>}
                  </>
                ) : (
                  <>
                    <span className="small muted">Le soir, comptez les espèces dans la caisse et notez le montant.</span>
                    <label className="field">Espèces comptées (FCFA)<input inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder={String(cash)} /></label>
                    {gap != null && <span className="small" style={{ fontWeight: 700, color: gap === 0 ? "var(--green)" : gap < 0 ? "var(--red)" : "var(--amber)" }}>
                      {gap === 0 ? "La caisse est juste." : gap < 0 ? `Il manque ${money(-gap)}.` : `Il y a ${money(gap)} en trop.`}</span>}
                    <label className="field">Remarque (facultatif)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex. : 2 000 F de monnaie rendue" /></label>
                    <ErrorBox error={act.error} />
                    <button type="button" className="btn orange" disabled={act.busy || c == null}
                      onClick={() => act.run(async () => { await closeCash(m.tenant_id, day, c!, note); toast("Caisse clôturée"); setCounted(""); setNote(""); data.reload(); })}>
                      {act.busy ? "…" : "Clôturer la journée"}</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      )}
      {rec && <ReceiptModal parcelId={rec} onClose={() => setRec(null)} />}
    </div>
  );
}
