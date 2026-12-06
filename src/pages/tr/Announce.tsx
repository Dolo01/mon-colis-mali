import { useState, type FormEvent } from "react";
import { createAnnouncement, deleteAnnouncement, tenantAnnouncements, tenantParcels, tenantShipments } from "../../lib/api";
import { dayFr, downloadCsv, lineLabel, MODE_LABEL, PAY_LABEL, STATUS_LABEL } from "../../lib/format";
import type { Line, Mode } from "../../lib/types";
import { ErrorBox, Modal, useAction, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

/** « Prochains départs » : le transitaire annonce un départ, tous ses clients le voient dans Mes colis. */
export function AnnounceCard({ billet }: { billet?: boolean }) {
  const { m, lines } = useTr();
  const list = useLoad(() => tenantAnnouncements(m.tenant_id), [m.tenant_id]);
  const [open, setOpen] = useState(false);
  const del = useAction();
  const lineOf = (id: string | null) => (lines ?? []).find((l) => l.id === id);
  const items = list.data ?? [];
  return (
    <div className="card" style={{ gap: 10, padding: 18 }}>
      {billet ? <span className="tlab">PROCHAINS DÉPARTS</span> : <b style={{ fontSize: 16 }}>Prochains départs</b>}
      <ErrorBox error={list.error ?? del.error} onRetry={list.error ? list.reload : undefined} />
      {!items.length ? <span className="small muted">Aucun départ annoncé.</span> : items.slice(0, 5).map((a) => (
        <div key={a.id} className="row between" style={{ gap: 8, alignItems: "flex-start", fontSize: 14 }}>
          <span className="stack" style={{ gap: 2, minWidth: 0 }}>
            <b>{[a.departs_on && `Départ ${dayFr(a.departs_on)}`, lineOf(a.line_id) && lineLabel(lineOf(a.line_id)!.origin_country), a.mode && MODE_LABEL[a.mode]].filter(Boolean).join(" · ") || "Annonce"}</b>
            <span className="small muted">{a.body}</span>
          </span>
          <button type="button" className="btn sm ghost" disabled={del.busy} aria-label="Retirer l'annonce" onClick={() => del.run(async () => { await deleteAnnouncement(a.id); list.reload(); })}>✕</button>
        </div>
      ))}
      <button type="button" className="btn ghost" onClick={() => setOpen(true)}>Annoncer un départ aux clients</button>
      {open && <AnnounceForm lines={(lines ?? []).filter((l) => l.active)} onClose={() => setOpen(false)} onDone={() => { setOpen(false); list.reload(); }} />}
    </div>
  );
}

function AnnounceForm({ lines, onClose, onDone }: { lines: Line[]; onClose: () => void; onDone: () => void }) {
  const { m } = useTr();
  const toast = useToast();
  const [lineId, setLineId] = useState(lines[0]?.id ?? "");
  const line = lines.find((l) => l.id === lineId);
  const modes = (line?.line_modes ?? []).filter((x) => x.active);
  const [mode, setMode] = useState<Mode | "">("");
  const md = (modes.some((x) => x.mode === mode) ? mode : modes[0]?.mode) as Mode | undefined;
  const [date, setDate] = useState("");
  const auto = line && md ? `Prochain départ ${MODE_LABEL[md].toLowerCase()} ${lineLabel(line.origin_country)}${date ? ` le ${dayFr(date)}` : ""}. Déposez vos colis à l'entrepôt de ${line.origin_city} avant cette date.` : "";
  const [body, setBody] = useState("");
  const act = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      const text = (body.trim() || auto).trim();
      if (text.length < 3) throw new Error("Écrivez un message.");
      await createAnnouncement({ tenant_id: m.tenant_id, line_id: line?.id ?? null, mode: md ?? null, departs_on: date || null, body: text });
      toast("Annonce publiée : vos clients la voient dans Mes colis");
      onDone();
    });
  };
  return (
    <Modal title="Annoncer un départ" onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
        <label className="field">Ligne<select value={lineId} onChange={(e) => { setLineId(e.target.value); setMode(""); }}>
          {lines.map((l) => <option key={l.id} value={l.id}>{lineLabel(l.origin_country)} · {l.origin_city}</option>)}</select></label>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 160px" }}>Mode<select value={md} onChange={(e) => setMode(e.target.value as Mode)}>
            {modes.map((x) => <option key={x.id} value={x.mode}>{MODE_LABEL[x.mode]}</option>)}</select></label>
          <label className="field" style={{ flex: "1 1 160px" }}>Date de départ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <label className="field">Message aux clients<textarea rows={3} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder={auto} /></label>
        <span className="small muted">Laissez vide pour envoyer le message proposé. Tous vos clients le verront en haut de « Mes colis ».</span>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Un instant…" : "Publier l'annonce"}</button>
      </form>
    </Modal>
  );
}

/** Export des colis vers un fichier qu'Excel ouvre directement. */
export function useExport() {
  const { m, lines } = useTr();
  const toast = useToast();
  const act = useAction();
  const run = () => act.run(async () => {
    const [parcels, ships] = await Promise.all([tenantParcels(m.tenant_id, { limit: 5000 }), tenantShipments(m.tenant_id)]);
    const lineOf = (id: string) => (lines ?? []).find((l) => l.id === id);
    const d = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
    downloadCsv(`colis-${m.tenant.slug || "export"}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["N°", "Reçu le", "Client", "Téléphone", "Ligne", "Entrepôt", "Mode", "Contenu", "Poids (kg)", "Cartons", "Dimensions (cm)", "Volume (m3)", "À payer (FCFA)", "Statut", "Envoi", "Arrivé le", "Remis le", "Payé par"],
      ...parcels.map((p) => [p.number, d(p.received_at), p.client_name, p.client_phone, lineOf(p.line_id) ? lineLabel(lineOf(p.line_id)!.origin_country) : "", lineOf(p.line_id)?.origin_city ?? "",
        MODE_LABEL[p.mode], p.description, p.weight_kg == null ? "" : String(p.weight_kg).replace(".", ","), p.cartons, p.dims, p.volume_m3 == null ? "" : String(p.volume_m3).replace(".", ","),
        p.amount_due ?? "", STATUS_LABEL[p.status], ships.find((s) => s.id === p.shipment_id)?.code ?? "", d(p.arrived_at), d(p.delivered_at), p.paid_method ? PAY_LABEL[p.paid_method] : ""]),
    ]);
    toast(`${parcels.length} colis exportés`);
  });
  return { run, busy: act.busy, error: act.error };
}
