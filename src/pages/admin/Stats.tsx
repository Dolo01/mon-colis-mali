import { useState } from "react";
import { saActivity, saMonthly } from "../../lib/api";
import { dayFr, money } from "../../lib/format";
import { ErrorBox, Loading, PageHead, useLoad } from "../../ui";
import AdminShell from "./Shell";

type Range = "mois" | "dernier" | "3mois" | "an";
const RANGES: { k: Range; label: string }[] = [
  { k: "mois", label: "Ce mois" }, { k: "dernier", label: "Mois dernier" }, { k: "3mois", label: "3 derniers mois" }, { k: "an", label: "12 derniers mois" },
];
function bounds(r: Range) {
  const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (r === "mois") return [start, tomorrow];
  if (r === "dernier") return [new Date(now.getFullYear(), now.getMonth() - 1, 1), start];
  if (r === "3mois") return [new Date(now.getFullYear(), now.getMonth() - 2, 1), tomorrow];
  return [new Date(now.getFullYear(), now.getMonth() - 11, 1), tomorrow];
}
const nf = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const monthFr = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

/** Statistiques de toute la plateforme : chiffres par transitaire, jamais le détail des colis. */
export default function AdminStats() {
  const [range, setRange] = useState<Range>("mois");
  const data = useLoad(async () => {
    const [from, to] = bounds(range);
    const [rows, months] = await Promise.all([saActivity(from.toISOString(), to.toISOString()), saMonthly(6)]);
    return { rows, months };
  }, [range]);
  const rows = data.data?.rows ?? [];
  const sum = (k: "received" | "delivered" | "collected" | "new_clients" | "to_collect" | "clients" | "stock" | "en_route" | "to_hand") => rows.reduce((s, r) => s + r[k], 0);
  const twoWeeks = Date.now() - 14 * 864e5;
  const idle = rows.filter((r) => !r.last_activity || new Date(r.last_activity).getTime() < twoWeeks);

  return (
    <AdminShell>
      <PageHead title="Statistiques" sub="L'activité de tous les transitaires. Le détail des colis reste privé à chaque transitaire." />
      <div className="chips" role="tablist">
        {RANGES.map((r) => <button key={r.k} type="button" role="tab" aria-selected={range === r.k} onClick={() => setRange(r.k)}>{r.label}</button>)}
      </div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : (
        <>
          <div className="stats4">
            <div className="stat"><span>Colis reçus aux entrepôts</span><b>{nf(sum("received"))}</b><small>sur la période</small></div>
            <div className="stat"><span>Colis remis aux clients</span><b>{nf(sum("delivered"))}</b><small>sur la période</small></div>
            <div className="stat"><span>Nouveaux clients</span><b>{nf(sum("new_clients"))}</b><small>{nf(sum("clients"))} clients en tout</small></div>
            <div className="stat dark"><span>Encaissé par les transitaires</span><b>{money(sum("collected")).replace(" F", " FCFA")}</b><small>au retrait des colis, sur la période</small></div>
          </div>
          <div className="stats4">
            <div className="stat"><span>En ce moment dans les entrepôts</span><b>{nf(sum("stock"))}</b></div>
            <div className="stat"><span>En route</span><b>{nf(sum("en_route"))}</b></div>
            <div className="stat"><span>Arrivés, pas encore retirés</span><b>{nf(sum("to_hand"))}</b></div>
            <div className="stat"><span>Reste à encaisser</span><b>{money(sum("to_collect")).replace(" F", " FCFA")}</b></div>
          </div>
          {idle.length > 0 && <div className="note"><b>{idle.length} transitaire{idle.length > 1 ? "s" : ""} sans activité depuis 2 semaines :</b> {idle.map((r) => r.name).join(", ")}. Un appel peut aider.</div>}

          <div className="card tablecard">
            <div className="tc-head"><b>Par transitaire</b></div>
            <div className="scroll-x">
              <table className="tbl cards">
                <thead><tr><th>TRANSITAIRE</th><th>REÇUS</th><th>REMIS</th><th>ENCAISSÉ</th><th>CLIENTS</th><th>À TRAITER</th><th>DERNIÈRE ACTIVITÉ</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.tenant_id}>
                    <td className="full"><b>{r.name}</b><br /><span className="small muted">{r.stock} à l'entrepôt · {r.en_route} en route · {r.to_hand} à retirer</span></td>
                    <td data-l="REÇUS">{nf(r.received)}</td>
                    <td data-l="REMIS">{nf(r.delivered)}</td>
                    <td data-l="ENCAISSÉ">{money(r.collected)}</td>
                    <td data-l="CLIENTS">{nf(r.clients)}{r.new_clients ? <span className="small" style={{ color: "var(--green)" }}> +{r.new_clients}</span> : null}</td>
                    <td data-l="À TRAITER">{r.open_claims || r.pending_groups ? <span style={{ color: "var(--red)" }}>{r.open_claims} réclam. · {r.pending_groups} regroup.</span> : <span className="muted">—</span>}</td>
                    <td data-l="DERNIÈRE ACTIVITÉ">{r.last_activity ? dayFr(r.last_activity) : <span className="muted">jamais</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>

          <div className="card tablecard">
            <div className="tc-head"><b>Mois par mois · toute la plateforme</b></div>
            <div className="scroll-x">
              <table className="tbl cards">
                <thead><tr><th>MOIS</th><th>COLIS REÇUS</th><th>COLIS REMIS</th><th>ENCAISSÉ</th><th>NOUVEAUX CLIENTS</th></tr></thead>
                <tbody>{[...(data.data?.months ?? [])].reverse().map((m) => (
                  <tr key={m.month}>
                    <td className="full" style={{ textTransform: "capitalize" }}><b>{monthFr(m.month)}</b></td>
                    <td data-l="COLIS REÇUS">{nf(m.received)}</td>
                    <td data-l="COLIS REMIS">{nf(m.delivered)}</td>
                    <td data-l="ENCAISSÉ">{money(m.collected)}</td>
                    <td data-l="NOUVEAUX CLIENTS">{nf(m.new_clients)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AdminShell>
  );
}
