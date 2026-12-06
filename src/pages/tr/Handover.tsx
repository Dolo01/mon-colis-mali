import { useEffect, useRef, useState, type FormEvent } from "react";
import { deliverParcel, findForHandover, tenantParcels } from "../../lib/api";
import { dateFr, kg, lineLabel, MODE_LABEL, money, PAY_LABEL, shortName, showPhone, timeFr, waLink } from "../../lib/format";
import type { Parcel, PayMethod } from "../../lib/types";
import { ErrorBox, Loading, Modal, useAction, useLoad, useToast } from "../../ui";
import { parseQr, ParcelPhoto, StatusPill } from "../../ui-parcel";
import { useTr } from "./Layout";
import { ReceiptModal } from "../../ui-extra";

const METHODS: PayMethod[] = ["especes", "orange_money", "moov_money", "wave", "autre"];
const today = () => new Date().toISOString().slice(0, 10);

/** Remise des colis (maquette « tr-retrait »). */
export default function TrHandover() {
  const { m, lines } = useTr();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Parcel[] | null>(null);
  const [cur, setCur] = useState<Parcel | null>(null);
  const [scan, setScan] = useState(false);
  const [rec, setRec] = useState<string | null>(null);
  const search = useAction();
  const done = useLoad(() => tenantParcels(m.tenant_id, { status: ["remis"], limit: 200 }), [m.tenant_id]);
  const todayList = (done.data ?? []).filter((p) => p.delivered_at?.slice(0, 10) === today())
    .sort((a, b) => (b.delivered_at ?? "").localeCompare(a.delivered_at ?? ""));

  const run = (text: string) => search.run(async () => {
    const r = await findForHandover(m.tenant_id, text);
    setHits(r);
    setCur(r.length === 1 ? r[0]! : null);
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim()) run(q); };
  const lineOf = (id: string) => (lines ?? []).find((l) => l.id === id);

  return (
    <>
      <div className="phead"><span className="small muted">Retrait · {m.tenant.pickup_address || m.tenant.city || "Bamako"}</span>
        <h1 style={{ marginTop: 4 }}>Remise du colis au client</h1></div>

      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <div className="stack" style={{ flex: "2 1 520px", minWidth: 0, gap: 16 }}>
          <form className="scanbar" onSubmit={submit}>
            {"BarcodeDetector" in window && <button type="button" className="btn dark" onClick={() => setScan(true)}>Scanner l'étiquette QR</button>}
            <span className="small muted">{"BarcodeDetector" in window ? "ou chercher" : "Chercher"}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Téléphone, n° de colis ou nom" aria-label="Téléphone, numéro de colis ou nom" />
            <button className="btn" disabled={search.busy}>{search.busy ? "…" : "Chercher"}</button>
          </form>
          <ErrorBox error={search.error} />

          {hits && !cur && (
            <div className="card tablecard">
              <div className="tc-head"><b>{hits.length ? `${hits.length} colis trouvé${hits.length > 1 ? "s" : ""}` : "Aucun colis trouvé"}</b></div>
              {hits.map((p) => (
                <button key={p.id} type="button" className="hitrow" onClick={() => setCur(p)}>
                  <span><b>N° {p.number}</b> · {p.client_name || showPhone(p.client_phone) || "Non identifié"}</span>
                  <StatusPill s={p.status} />
                </button>
              ))}
            </div>
          )}

          {cur && <ParcelCard key={cur.id} p={cur} route={lineOf(cur.line_id) ? lineLabel(lineOf(cur.line_id)!.origin_country) : ""}
            onBack={hits && hits.length > 1 ? () => setCur(null) : undefined}
            onDone={() => { const id = cur.id; toast(`Colis n°${cur.number} remis`); setCur(null); setHits(null); setQ(""); done.reload(); setRec(id); }} />}

          {!hits && !cur && <div className="card"><span className="muted">Scannez l'étiquette du colis ou tapez le téléphone du client, le numéro du colis ou son nom. Le client donne ensuite son code de retrait à 4 chiffres.</span></div>}
        </div>

        <div className="card" style={{ flex: "1 1 300px", padding: 18, gap: 10 }}>
          <b style={{ fontSize: 16 }}>Remis aujourd'hui · {todayList.length}</b>
          {done.loading && !done.data ? <Loading /> : !todayList.length ? <span className="small muted">Aucune remise aujourd'hui.</span> :
            todayList.map((p) => (
              <div key={p.id} className="row between" style={{ fontSize: 14 }}>
                <span>N° {p.number} · {p.client_name ? shortName(p.client_name) : showPhone(p.client_phone)}</span>
                <span className="row" style={{ gap: 8 }}><span className="mono small muted">{timeFr(p.delivered_at)}</span>
                  <button type="button" className="btn sm ghost" onClick={() => setRec(p.id)}>Reçu</button></span>
              </div>
            ))}
          <span className="small muted" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>Chaque remise garde l'heure, l'agent et le code utilisé : utile en cas de litige.</span>
        </div>
      </div>
      {rec && <ReceiptModal parcelId={rec} onClose={() => setRec(null)} />}
      {scan && <Scanner onClose={() => setScan(false)} onRead={(t) => { setScan(false); const n = parseQr(t); const v = n != null ? String(n) : t; setQ(v); run(v); }} />}
    </>
  );

  function ParcelCard({ p, route, onBack, onDone }: { p: Parcel; route: string; onBack?: () => void; onDone: () => void }) {
    const [digits, setDigits] = useState(["", "", "", ""]);
    const refs = useRef<(HTMLInputElement | null)[]>([]);
    const [method, setMethod] = useState<PayMethod>("especes");
    const act = useAction();
    const code = digits.join("");
    const ok = code.length === 4 && p.pickup_code === code;
    const wrong = code.length === 4 && !ok;

    const set = (i: number, v: string) => {
      const d = v.replace(/\D/g, "");
      if (d.length > 1) { // collé en entier
        const all = d.slice(0, 4).split(""); setDigits([0, 1, 2, 3].map((k) => all[k] ?? "")); refs.current[Math.min(all.length, 3)]?.focus(); return;
      }
      const n = [...digits]; n[i] = d; setDigits(n);
      if (d && i < 3) refs.current[i + 1]?.focus();
    };
    const resend = p.client_phone && p.pickup_code
      ? waLink(p.client_phone, `Bonjour, votre code de retrait pour le colis n°${p.number} est : ${p.pickup_code}.${p.amount_due != null ? ` À payer : ${money(p.amount_due).replace(" F", " FCFA")}.` : ""} ${m.tenant.name}`)
      : null;

    return (
      <div className="card" style={{ padding: 20, gap: 18 }}>
        <div className="row" style={{ gap: 16, alignItems: "flex-start" }}>
          <ParcelPhoto path={p.photo_path} size={88} />
          <div className="stack grow" style={{ gap: 4, minWidth: 0 }}>
            <b style={{ fontSize: 18 }}>N° {p.number} · {p.client_name || "Client sans compte"}</b>
            <span className="small muted">{[showPhone(p.client_phone), p.description, kg(p.weight_kg), route, MODE_LABEL[p.mode]].filter(Boolean).join(" · ")}</span>
            <span>{p.status === "arrive" ? <span className="pill green">Arrivé le {dateFr(p.arrived_at?.slice(0, 10))}</span> : <StatusPill s={p.status} />}</span>
          </div>
          {onBack && <button type="button" className="btn ghost sm" onClick={onBack}>Autres colis</button>}
        </div>

        {p.status !== "arrive" ? (
          <div className="err">Ce colis n'est pas encore arrivé : il ne peut pas être remis. Confirmez d'abord l'arrivée de son envoi.</div>
        ) : (
          <>
            <div className="stack" style={{ gap: 10 }}>
              <b>Code de retrait donné par le client</b>
              <div className={"codebox" + (ok ? " good" : wrong ? " bad" : "")}>
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={d}
                    aria-label={`Chiffre ${i + 1}`} onChange={(e) => set(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus(); }} />
                ))}
                {ok && <span className="pill green">Code correct</span>}
                {wrong && <span className="pill" style={{ background: "#fde8e8", color: "var(--red)" }}>Code faux</span>}
              </div>
              {resend && <a className="small" href={resend} target="_blank" rel="noreferrer">Le client a perdu son code : le renvoyer par WhatsApp</a>}
            </div>

            <div className="paybox">
              <div className="stack" style={{ gap: 4 }}><span className="small muted">À payer</span><b style={{ fontSize: 22 }}>{p.amount_due != null ? money(p.amount_due).replace(" F", " FCFA") : "—"}</b></div>
              <label className="field" style={{ minWidth: 180 }}>Reçu par
                <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                  {METHODS.map((x) => <option key={x} value={x}>{PAY_LABEL[x]}</option>)}</select></label>
            </div>
            <ErrorBox error={act.error} />
            <button type="button" className="btn orange lg" disabled={!ok || act.busy}
              onClick={() => act.run(async () => { await deliverParcel(p.id, code, method); onDone(); })}>
              {act.busy ? "Un instant…" : "Colis remis et payé"}</button>
          </>
        )}
      </div>
    );
  }
}

/** Lecture du QR de l'étiquette avec la caméra (navigateurs qui ont BarcodeDetector : Chrome Android, etc.). */
function Scanner({ onClose, onRead }: { onClose: () => void; onRead: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null; let stop = false; let timer = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop) return;
        video.current!.srcObject = stream; await video.current!.play();
        const det = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
        const tick = async () => {
          if (stop) return;
          try { const r = await det.detect(video.current); if (r[0]?.rawValue) { onRead(r[0].rawValue); return; } } catch { /* image pas prête */ }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch { setErr("Impossible d'ouvrir la caméra. Autorisez-la ou tapez le numéro du colis."); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []); // eslint-disable-line
  return (
    <Modal title="Scanner l'étiquette" onClose={onClose}>
      {err ? <div className="err">{err}</div> : <video ref={video} playsInline muted style={{ width: "100%", borderRadius: 12, background: "#000" }} />}
    </Modal>
  );
}
