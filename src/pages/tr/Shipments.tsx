import { useEffect, useMemo, useState } from "react";
import { arriveShipment, createShipment, tenantParcels, tenantShipments } from "../../lib/api";
import { dateFr, kg, lineLabel, MODE_LABEL, money, showPhone, waLink } from "../../lib/format";
import type { Mode, Parcel, Shipment } from "../../lib/types";
import { ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";
import { StatusPill } from "../../ui-parcel";
import { useTr } from "./Layout";

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? "";

/** Envois et arrivées (maquette « tr-arrivee »). */
export default function TrShipments() {
  const { m, lines } = useTr();
  const toast = useToast();
  const ships = useLoad(() => tenantShipments(m.tenant_id), [m.tenant_id]);
  const [sel, setSel] = useState<string | "new" | null>(null);
  const list = ships.data ?? [];
  useEffect(() => { if (sel === null && ships.data) setSel(ships.data.find((s) => s.status === "en_route")?.id ?? ships.data[0]?.id ?? "new"); }, [ships.data, sel]);
  const ship = list.find((s) => s.id === sel) ?? null;
  const lineOf = (id: string) => (lines ?? []).find((l) => l.id === id);

  const message = (p: { number: number; client_name: string; weight_kg: number | null; amount_due: number | null; pickup_code: string | null }) =>
    `Bonjour ${firstName(p.client_name) || ""}, votre colis n°${p.number}${p.weight_kg != null ? ` (${kg(p.weight_kg)})` : ""} est arrivé à ${m.tenant.city || "Bamako"}.` +
    `${p.amount_due != null ? ` À payer au retrait : ${money(p.amount_due).replace(" F", " FCFA")}.` : ""} Code de retrait : ${p.pickup_code}.` +
    `${m.tenant.pickup_address ? ` Retrait : ${m.tenant.pickup_address}.` : ""} ${m.tenant.name}`;

  return (
    <>
      <ErrorBox error={ships.error} onRetry={ships.reload} />
      {ships.loading && !ships.data ? <Loading /> : (
        <>
          <div className="chips" aria-label="Envois">
            {list.map((s) => (
              <button key={s.id} type="button" aria-selected={sel === s.id} onClick={() => setSel(s.id)}>
                {s.code} · {lineOf(s.line_id)?.origin_country ?? ""} · {s.status === "arrive" ? "arrivé" : s.mode === "bateau" ? "en mer" : "en route"}</button>
            ))}
            <button type="button" className="dashed" aria-selected={sel === "new"} onClick={() => setSel("new")}>+ Nouvel envoi</button>
          </div>
          {sel === "new" || !ship ? <NewShipment onDone={(id) => { ships.reload(); setSel(id); toast("Envoi créé : les clients voient « En route »"); }} /> : (
            <ShipmentView key={ship.id} ship={ship} route={lineOf(ship.line_id) ? lineLabel(lineOf(ship.line_id)!.origin_country) : ""} message={message} onChanged={ships.reload} />
          )}
        </>
      )}
    </>
  );

  function ShipmentView({ ship, route, message, onChanged }: { ship: Shipment; route: string; message: (p: Parcel) => string; onChanged: () => void }) {
    const parcels = useLoad(() => tenantParcels(m.tenant_id, { shipment: ship.id }), [ship.id]);
    const [pick, setPick] = useState<Set<string> | null>(null);
    const act = useAction();
    const rows = parcels.data ?? [];
    const waiting = rows.filter((p) => p.status === "en_route");
    useEffect(() => { if (parcels.data && pick === null) setPick(new Set(waiting.map((p) => p.id))); }, [parcels.data]); // eslint-disable-line
    const chosen = pick ?? new Set<string>();
    const totalKg = rows.reduce((s, p) => s + Number(p.weight_kg ?? 0), 0);
    const clients = new Set(rows.map((p) => p.client_phone || p.id)).size;
    const arrived = ship.status === "arrive";

    const confirm = () => act.run(async () => {
      if (!chosen.size) throw new Error("Cochez au moins un colis.");
      await arriveShipment(ship.id, [...chosen]);
      toast("Arrivée confirmée : chaque client a son code de retrait");
      parcels.reload(); onChanged(); setPick(new Set());
    });

    return (
      <>
        <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
          <div><span className="small muted">{route} · {MODE_LABEL[ship.mode].toLowerCase()} · parti le {dateFr(ship.departed_on)}</span>
            <h1 style={{ marginTop: 4 }}>L'envoi {ship.code} {arrived ? `est arrivé à ${m.tenant.city || "Bamako"}` : ship.mode === "bateau" ? "est en mer" : "est en route"}</h1></div>
          <span className={"pill " + (arrived ? "green" : "blue")} style={{ fontSize: 14, padding: "6px 14px" }}>{rows.length} colis · {kg(Math.round(totalKg * 10) / 10)} · {clients} client{clients > 1 ? "s" : ""}</span>
        </div>
        <ErrorBox error={parcels.error ?? act.error} onRetry={parcels.error ? parcels.reload : undefined} />
        {parcels.loading && !parcels.data ? <Loading /> : (
          <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
            <div className="card tablecard" style={{ flex: "2 1 520px" }}>
              <div className="tc-head row between wrap"><b>{waiting.length ? "Clients à prévenir" : "Colis de cet envoi"}</b>
                {waiting.length > 0 && <label className="check"><input type="checkbox" checked={chosen.size === waiting.length} onChange={(e) => setPick(new Set(e.target.checked ? waiting.map((p) => p.id) : []))} /> Tout sélectionner</label>}</div>
              <div className="scroll-x">
                <table className="tbl cards">
                  <thead><tr><th></th><th>CLIENT</th><th>TÉLÉPHONE</th><th>POIDS</th><th>À PAYER</th><th>{waiting.length ? "N°" : "CODE"}</th><th></th></tr></thead>
                  <tbody>{rows.map((p) => (
                    <tr key={p.id}>
                      <td className="act" style={{ width: 30 }}>{p.status === "en_route"
                        ? <input type="checkbox" className="cbox" checked={chosen.has(p.id)} aria-label={`Prévenir ${p.client_name || p.number}`} onChange={(e) => { const s = new Set(chosen); e.target.checked ? s.add(p.id) : s.delete(p.id); setPick(s); }} />
                        : <StatusPill s={p.status} />}</td>
                      <td className="full">{p.client_name || (p.client_phone ? "Sans compte" : <span style={{ color: "var(--red)" }}>Non identifié</span>)}<span className="small muted"> · n°{p.number}</span></td>
                      <td data-l="TÉLÉPHONE" className="mono small">{showPhone(p.client_phone) || "—"}</td>
                      <td data-l="POIDS">{kg(p.weight_kg)}</td>
                      <td data-l="À PAYER">{p.amount_due != null ? money(p.amount_due) : "—"}</td>
                      <td data-l="CODE" className="mono"><b>{p.pickup_code ?? p.number}</b></td>
                      <td className="act">{p.status === "arrive" && p.client_phone && <a className="btn sm green" target="_blank" rel="noreferrer" href={waLink(p.client_phone, message(p))}>WhatsApp</a>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
            <div className="stack" style={{ flex: "1 1 320px", minWidth: 0, gap: 16 }}>
              <div className="card" style={{ padding: 18, gap: 12 }}>
                <b style={{ fontSize: 16 }}>Message envoyé</b>
                <span className="small muted">Le client le reçoit dans l'application. Le bouton WhatsApp l'envoie aussi depuis votre téléphone.</span>
                <div className="bubble">Bonjour <b>{"{prénom}"}</b>, votre colis <b>n°{"{numéro}"}</b> ({"{poids}"}) est arrivé à {m.tenant.city || "Bamako"}. À payer au retrait : <b>{"{montant}"}</b>. Code de retrait : <b>{"{code}"}</b>.{m.tenant.pickup_address ? ` Retrait ${m.tenant.pickup_address}.` : ""}</div>
              </div>
              {waiting.length > 0 && (
                <div className="card" style={{ background: "var(--navy)", color: "#fff", padding: 18, gap: 12 }}>
                  <span style={{ fontSize: 14, color: "#c9d2f2" }}>{chosen.size} colis seront marqués arrivés, chacun avec son code de retrait.</span>
                  <button type="button" className="btn orange lg" disabled={act.busy || !chosen.size} onClick={confirm}>{act.busy ? "Un instant…" : "Confirmer l'arrivée et prévenir"}</button>
                </div>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  function NewShipment({ onDone }: { onDone: (id: string) => void }) {
    const active = (lines ?? []).filter((l) => l.active);
    const [lineId, setLineId] = useState("");
    const line = active.find((l) => l.id === lineId) ?? active[0];
    const modes = (line?.line_modes ?? []).filter((x) => x.active);
    const [mode, setMode] = useState<Mode | "">("");
    const md = (mode || modes[0]?.mode || "express") as Mode;
    const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
    const stock = useLoad(() => tenantParcels(m.tenant_id, { status: ["entrepot"] }), [m.tenant_id]);
    const avail = useMemo(() => (stock.data ?? []).filter((p) => p.line_id === line?.id && p.mode === md), [stock.data, line?.id, md]);
    const [pick, setPick] = useState<Set<string>>(new Set());
    useEffect(() => setPick(new Set(avail.map((p) => p.id))), [avail]);
    const act = useAction();
    const kgs = avail.filter((p) => pick.has(p.id)).reduce((s, p) => s + Number(p.weight_kg ?? 0), 0);

    return (
      <>
        <div className="phead"><span className="small muted">Les colis choisis passent « En route » pour les clients</span><h1 style={{ marginTop: 4 }}>Nouvel envoi</h1></div>
        {!line ? <div className="card">Aucune ligne ouverte.</div> : (
          <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
            <div className="card tablecard" style={{ flex: "2 1 520px" }}>
              <div className="tc-head row between wrap"><b>Colis à l'entrepôt · {line.origin_city} · {MODE_LABEL[md]}</b>
                {avail.length > 0 && <label className="check"><input type="checkbox" checked={pick.size === avail.length} onChange={(e) => setPick(new Set(e.target.checked ? avail.map((p) => p.id) : []))} /> Tout sélectionner</label>}</div>
              {stock.loading && !stock.data ? <Loading /> : !avail.length ? <div className="empty">Aucun colis à l'entrepôt pour cette ligne et ce mode.</div> : (
                <table className="tbl cards">
                  <thead><tr><th></th><th>N°</th><th>CLIENT</th><th>POIDS</th><th>REÇU LE</th></tr></thead>
                  <tbody>{avail.map((p) => (
                    <tr key={p.id}>
                      <td className="act" style={{ width: 30 }}><input type="checkbox" className="cbox" checked={pick.has(p.id)} aria-label={`Colis ${p.number}`} onChange={(e) => { const s = new Set(pick); e.target.checked ? s.add(p.id) : s.delete(p.id); setPick(s); }} /></td>
                      <td className="mono">{p.number}</td>
                      <td className="full">{p.client_name || showPhone(p.client_phone) || <span style={{ color: "var(--red)" }}>Non identifié</span>}</td>
                      <td data-l="POIDS">{kg(p.weight_kg)}</td>
                      <td data-l="REÇU LE">{dateFr(p.received_at.slice(0, 10))}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </div>
            <div className="card" style={{ flex: "1 1 300px", padding: 18, gap: 12 }}>
              <label className="field">Ligne<select value={line.id} onChange={(e) => { setLineId(e.target.value); setMode(""); }}>
                {active.map((l) => <option key={l.id} value={l.id}>{lineLabel(l.origin_country)} · {l.origin_city}</option>)}</select></label>
              <label className="field">Mode<select value={md} onChange={(e) => setMode(e.target.value as Mode)}>
                {modes.map((x) => <option key={x.id} value={x.mode}>{MODE_LABEL[x.mode]} · {x.delay_label}</option>)}</select></label>
              <label className="field">Date de départ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
              <ErrorBox error={act.error} />
              <button type="button" className="btn orange lg" disabled={act.busy || !pick.size}
                onClick={() => act.run(async () => onDone(await createShipment(m.tenant_id, line.id, md, date, [...pick])))}>
                {act.busy ? "Création…" : `Créer l'envoi · ${pick.size} colis · ${kg(Math.round(kgs * 10) / 10)}`}</button>
              <span className="small muted">Le code de l'envoi (AIR-…, FRT-…, MER-…) est donné automatiquement.</span>
            </div>
          </div>
        )}
      </>
    );
  }
}
