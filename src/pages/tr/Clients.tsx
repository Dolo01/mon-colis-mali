import { useState } from "react";
import { clientParcels, tenantClients } from "../../lib/api";
import { dateFr, dayFr, downloadCsv, kg, money, showPhone, waLink } from "../../lib/format";
import type { Parcel, TenantClient } from "../../lib/types";
import { ErrorBox, Loading, Modal, useLoad, useToast } from "../../ui";
import { ReceiptModal, ResetPasswordButton } from "../../ui-extra";
import { StatusPill } from "../../ui-parcel";
import { useTr } from "./Layout";
import { EditParcel } from "./EditParcel";

type Filter = "tous" | "a_retirer" | "sans_compte";

/** Mes clients : qui sont-ils, ce qu'ils ont chez nous, ce qu'ils doivent. */
export default function TrClients() {
  const { m } = useTr();
  const data = useLoad(() => tenantClients(m.tenant_id), [m.tenant_id]);
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filter>("tous");
  const [cur, setCur] = useState<TenantClient | null>(null);
  const all = data.data ?? [];
  const s = q.trim().toLowerCase(); const d = s.replace(/\D/g, "");
  const list = all.filter((c) => (f === "tous" || (f === "a_retirer" ? c.to_collect > 0 : !c.client_id))
    && (!s || c.name.toLowerCase().includes(s) || (d.length >= 2 && c.phone.includes(d))));
  const due = all.reduce((t, c) => t + c.due, 0);

  const exportXls = () => downloadCsv(`clients-${m.tenant.name}`, [
    ["Nom", "Téléphone", "Compte", "Colis", "À l'entrepôt", "En route", "À retirer", "Reste à payer (F)", "Remis", "Payé (F)", "Dernière activité"],
    ...list.map((c) => [c.name, showPhone(c.phone), c.client_id ? "oui" : "non", c.total, c.at_warehouse, c.en_route, c.to_collect, c.due, c.delivered, c.paid, c.last_at ? c.last_at.slice(0, 10) : ""]),
  ]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
        <div><span className="small muted">Tous ceux qui vous confient des colis</span><h1 style={{ marginTop: 4 }}>Mes clients</h1></div>
        <button type="button" className="btn ghost" onClick={exportXls} disabled={!list.length}>Exporter (Excel)</button>
      </div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      <div className="stats4">
        <div className="stat"><span>Clients</span><b>{all.length}</b><small>{all.filter((c) => c.client_id).length} avec un compte</small></div>
        <div className="stat"><span>Ont un colis à retirer</span><b>{all.filter((c) => c.to_collect > 0).length}</b></div>
        <div className="stat"><span>Sans compte</span><b>{all.filter((c) => !c.client_id).length}</b><small>colis enregistrés à leur numéro</small></div>
        <div className="stat dark"><span>Reste à encaisser</span><b>{money(due).replace(" F", " FCFA")}</b><small>colis arrivés, pas encore remis</small></div>
      </div>

      <div className="card tablecard">
        <div className="tc-head row wrap" style={{ gap: 10 }}>
          <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un nom ou un numéro" aria-label="Chercher un client" style={{ minWidth: 200 }} />
          <div className="seg" role="tablist" aria-label="Filtre">
            {([["tous", "Tous"], ["a_retirer", "À retirer"], ["sans_compte", "Sans compte"]] as [Filter, string][]).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={f === k} onClick={() => setF(k)}>{l}</button>))}
          </div>
        </div>
        {data.loading && !data.data ? <Loading /> : !list.length ? <div className="empty">{all.length ? "Aucun client ne correspond." : "Pas encore de client. Ils apparaissent dès qu'ils s'inscrivent chez vous ou qu'un colis est enregistré à leur numéro."}</div>
          : list.map((c) => (
            <button key={c.phone} type="button" className="clrow" onClick={() => setCur(c)}>
              <span><b>{c.name || "Sans nom"}</b>{!c.client_id && <span className="pill" style={{ marginLeft: 6 }}>Sans compte</span>}<br /><span className="small muted">{showPhone(c.phone)}</span></span>
              <span><span className="k">COLIS</span>{c.total}{c.en_route ? <span className="small muted"> · {c.en_route} en route</span> : null}</span>
              <span><span className="k">À RETIRER</span>{c.to_collect ? <b style={{ color: "var(--green)" }}>{c.to_collect}</b> : "0"}</span>
              <span><span className="k">À PAYER</span>{c.due ? <b>{money(c.due)}</b> : "—"}</span>
              <span className="small muted">{c.last_at ? dayFr(c.last_at) : ""}</span>
            </button>
          ))}
      </div>
      {cur && <ClientSheet c={cur} onClose={() => setCur(null)} />}
    </div>
  );

  function ClientSheet({ c, onClose }: { c: TenantClient; onClose: () => void }) {
    const { isManager } = useTr();
    const parcels = useLoad(() => clientParcels(m.tenant_id, c.phone, c.client_id), [c.phone]);
    const [rec, setRec] = useState<string | null>(null);
    const [editing, setEditing] = useState<Parcel | null>(null);
    const toast = useToast();
    const first = c.name.split(" ")[0] || "";
    return (
      <Modal title={c.name || showPhone(c.phone)} onClose={onClose}>
        <div className="stack" style={{ gap: 14 }}>
          <span className="muted">{showPhone(c.phone)} · {c.client_id ? `compte créé le ${dateFr(c.joined?.slice(0, 10))}` : "pas de compte (colis enregistrés à son numéro)"}</span>
          <div className="methods">
            <div><span className="small muted">Colis</span><b>{c.total}</b></div>
            <div><span className="small muted">À retirer</span><b>{c.to_collect}</b></div>
            <div><span className="small muted">Reste à payer</span><b>{money(c.due)}</b></div>
            <div><span className="small muted">Déjà payé</span><b>{money(c.paid)}</b></div>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <a className="btn sm green" target="_blank" rel="noreferrer" href={waLink(c.phone, `Bonjour ${first}, `)}>WhatsApp</a>
            {!c.client_id && <a className="btn sm ghost" target="_blank" rel="noreferrer"
              href={waLink(c.phone, `Bonjour ${first}, suivez vos colis ${m.tenant.name} sur l'application Mon Colis Mali : https://mon-colis-mali.vercel.app/inscription`)}>L'inviter à créer son compte</a>}
            {c.client_id && isManager && <ResetPasswordButton phone={c.phone} name={c.name} tenantId={m.tenant_id} />}
          </div>
          <b>Ses colis</b>
          <ErrorBox error={parcels.error} onRetry={parcels.reload} />
          {parcels.loading && !parcels.data ? <Loading /> : !(parcels.data ?? []).length ? <span className="small muted">Aucun colis pour l'instant.</span> : (
            <div className="stack" style={{ gap: 0, border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
              {(parcels.data ?? []).map((p) => (
                <div key={p.id} className="row between wrap" style={{ padding: "10px 12px", borderTop: "1px solid var(--line)", gap: 8, fontSize: 14 }}>
                  <span><b>N° {p.number}</b>{p.description ? ` · ${p.description}` : ""}<br /><span className="small muted">{[kg(p.weight_kg), p.amount_due != null ? money(p.amount_due) : "", dayFr(p.received_at)].filter(Boolean).join(" · ")}</span></span>
                  <span className="row" style={{ gap: 6 }}><StatusPill s={p.status} />
                    {p.status === "remis" ? <button type="button" className="btn sm ghost" onClick={() => setRec(p.id)}>Reçu</button>
                      : <button type="button" className="btn sm ghost" onClick={() => setEditing(p)}>Corriger</button>}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        {rec && <ReceiptModal parcelId={rec} onClose={() => setRec(null)} />}
        {editing && <EditParcel p={editing} onClose={() => setEditing(null)} onDone={(msg) => { setEditing(null); toast(msg); parcels.reload(); data.reload(); }} />}
      </Modal>
    );
  }
}
