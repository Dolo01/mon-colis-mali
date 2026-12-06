import { useState } from "react";
import { answerClaim, answerGroup, tenantClaims, tenantGroups, tenantParcels, type TenantClaim } from "../../lib/api";
import { CLAIM_KIND, CLAIM_PILL, CLAIM_STATUS, dayFr, GROUP_PILL, GROUP_STATUS, kg, showPhone, waLink } from "../../lib/format";
import type { ClaimStatus, GroupRequest, GroupStatus, Parcel } from "../../lib/types";
import { ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

/** Réclamations des clients et demandes de regroupement. */
export default function TrClaims() {
  const { m } = useTr();
  const data = useLoad(async () => {
    const [claims, groups, stock] = await Promise.all([tenantClaims(m.tenant_id), tenantGroups(m.tenant_id), tenantParcels(m.tenant_id, { status: ["entrepot"], limit: 2000 })]);
    return { claims, groups, stock };
  }, [m.tenant_id]);
  const [tab, setTab] = useState<"open" | "groups" | "done">("open");
  const claims = data.data?.claims ?? [];
  const groups = data.data?.groups ?? [];
  const open = claims.filter((c) => c.status !== "resolue");
  const done = claims.filter((c) => c.status === "resolue");
  const pendingGroups = groups.filter((g) => g.status === "demande");

  return (
    <>
      <div className="phead"><span className="small muted">Ce que vos clients vous demandent</span><h1 style={{ marginTop: 4 }}>Réclamations et demandes</h1></div>
      <div className="chips" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "open"} onClick={() => setTab("open")}>Réclamations à traiter · {open.length}</button>
        <button type="button" role="tab" aria-selected={tab === "groups"} onClick={() => setTab("groups")}>Regroupements · {pendingGroups.length}</button>
        <button type="button" role="tab" aria-selected={tab === "done"} onClick={() => setTab("done")}>Résolues · {done.length}</button>
      </div>
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : tab === "groups" ? (
        !groups.length ? <div className="card"><span className="muted">Aucune demande de regroupement. Un client peut demander, depuis Mes colis, que plusieurs de ses colis à l'entrepôt partent dans un seul carton.</span></div>
          : groups.map((g) => <GroupCard key={g.id} g={g} stock={data.data!.stock} onDone={data.reload} />)
      ) : (
        !(tab === "open" ? open : done).length ? <div className="card"><span className="muted">{tab === "open" ? "Aucune réclamation à traiter." : "Aucune réclamation résolue pour l'instant."}</span></div>
          : (tab === "open" ? open : done).map((c) => <ClaimCard key={c.id} c={c} onDone={data.reload} />)
      )}
    </>
  );

  function ClaimCard({ c, onDone }: { c: TenantClaim; onDone: () => void }) {
    const [reply, setReply] = useState(c.reply);
    const act = useAction();
    const toast = useToast();
    const save = (status: ClaimStatus) => act.run(async () => { await answerClaim(c.id, status, reply.trim()); toast(status === "resolue" ? "Réclamation résolue" : "Réponse envoyée au client"); onDone(); });
    const phone = c.parcel?.client_phone;
    return (
      <div className="card" style={{ gap: 12, padding: 18 }}>
        <div className="row between wrap" style={{ gap: 8 }}>
          <b style={{ fontSize: 16 }}>{CLAIM_KIND[c.kind]} · colis n°{c.parcel?.number}</b>
          <span className={"pill " + CLAIM_PILL[c.status]}>{CLAIM_STATUS[c.status]}</span>
        </div>
        <span className="small muted">{c.parcel?.client_name || "Client"}{phone ? ` · ${showPhone(phone)}` : ""}{c.parcel?.description ? ` · ${c.parcel.description}` : ""} · le {dayFr(c.created_at)}</span>
        <div className="bubble" style={{ background: "var(--soft)", color: "var(--ink)" }}>{c.body}</div>
        <label className="field">Votre réponse (le client la voit dans son suivi)
          <textarea rows={2} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Ex. : nous vérifions avec l'entrepôt de Guangzhou, réponse demain." /></label>
        <ErrorBox error={act.error} />
        <div className="row wrap">
          {c.status !== "resolue" && <button type="button" className="btn" disabled={act.busy} onClick={() => save("en_cours")}>Répondre · en cours</button>}
          {c.status !== "resolue" ? <button type="button" className="btn green" disabled={act.busy} onClick={() => save("resolue")}>Marquer résolue</button>
            : <button type="button" className="btn ghost" disabled={act.busy} onClick={() => save("en_cours")}>Rouvrir</button>}
          {phone && <a className="btn ghost" target="_blank" rel="noreferrer" href={waLink(phone, `Bonjour, au sujet de votre colis n°${c.parcel?.number} : ${reply.trim() || ""} ${m.tenant.name}`)}>WhatsApp</a>}
        </div>
      </div>
    );
  }

  function GroupCard({ g, stock, onDone }: { g: GroupRequest; stock: Parcel[]; onDone: () => void }) {
    const [reply, setReply] = useState(g.reply);
    const act = useAction();
    const toast = useToast();
    const ps = g.parcel_ids.map((id) => stock.find((p) => p.id === id)).filter(Boolean) as Parcel[];
    const total = ps.reduce((s, p) => s + Number(p.weight_kg ?? 0), 0);
    const who = ps[0];
    const save = (status: GroupStatus) => act.run(async () => { await answerGroup(g.id, status, reply.trim()); toast(status === "fait" ? "Regroupement noté" : "Réponse envoyée"); onDone(); });
    return (
      <div className="card" style={{ gap: 12, padding: 18 }}>
        <div className="row between wrap" style={{ gap: 8 }}>
          <b style={{ fontSize: 16 }}>Regrouper {g.parcel_ids.length} colis{who ? ` · ${who.client_name || showPhone(who.client_phone)}` : ""}</b>
          <span className={"pill " + GROUP_PILL[g.status]}>{GROUP_STATUS[g.status]}</span>
        </div>
        <span className="small muted">Demandé le {dayFr(g.created_at)}{ps.length ? ` · ${kg(Math.round(total * 10) / 10)} en tout` : ""}</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {g.parcel_ids.map((id) => { const p = stock.find((x) => x.id === id); return <span key={id} className="pill blue">{p ? `n°${p.number} · ${kg(p.weight_kg)}` : "colis déjà parti"}</span>; })}
        </div>
        {g.note && <div className="bubble" style={{ background: "var(--soft)", color: "var(--ink)" }}>{g.note}</div>}
        {g.status === "demande" ? (
          <>
            <label className="field">Réponse au client (facultatif)<input maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Ex. : regroupés dans un carton de 3,1 kg" /></label>
            <ErrorBox error={act.error} />
            <div className="row wrap">
              <button type="button" className="btn green" disabled={act.busy} onClick={() => save("fait")}>C'est regroupé</button>
              <button type="button" className="btn ghost" disabled={act.busy} onClick={() => save("refuse")}>Refuser</button>
            </div>
            <span className="small muted">Regroupez les cartons à l'entrepôt, puis mettez-les dans le même envoi.</span>
          </>
        ) : g.reply && <span className="small">Votre réponse : {g.reply}</span>}
      </div>
    );
  }
}
