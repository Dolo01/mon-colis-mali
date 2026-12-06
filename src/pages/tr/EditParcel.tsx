import { useState } from "react";
import { deleteParcel, updateParcel } from "../../lib/api";
import { MODE_LABEL, normPhone, num, priceFor, showPhone, volumeM3, money } from "../../lib/format";
import type { Mode, Parcel } from "../../lib/types";
import { ErrorBox, Modal, useAction } from "../../ui";
import { useTr } from "./Layout";

/** Corriger un colis enregistré par erreur (client, poids, montant…), ou le supprimer s'il est encore à l'entrepôt. */
export function EditParcel({ p, onClose, onDone }: { p: Parcel; onClose: () => void; onDone: (msg: string) => void }) {
  const { isManager, lines } = useTr();
  const line = (lines ?? []).find((l) => l.id === p.line_id);
  const modes = (line?.line_modes ?? []).filter((x) => x.active || x.mode === p.mode);
  const [f, setF] = useState({
    name: p.client_name, phone: showPhone(p.client_phone), description: p.description, weight: p.weight_kg != null ? String(p.weight_kg).replace(".", ",") : "",
    cartons: String(p.cartons ?? 1), dims: p.dims ?? "", mode: p.mode as Mode, amount: p.amount_due != null ? String(p.amount_due) : "",
  });
  const [confirmDel, setConfirmDel] = useState(false);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const lm = modes.find((x) => x.mode === f.mode);
  const cartons = Math.max(1, Math.round(num(f.cartons) ?? 1));
  const volume = volumeM3(f.dims, cartons);
  const suggested = priceFor(lm?.price, lm?.unit ?? "kg", num(f.weight), volume);
  const locked = p.status === "remis";

  const save = () => act.run(async () => {
    const phone = f.phone.trim() ? normPhone(f.phone) : "";
    if (phone && !/^\d{11,15}$/.test(phone)) throw new Error("Numéro du client invalide.");
    const amount = f.amount.trim() === "" ? null : num(f.amount);
    if (amount != null && amount < 0) throw new Error("Montant invalide.");
    await updateParcel(p.id, {
      client_name: f.name.trim(), client_phone: phone, description: f.description.trim().slice(0, 200),
      weight_kg: num(f.weight), cartons, dims: f.dims.trim().slice(0, 40), volume_m3: volume, mode: f.mode,
      amount_due: amount == null ? null : Math.round(amount),
      ...(phone !== p.client_phone ? { client_id: null } : {}),   // autre client : le colis suit le nouveau numéro
    });
    onDone(`Colis n°${p.number} corrigé`);
  });

  return (
    <Modal title={`Corriger le colis n°${p.number}`} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        {locked && <div className="note">Ce colis a déjà été remis : il ne peut plus être modifié.</div>}
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 160px" }}>Téléphone du client<input inputMode="tel" disabled={locked} value={f.phone} onChange={set("phone")} placeholder="76 11 22 33" /></label>
          <label className="field" style={{ flex: "1 1 160px" }}>Nom du client<input disabled={locked} value={f.name} onChange={set("name")} /></label>
        </div>
        <label className="field">Contenu<input disabled={locked} value={f.description} onChange={set("description")} maxLength={200} /></label>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 100px" }}>Poids (kg)<input inputMode="decimal" disabled={locked} value={f.weight} onChange={set("weight")} /></label>
          <label className="field" style={{ flex: "1 1 80px" }}>Cartons<input inputMode="numeric" disabled={locked} value={f.cartons} onChange={set("cartons")} /></label>
          <label className="field" style={{ flex: "1 1 140px" }}>Dimensions (cm)<input disabled={locked} value={f.dims} onChange={set("dims")} placeholder="60x40x40" /></label>
        </div>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 160px" }}>Mode<select disabled={locked || p.status !== "entrepot"} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Mode })}>
            {modes.map((x) => <option key={x.mode} value={x.mode}>{MODE_LABEL[x.mode]}</option>)}</select></label>
          <label className="field" style={{ flex: "1 1 160px" }}>Montant à payer (F)<input inputMode="numeric" disabled={locked} value={f.amount} onChange={set("amount")} /></label>
        </div>
        {!locked && suggested != null && String(suggested) !== f.amount && (
          <span className="small">Selon le tarif : <b>{money(suggested)}</b> <button type="button" className="btn link sm" onClick={() => setF({ ...f, amount: String(suggested) })}>Utiliser ce montant</button></span>)}
        {p.client_phone && f.phone && normPhone(f.phone) !== p.client_phone && <span className="small muted">Le colis passera au nouveau numéro : l'ancien client ne le verra plus.</span>}
        <ErrorBox error={act.error} />
        {!locked && <button type="button" className="btn orange lg" disabled={act.busy} onClick={save}>{act.busy ? "Enregistrement…" : "Enregistrer les corrections"}</button>}
        {isManager && p.status === "entrepot" && (!confirmDel
          ? <button type="button" className="btn ghost" style={{ color: "var(--red)" }} onClick={() => setConfirmDel(true)}>Supprimer ce colis</button>
          : <div className="err stack" style={{ gap: 8 }}>Supprimer définitivement le colis n°{p.number} ? À faire seulement pour un enregistrement en double ou une erreur.
              <div className="row" style={{ gap: 8 }}><button type="button" className="btn red sm" disabled={act.busy} onClick={() => act.run(async () => { await deleteParcel(p.id); onDone(`Colis n°${p.number} supprimé`); })}>Oui, supprimer</button>
                <button type="button" className="btn ghost sm" onClick={() => setConfirmDel(false)}>Annuler</button></div></div>)}
      </div>
    </Modal>
  );
}
