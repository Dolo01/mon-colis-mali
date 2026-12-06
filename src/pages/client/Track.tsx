import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { createClaim, myClaims, myParcel } from "../../lib/api";
import { CLAIM_KIND, CLAIM_PILL, CLAIM_STATUS, dayFr, iata, kg, lineLabel, MODE_LABEL, money, shortName } from "../../lib/format";
import { useSession } from "../../lib/session";
import { CHead, ClientShell, ErrorBox, Loading, Modal, useAction, useLoad, useToast } from "../../ui";
import type { ClaimKind } from "../../lib/types";
import { ParcelPhoto, StatusPill } from "../../ui-parcel";
import { ReceiptModal } from "../../ui-extra";

const d10 = dayFr;

/** Suivi d'un colis (maquettes « client-suivi » et « b-client-suivi »). */
export default function ClientTrack() {
  const { id } = useParams();
  const { me } = useSession();
  const billet = me!.profile.ui_style === "billet";
  const data = useLoad(async () => ({ ...(await myParcel(id!)), claims: await myClaims(id!) }), [id]);
  const [claimOpen, setClaimOpen] = useState(false);
  const [recOpen, setRecOpen] = useState(false);
  const p = data.data?.p;
  const notices = data.data?.notices ?? [];
  const back = { to: "/c", label: billet ? "MES BILLETS" : "Mes colis" };

  if (data.loading && !data.data) return <ClientShell><CHead title="Suivi du colis" back={back} name={me!.profile.full_name} /><div className="cbody"><Loading /></div></ClientShell>;
  if (!p) return (
    <ClientShell><CHead title="Suivi du colis" back={back} name={me!.profile.full_name} />
      <div className="cbody"><ErrorBox error={data.error} onRetry={data.reload} />{!data.error && <div className="card">Ce colis est introuvable.</div>}</div></ClientShell>
  );

  const city = p.line?.destination_city || p.tenant?.city || "Bamako";
  const pickup = p.tenant?.pickup_address ? `${city} ${p.tenant.pickup_address}` : city;
  const steps = [
    { done: true, t: `Enregistré à l'entrepôt de ${p.line?.origin_city ?? ""}`, s: [d10(p.received_at), kg(p.weight_kg), p.photo_path ? "photo" : ""].filter(Boolean).join(" · "), short: "Enregistré", d: d10(p.received_at) },
    { done: p.status !== "entrepot", t: `Parti par ${MODE_LABEL[p.mode].toLowerCase()}`, s: p.shipment ? `${dayFr(p.shipment.departed_on)} · envoi ${p.shipment.code}` : "En attente du prochain départ", short: "Parti", d: p.shipment ? dayFr(p.shipment.departed_on) : "—" },
    { done: p.status === "arrive" || p.status === "remis", t: `Arrivé à ${city}`, s: p.arrived_at ? `${d10(p.arrived_at)} · message envoyé avec votre code` : "", short: "Arrivé", d: d10(p.arrived_at) || "—" },
    { done: p.status === "remis", t: "Retiré", s: p.delivered_at ? `${d10(p.delivered_at)} · ${pickup}` : `Retrait : ${pickup}`, short: "Retiré", d: d10(p.delivered_at) || "—" },
  ];
  const lastMsg = [...notices].reverse().find((n) => n.kind === "arrive" || n.kind === "code") ?? notices[notices.length - 1];
  const showCode = p.status === "arrive" && p.pickup_code;

  if (billet) {
    return (
      <ClientShell>
        <CHead title={`Colis n° ${p.number}`} back={back} name={me!.profile.full_name} />
        <div className="cbody">
          <div className="bpass">
            <div className="bphead"><span>{p.tenant?.name}</span><b className="mono">COLIS N° {p.number}</b></div>
            <div className="troute big">
              <span className="stack"><b>{iata(p.line?.origin_city)}</b><small>{p.line?.origin_city}</small></span>
              <span className={"tline" + (p.status !== "entrepot" ? " on" : "")} />
              <span className="stack" style={{ textAlign: "right" }}><b>{iata(city)}</b><small>{city}</small></span>
            </div>
            <div className="bgrid mono">
              <span><small>DESTINATAIRE</small>{shortName(me!.profile.full_name).toUpperCase()}</span>
              <span><small>POIDS</small>{kg(p.weight_kg).toUpperCase()}</span>
              <span><small>MODE</small>{MODE_LABEL[p.mode].replace("Avion ", "").toUpperCase()}</span>
              <span><small>ENVOI</small>{p.shipment?.code ?? "—"}</span>
              <span><small>DÉPART</small>{p.shipment ? dayFr(p.shipment.departed_on).toUpperCase() : "—"}</span>
              <span><small>ARRIVÉE</small>{(d10(p.arrived_at) || "—").toUpperCase()}</span>
            </div>
            {showCode && (
              <div className="bcode"><small>CODE DE RETRAIT</small><b className="mono">{p.pickup_code}</b>
                {p.amount_due != null && <span>À payer au retrait : {money(p.amount_due).replace(" F", " FCFA")}</span>}</div>
            )}
          </div>
          <div className="card" style={{ gap: 10 }}>
            <span className="glabel">ESCALES</span>
            <div className="stops">{steps.map((x) => <span key={x.short} className={x.done ? "on" : ""}><i /><b>{x.short}</b><small>{x.d}</small></span>)}</div>
          </div>
          {lastMsg && <div className="smsbox"><span>MESSAGE REÇU</span>{lastMsg.body}</div>}
          {p.status === "remis" && <button type="button" className="btn ghost block" onClick={() => setRecOpen(true)}>Voir mon reçu de retrait</button>}
        {recOpen && <ReceiptModal parcelId={p.id} onClose={() => setRecOpen(false)} />}
        <Claims />
        </div>
      </ClientShell>
    );
  }

  return (
    <ClientShell>
      <CHead title={`Colis n° ${p.number}`} back={back} name={me!.profile.full_name}
        sub={[p.tenant?.name, p.line ? lineLabel(p.line.origin_country) : "", MODE_LABEL[p.mode].replace("Avion ", "")].filter(Boolean).join(" · ")} />
      <div className="cbody">
        {showCode && (
          <div className="codecard">
            <div><small>CODE DE RETRAIT</small><b className="mono">{p.pickup_code}</b></div>
            {p.amount_due != null && <div style={{ textAlign: "right" }}><small>À PAYER AU RETRAIT</small><b className="amt">{money(p.amount_due).replace(" F", " FCFA")}</b></div>}
          </div>
        )}
        <div className="card row" style={{ gap: 12, alignItems: "center", flexDirection: "row" }}>
          <ParcelPhoto path={p.photo_path} size={60} />
          <div className="stack grow" style={{ gap: 3, minWidth: 0 }}>
            <b>{p.description || `Colis n° ${p.number}`}</b>
            <span className="small muted">{kg(p.weight_kg)}{p.shipment ? ` · envoi ${p.shipment.code}` : ""}</span>
            <span>{p.status === "arrive" ? <span className="pill green">Arrivé à {city}</span> : <StatusPill s={p.status} />}</span>
          </div>
        </div>
        <div className="card timeline">
          {steps.map((x) => <div key={x.short} className={x.done ? "on" : ""}><i /><div><b>{x.t}</b>{x.s && <span>{x.s}</span>}</div></div>)}
        </div>
        {lastMsg && <div className="smsbox"><span>MESSAGE REÇU</span>{lastMsg.body}</div>}
        {p.status === "remis" && <button type="button" className="btn ghost block" onClick={() => setRecOpen(true)}>Voir mon reçu de retrait</button>}
        {recOpen && <ReceiptModal parcelId={p.id} onClose={() => setRecOpen(false)} />}
        <Claims />
      </div>
    </ClientShell>
  );

  function Claims() {
    const claims = data.data?.claims ?? [];
    return (
      <>
        {claims.map((c) => (
          <div key={c.id} className="card" style={{ gap: 6 }}>
            <div className="row between"><b style={{ fontSize: 14 }}>{CLAIM_KIND[c.kind]}</b><span className={"pill " + CLAIM_PILL[c.status]}>{CLAIM_STATUS[c.status]}</span></div>
            <span className="small muted">Le {dayFr(c.created_at)} : {c.body}</span>
            {c.reply && <div className="smsbox"><span>RÉPONSE DE {(p!.tenant?.name ?? "VOTRE TRANSITAIRE").toUpperCase()}</span>{c.reply}</div>}
          </div>
        ))}
        <button type="button" className="btn ghost" style={{ color: "var(--red)" }} onClick={() => setClaimOpen(true)}>Signaler un problème</button>
        {claimOpen && <ClaimForm parcelId={p!.id} onClose={() => setClaimOpen(false)} onDone={() => { setClaimOpen(false); data.reload(); }} />}
      </>
    );
  }
}

function ClaimForm({ parcelId, onClose, onDone }: { parcelId: string; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<ClaimKind>("abime");
  const [body, setBody] = useState("");
  const act = useAction();
  const toast = useToast();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (body.trim().length < 3) throw new Error("Expliquez le problème en quelques mots.");
      await createClaim(parcelId, kind, body.trim());
      toast("Réclamation envoyée à votre transitaire");
      onDone();
    });
  };
  return (
    <Modal title="Signaler un problème" onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
        <label className="field">Quel problème ?<select value={kind} onChange={(e) => setKind(e.target.value as ClaimKind)}>
          {Object.entries(CLAIM_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="field">Expliquez<textarea rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ex. : le carton est arrivé ouvert, il manque une paire de chaussures." /></label>
        <span className="small muted">Votre transitaire reçoit la réclamation et vous répond ici.</span>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Envoi…" : "Envoyer la réclamation"}</button>
      </form>
    </Modal>
  );
}
