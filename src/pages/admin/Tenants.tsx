import { useState } from "react";
import { Link } from "react-router-dom";
import { saUpdateTenant, tenantOverview } from "../../lib/api";
import { dateFr, money, PLANS, showPhone, subPrice } from "../../lib/format";
import type { Plan, TenantOverview } from "../../lib/types";
import { ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from "../../ui";
import { LogoPicker, ResetPasswordButton } from "../../ui-extra";
import { AddLine } from "./AddLine";
import AdminShell from "./Shell";

const today = () => new Date().toISOString().slice(0, 10);

/** « Chine → Bamako » (base) devient « Chine → Mali » comme sur les maquettes. */
const toMali = (l: string) => l.replace(/→.*$/, "→ Mali");

export default function AdminTenants() {
  const { data, error, loading, reload } = useLoad(tenantOverview);
  const [edit, setEdit] = useState<TenantOverview | null>(null);
  const rows = data ?? [];
  const totalClients = rows.reduce((s, t) => s + Number(t.clients), 0);
  const monthly = rows.filter((t) => t.status === "actif").reduce((s, t) => s + (subPrice(t.plan, "mois", t.lines?.length ?? 0) ?? 0), 0);

  const lineCount = new Map<string, number>();
  rows.forEach((t) => (t.lines ?? []).forEach((l) => { const o = toMali(l).split(" → ")[0]; lineCount.set(o, (lineCount.get(o) ?? 0) + 1); }));
  const nbLines = [...lineCount.values()].reduce((a, b) => a + b, 0);
  const planCount = (["pro", "essentiel"] as Plan[]).map((p) => [p, rows.filter((t) => t.status === "actif" && t.plan === p).length] as const).filter(([, n]) => n > 0);

  return (
    <AdminShell>
      <PageHead title="Transitaires" sub="Toi seul crées les transitaires et leurs lignes"
        right={<Link className="btn orange" to="/admin/nouveau">+ Créer un transitaire</Link>} />

      <div className="stats4">
        <div className="stat"><span>Transitaires actifs</span><b>{rows.filter((t) => t.status === "actif").length}</b></div>
        <div className="stat"><span>Lignes ouvertes</span><b>{nbLines}</b><small>{[...lineCount].map(([o, n]) => `${o} ${n}`).join(" · ")}</small></div>
        <div className="stat"><span>Clients inscrits</span><b>{new Intl.NumberFormat("fr-FR").format(totalClients)}</b></div>
        <div className="stat dark"><span>Abonnements du mois</span><b>{money(monthly)}</b><small>{planCount.map(([p, n]) => `${n} ${PLANS[p].label}`).join(" · ") || "—"}</small></div>
      </div>

      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : (
        <div className="card tablecard">
          {!rows.length ? <div className="empty">Aucun transitaire pour l'instant.</div> : (
            <div className="scroll-x">
              <table className="tbl cards">
                <thead><tr><th>TRANSITAIRE</th><th>LIGNES</th><th>GÉRANT</th><th>ABONNEMENT</th><th>CLIENTS</th><th>STATUT</th><th></th></tr></thead>
                <tbody>
                  {rows.map((t) => {
                    const late = t.paid_until && t.paid_until < today();
                    const days = late ? Math.round((Date.now() - new Date(t.paid_until + "T00:00:00").getTime()) / 86400000) : 0;
                    const full = t.client_limit != null && t.clients >= t.client_limit;
                    const near = t.client_limit != null && t.clients >= t.client_limit * 0.9;
                    const p = PLANS[t.plan];
                    return (
                      <tr key={t.id}>
                        <td className="full"><b>{t.name}</b>{!t.visible && <span className="pill" style={{ marginLeft: 6 }}>Caché</span>}<br /><span className="small muted">{t.city}</span></td>
                        <td data-l="LIGNES">{(t.lines ?? []).map((l) => <div key={l}>{toMali(l)}</div>)}</td>
                        <td data-l="GÉRANT">{t.manager_name ?? "—"}{t.manager_phone && <><br /><span className="small muted">{showPhone(t.manager_phone)}</span></>}</td>
                        <td data-l="ABONNEMENT">{p.month == null ? "Entreprise · sur devis" : t.period === "an" ? `${p.label} annuel · ${money(p.month * 10)}/an` : `${p.label} · ${money(p.month)}/mois`}<br />
                          {late ? <span className="small" style={{ color: "var(--red)" }}>{days} jour{days > 1 ? "s" : ""} de retard</span>
                            : <span className="small muted">{t.paid_until ? `jusqu'au ${dateFr(t.paid_until)}` : "—"}</span>}</td>
                        <td data-l="CLIENTS" style={full ? { color: "var(--red)", fontWeight: 700 } : near ? { color: "var(--amber)", fontWeight: 700 } : undefined}>{t.clients} / {t.client_limit ?? "∞"}</td>
                        <td data-l="STATUT">{t.status === "suspendu" ? <span className="pill red">Suspendu</span> : late ? <span className="pill amber">À relancer</span> : <span className="pill green">Actif</span>}</td>
                        <td className="act"><button type="button" className="btn sm ghost" onClick={() => setEdit({ ...t })}>Gérer</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>Tu vois les chiffres de chaque transitaire, jamais le détail de leurs colis. Aucun transitaire ne voit les colis d'un autre.</p>

      {edit && <EditTenant t={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </AdminShell>
  );
}

function EditTenant({ t: initial, onClose, onSaved }: { t: TenantOverview; onClose: () => void; onSaved: () => void }) {
  const [t, setT] = useState(initial);
  const [sub, setSub] = useState<"line" | "logo" | null>(null);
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
      <div className="row wrap" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        <button type="button" className="btn sm ghost" onClick={() => setSub("line")}>+ Ajouter une ligne</button>
        <button type="button" className="btn sm ghost" onClick={() => setSub("logo")}>Changer le logo</button>
      </div>
      {sub === "line" && <AddLine tenantId={t.id} name={t.name} plan={t.plan} lines={t.lines?.length ?? 0} onClose={() => setSub(null)} onDone={() => { setSub(null); toast("Ligne ajoutée"); onSaved(); }} />}
      {sub === "logo" && <LogoPicker tenantId={t.id} name={t.name} current={null} onClose={() => setSub(null)} onDone={() => { setSub(null); toast("Logo enregistré"); }} />}
      {t.manager_phone && <div className="row between wrap" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        <span className="small">Gérant : <b>{t.manager_name}</b> · {showPhone(t.manager_phone)}</span>
        <ResetPasswordButton phone={t.manager_phone} name={t.manager_name ?? ""} /></div>}
      <ErrorBox error={act.error} />
      <button type="button" className="btn" disabled={act.busy} onClick={() => act.run(async () => { await saUpdateTenant(t); toast("Transitaire mis à jour"); onSaved(); })}>
        {act.busy ? "Enregistrement…" : "Enregistrer"}</button>
    </Modal>
  );
}
