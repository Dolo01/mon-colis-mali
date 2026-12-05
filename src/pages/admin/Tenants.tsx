import { useState } from "react";
import { Link } from "react-router-dom";
import { saUpdateTenant, tenantOverview } from "../../lib/api";
import { dateFr, PLANS, showPhone } from "../../lib/format";
import type { Plan, TenantOverview } from "../../lib/types";
import { Avatar, ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from "../../ui";
import AdminShell from "./Shell";

const today = () => new Date().toISOString().slice(0, 10);

function statusPill(t: TenantOverview) {
  if (t.status === "suspendu") return <span className="pill red">Suspendu</span>;
  if (t.paid_until && t.paid_until < today()) return <span className="pill amber">Paiement en retard</span>;
  return <span className="pill green">Actif</span>;
}

export default function AdminTenants() {
  const { data, error, loading, reload } = useLoad(tenantOverview);
  const [edit, setEdit] = useState<TenantOverview | null>(null);
  const rows = data ?? [];
  const totalClients = rows.reduce((s, t) => s + Number(t.clients), 0);
  const monthly = rows.filter((t) => t.status === "actif").reduce((s, t) => s + (PLANS[t.plan].month ?? 0), 0);

  return (
    <AdminShell>
      <PageHead title="Transitaires" sub={`${rows.length} transitaire${rows.length > 1 ? "s" : ""} · ${totalClients} client${totalClients > 1 ? "s" : ""}`}
        right={<Link className="btn orange" to="/admin/nouveau">+ Créer un transitaire</Link>} />

      <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <div className="card"><span className="eyebrow">Transitaires actifs</span><b style={{ fontSize: 28 }}>{rows.filter((t) => t.status === "actif").length}</b></div>
        <div className="card"><span className="eyebrow">Clients inscrits</span><b style={{ fontSize: 28 }}>{totalClients}</b></div>
        <div className="card"><span className="eyebrow">Abonnements / mois</span><b style={{ fontSize: 28 }}>{new Intl.NumberFormat("fr-FR").format(monthly)} F</b><span className="small muted">Hors Entreprise (prix à discuter)</span></div>
      </div>

      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          {!rows.length ? <div className="empty">Aucun transitaire pour l'instant. Commencez par créer Mon Colis Mali.</div> : (
            <div className="scroll-x">
              <table className="tbl">
                <thead><tr><th>Transitaire</th><th>Lignes</th><th>Formule</th><th>Clients</th><th>Payé jusqu'au</th><th>État</th><th></th></tr></thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id}>
                      <td><div className="row"><Avatar name={t.name} /><div><b>{t.name}</b>{!t.visible && <span className="pill" style={{ marginLeft: 6 }}>Caché</span>}
                        <div className="small muted">{t.manager_name ?? "—"} · <span className="mono">{showPhone(t.manager_phone)}</span></div></div></div></td>
                      <td className="small">{(t.lines ?? []).join(", ") || "—"}</td>
                      <td>{PLANS[t.plan].label} <span className="small muted">/ {t.period}</span></td>
                      <td>{t.clients}{t.client_limit ? <span className="muted"> / {t.client_limit}</span> : <span className="muted"> / ∞</span>}</td>
                      <td>{dateFr(t.paid_until)}</td>
                      <td>{statusPill(t)}</td>
                      <td><button type="button" className="btn sm ghost" onClick={() => setEdit({ ...t })}>Gérer</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>Vous voyez les chiffres de chaque transitaire, jamais le détail de leurs colis.</p>

      {edit && <EditTenant t={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </AdminShell>
  );
}

function EditTenant({ t: initial, onClose, onSaved }: { t: TenantOverview; onClose: () => void; onSaved: () => void }) {
  const [t, setT] = useState(initial);
  const act = useAction();
  const toast = useToast();
  const setPlan = (plan: Plan) => setT({ ...t, plan, client_limit: PLANS[plan].limit });
  const extend = (months: number) => {
    const base = t.paid_until && t.paid_until > today() ? new Date(t.paid_until) : new Date();
    base.setMonth(base.getMonth() + months);
    setT({ ...t, paid_until: base.toISOString().slice(0, 10) });
  };
  return (
    <Modal title={t.name} onClose={onClose}>
      <label className="field">Formule
        <select value={t.plan} onChange={(e) => setPlan(e.target.value as Plan)}>
          <option value="essentiel">Essentiel · 15 000 F / mois · 50 clients</option>
          <option value="pro">Pro · 30 000 F / mois · 150 clients</option>
          <option value="entreprise">Entreprise · à discuter</option>
        </select></label>
      <div className="row wrap">
        <label className="field grow">Paiement
          <select value={t.period} onChange={(e) => setT({ ...t, period: e.target.value as TenantOverview["period"] })}>
            <option value="mois">Au mois</option><option value="an">À l'année</option>
          </select></label>
        <label className="field grow">Limite de clients
          <input type="number" min={1} placeholder="Illimité" value={t.client_limit ?? ""} onChange={(e) => setT({ ...t, client_limit: e.target.value ? Number(e.target.value) : null })} /></label>
      </div>
      <label className="field">Payé jusqu'au
        <input type="date" value={t.paid_until ?? ""} onChange={(e) => setT({ ...t, paid_until: e.target.value || null })} /></label>
      <div className="row wrap"><button type="button" className="btn sm ghost" onClick={() => extend(1)}>+ 1 mois</button><button type="button" className="btn sm ghost" onClick={() => extend(12)}>+ 1 an</button></div>
      <label className="check"><input type="checkbox" checked={t.visible} onChange={(e) => setT({ ...t, visible: e.target.checked })} /> Visible dans la liste à l'inscription des clients</label>
      <label className="check"><input type="checkbox" checked={t.status === "suspendu"} onChange={(e) => setT({ ...t, status: e.target.checked ? "suspendu" : "actif" })} /> Suspendre ce transitaire</label>
      <ErrorBox error={act.error} />
      <button type="button" className="btn" disabled={act.busy} onClick={() => act.run(async () => { await saUpdateTenant(t); toast("Transitaire mis à jour"); onSaved(); })}>
        {act.busy ? "Enregistrement…" : "Enregistrer"}</button>
    </Modal>
  );
}
