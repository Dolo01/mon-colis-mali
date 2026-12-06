import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createParcel, findClients, tenantDeclarations, tenantParcels } from "../../lib/api";
import { dayFr, kg, lineLabel, MODE_LABEL, money, normPhone, num, priceFor, showPhone, volumeM3, waLink } from "../../lib/format";
import { shrinkPhoto } from "../../lib/image";
import type { ClientHit, Mode, Parcel } from "../../lib/types";
import { ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";
import { Label } from "../../ui-parcel";
import { useTr } from "./Layout";
import { EditParcel } from "./EditParcel";

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

/** Enregistrer un colis reçu à l'entrepôt (maquette « tr-reception »). */
export default function TrReception() {
  const { m, lines } = useTr();
  const toast = useToast();
  const active = (lines ?? []).filter((l) => l.active);
  const [lineId, setLineId] = useState<string>("");
  const line = active.find((l) => l.id === lineId) ?? active[0];
  const modes = (line?.line_modes ?? []).filter((x) => x.active);

  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[] | null>(null);
  const [who, setWho] = useState<{ id: string | null; name: string; phone: string; decl: ClientHit["decl"] } | null>(null);
  const [f, setF] = useState({ weight: "", cartons: "1", dims: "", mode: "" as Mode | "", description: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);
  const [wa, setWa] = useState(false);
  const [saved, setSaved] = useState<Parcel | null>(null);
  const [declOk, setDeclOk] = useState(false);
  const [editing, setEditing] = useState<Parcel | null>(null);
  const search = useAction();
  const save = useAction();
  const today = useLoad(() => tenantParcels(m.tenant_id, { since: startOfDay(), limit: 100 }), [m.tenant_id]);
  const decls = useLoad(() => tenantDeclarations(m.tenant_id), [m.tenant_id]);

  useEffect(() => { if (!photo) return setPreview(null); const u = URL.createObjectURL(photo); setPreview(u); return () => URL.revokeObjectURL(u); }, [photo]);
  const mode: Mode = (f.mode || modes[0]?.mode || "express") as Mode;
  const lm = modes.find((x) => x.mode === mode);
  const weight = num(f.weight);
  const cartons = Math.max(1, Math.round(num(f.cartons) ?? 1));
  const volume = volumeM3(f.dims, cartons);
  const amount = useMemo(() => priceFor(lm?.price, lm?.unit ?? "kg", weight, volume), [lm, weight, volume]);

  const doSearch = (e?: FormEvent) => {
    e?.preventDefault();
    setSaved(null);
    search.run(async () => {
      const r = await findClients(m.tenant_id, q);
      setHits(r);
      if (r.length === 1) pick(r[0]!);
      else setWho(null);
    });
  };
  const pick = (h: ClientHit) => {
    setWho({ id: h.id, name: h.full_name, phone: h.phone, decl: h.decl ?? null }); setDeclOk(false);
    if (h.decl) { setF((x) => ({ ...x, mode: h.decl!.mode, description: h.decl!.description })); if (h.decl.line_id !== line?.id) setLineId(h.decl.line_id); }
  };
  const digits = q.replace(/\D/g, "");
  const unknownPhone = !who && hits !== null && digits.length >= 8 ? normPhone(q) : null;

  const reset = () => { setQ(""); setHits(null); setWho(null); setF({ weight: "", cartons: "1", dims: "", mode: "", description: "" }); setPhoto(null); };

  const submit = () => save.run(async () => {
    if (!line) throw new Error("Aucune ligne ouverte.");
    if (weight == null && mode !== "bateau") throw new Error("Indiquez le poids du colis.");
    const phone = who?.phone ?? unknownPhone ?? "";
    const p = await createParcel({
      tenant_id: m.tenant_id, line_id: line.id, mode, client_id: who?.id ?? null, client_phone: phone, client_name: who?.name ?? "",
      declaration_id: who?.decl?.id ?? null, description: f.description.trim(), weight_kg: weight, cartons, dims: f.dims.trim(), volume_m3: volume, amount_due: amount,
    }, photo ? await shrinkPhoto(photo) : null, notify);
    setSaved(p);
    toast(`Colis n°${p.number} enregistré`);
    if (wa && phone) window.open(waLink(phone, `Bonjour${who?.name ? " " + who.name.split(" ")[0] : ""}, votre colis n°${p.number}${weight != null ? ` (${kg(weight)})` : ""} a été enregistré chez ${m.tenant.name} à ${line.origin_city}.`), "_blank");
    today.reload(); decls.reload();
  });

  const shownName = saved ? saved.client_name : who?.name ?? "";
  const shownPhone = saved ? saved.client_phone : who?.phone ?? unknownPhone ?? "";

  return (
    <>
      <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
        <div><span className="small muted">Réception à l'entrepôt</span><h1 style={{ marginTop: 4 }}>Enregistrer un colis</h1></div>
        {active.length > 0 && (
          <label className="row wrap" style={{ fontSize: 14, fontWeight: 700, maxWidth: "100%", minWidth: 0 }}>Entrepôt
            <select className="input" style={{ width: "auto", minWidth: 0, maxWidth: "100%", flex: "0 1 auto", fontWeight: 600 }} value={line?.id} onChange={(e) => { setLineId(e.target.value); setF({ ...f, mode: "" }); }}>
              {active.map((l) => <option key={l.id} value={l.id}>{l.origin_city} · {lineLabel(l.origin_country)}</option>)}
            </select></label>
        )}
      </div>

      {!lines ? <Loading /> : !line ? <div className="card">Aucune ligne ouverte : demandez à Mon Colis Mali d'en créer une.</div> : (
        <>
          <form className="card scanbar" onSubmit={doSearch}>
            <label htmlFor="scan" style={{ fontWeight: 700, fontSize: 15 }}>Téléphone, nom ou n° de suivi écrit sur le colis</label>
            <input id="scan" className="input mono" value={q} onChange={(e) => setQ(e.target.value)} placeholder="76 11 22 33" autoComplete="off" />
            <button className="btn" disabled={search.busy}>{search.busy ? "…" : "Chercher"}</button>
          </form>
          <ErrorBox error={search.error} />

          <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
            <div className="card" style={{ flex: "2 1 520px", padding: 22, gap: 18 }}>
              {hits && hits.length > 1 && !who && (
                <div className="stack" style={{ gap: 8 }}>
                  <b>Plusieurs clients correspondent :</b>
                  {hits.map((h) => <button key={h.id} type="button" className="pick" onClick={() => pick(h)}><span className="grow"><b>{h.full_name}</b> · {showPhone(h.phone)}{h.decl ? <span className="small muted"> · a déclaré « {h.decl.description || h.decl.tracking_no} »</span> : null}</span></button>)}
                </div>
              )}
              {who && (
                <div className="found">
                  <div className="grow" style={{ minWidth: 220 }}><b style={{ fontSize: 15 }}>Client trouvé : {who.name} · {showPhone(who.phone)}</b>
                    {who.decl && <span className="small" style={{ display: "block", color: "#2c5a48" }}>A déclaré « {who.decl.description || who.decl.tracking_no} », mode {MODE_LABEL[who.decl.mode]}. {declOk ? "Ce colis sera relié à sa déclaration." : "Ce colis correspond ?"}</span>}</div>
                  {who.decl && !declOk && <span className="row"><button type="button" className="btn sm green" onClick={() => setDeclOk(true)}>Oui</button>
                    <button type="button" className="btn sm ghost" onClick={() => setWho({ ...who, decl: null })}>Non, nouveau colis</button></span>}
                </div>
              )}
              {hits && !hits.length && (unknownPhone
                ? <div className="note">Aucun compte avec ce numéro. Le colis est quand même enregistré avec <b>{showPhone(unknownPhone)}</b> : la personne le retrouvera en s'inscrivant avec ce numéro.</div>
                : <div className="note">Personne trouvé. Le colis sera enregistré comme <b>non identifié</b> ; vous pourrez l'attribuer plus tard.</div>)}

              <div className="grid4">
                <label className="field">Poids (kg)<input inputMode="decimal" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} placeholder="2,4" /></label>
                <label className="field">Cartons<input inputMode="numeric" value={f.cartons} onChange={(e) => setF({ ...f, cartons: e.target.value })} /></label>
                <label className="field">Dimensions (cm)<input value={f.dims} onChange={(e) => setF({ ...f, dims: e.target.value })} placeholder="40 × 30 × 15" /></label>
                <label className="field">Mode<select value={mode} onChange={(e) => setF({ ...f, mode: e.target.value as Mode })}>
                  {modes.map((x) => <option key={x.id} value={x.mode}>{MODE_LABEL[x.mode]}</option>)}</select></label>
              </div>
              <label className="field">Contenu (facultatif)<input value={f.description} maxLength={200} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="2 paires de chaussures" /></label>
              <div className="small muted">À payer au retrait : <b style={{ color: "var(--ink)" }}>{amount != null ? money(amount) : "—"}</b>
                {lm?.price != null ? ` (${money(lm.price)} / ${lm.unit === "m3" ? "m³" : "kg"}${lm.unit === "m3" ? (volume != null ? ` × ${String(volume).replace(".", ",")} m³` : " · indiquez les dimensions") : weight != null ? ` × ${kg(weight)}` : ""})` : " · prix de ce mode à fixer dans Paramètres"}</div>

              <div className="row wrap" style={{ gap: 14 }}>
                {preview && <img src={preview} alt="Photo du colis" className="pphoto" style={{ width: 110, height: 110, objectFit: "cover" }} />}
                <label className="addphoto">{preview ? "Changer" : "+ Photo"}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
                <div className="stack grow" style={{ gap: 10, minWidth: 220 }}>
                  <label className="check"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Prévenir le client dans l'application : « Votre colis a été enregistré chez {m.tenant.name} »</label>
                  <label className="check"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} /> Aussi par WhatsApp (ouvre WhatsApp avec le message prêt)</label>
                </div>
              </div>

              <div className="row wrap" style={{ gap: 18, borderTop: "1px solid var(--line)", paddingTop: 18 }}>
                <Label slug={m.tenant.slug} number={saved?.number ?? null} name={shownName} phone={shownPhone} route={lineLabel(line.origin_country)} mode={saved?.mode ?? mode}
                  weight={saved ? saved.weight_kg : weight} tenant={`${m.tenant.name} · ${m.tenant.pickup_address || m.tenant.city}`} />
                <div className="stack grow" style={{ gap: 10, minWidth: 200 }}>
                  <span className="small muted">Étiquette à coller sur le carton. À l'arrivée, on la scanne pour retrouver le colis.</span>
                  <ErrorBox error={save.error} />
                  <div className="row wrap">
                    <button type="button" className="btn ghost" disabled={!saved} onClick={() => window.print()}>Imprimer l'étiquette</button>
                    {saved ? <button type="button" className="btn orange" onClick={reset}>Colis suivant</button>
                      : <button type="button" className="btn orange" disabled={save.busy} onClick={submit}>{save.busy ? "Enregistrement…" : "Enregistrer le colis"}</button>}
                  </div>
                </div>
              </div>
            </div>

            <div className="stack" style={{ flex: "1 1 280px", minWidth: 0, gap: 16 }}>
            <div className="card" style={{ padding: 18, gap: 12 }}>
              <b style={{ fontSize: 16 }}>Colis déclarés par les clients · {decls.data?.length ?? 0}</b>
              <span className="small muted">Annoncés par le client, pas encore reçus. Touchez-en un quand le carton arrive : le formulaire se remplit.</span>
              {decls.loading && !decls.data ? <Loading /> : !decls.data?.length ? <span className="small muted">Aucune déclaration en attente.</span> : (
                <div className="list">{decls.data.map((d) => (
                  <button key={d.id} type="button" className="declrow" onClick={() => {
                    if (!d.client) return;
                    setSaved(null); setQ(d.client.phone); setHits([]);
                    pick({ id: d.client.id, full_name: d.client.full_name, phone: d.client.phone, decl: d });
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}>
                    <span className="grow"><b>{d.description || "Colis déclaré"}</b>
                      <span className="small muted">{d.client ? `${d.client.full_name} · ${showPhone(d.client.phone)}` : "Client"} · suivi <span className="mono">{d.tracking_no}</span> · {MODE_LABEL[d.mode]} · {dayFr(d.created_at)}{(lines ?? []).find((l) => l.id === d.line_id) ? ` · ${lineLabel((lines ?? []).find((l) => l.id === d.line_id)!.origin_country)}` : ""}</span></span>
                    <span className="muted" aria-hidden="true">›</span>
                  </button>
                ))}</div>
              )}
            </div>
            <div className="card" style={{ padding: 18, gap: 12 }}>
              <b style={{ fontSize: 16 }}>Enregistrés aujourd'hui · {today.data?.length ?? 0}</b>
              {today.loading && !today.data ? <Loading /> : !today.data?.length ? <span className="small muted">Aucun colis pour l'instant.</span> : (
                <div className="list">{today.data.map((p) => (
                  <button key={p.id} type="button" className="hitrow" style={{ fontSize: 14, color: p.client_phone ? undefined : "var(--red)", padding: "6px 0" }} onClick={() => setEditing(p)} title="Corriger ce colis">
                    <span>{p.client_phone ? `${showPhone(p.client_phone)}${p.client_name ? " · " + p.client_name : ""}` : "Non identifié"}<span className="small muted"> · n°{p.number}</span></span><span className="row" style={{ gap: 8 }}><b>{kg(p.weight_kg)}</b><span className="small" style={{ color: "var(--primary)" }}>Corriger</span></span></button>
                ))}</div>
              )}
              {editing && <EditParcel p={editing} onClose={() => setEditing(null)} onDone={(msg) => { setEditing(null); toast(msg); today.reload(); }} />}
              <span className="small muted" style={{ lineHeight: 1.5 }}>Une erreur ? Touchez le colis pour le corriger. Un numéro sans compte ? Le colis est quand même enregistré. La personne le retrouvera en s'inscrivant avec ce numéro.</span>
            </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
