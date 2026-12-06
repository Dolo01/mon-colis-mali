import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { photoUrl } from "./lib/api";
import { kg, MODE_LABEL, showPhone, STATUS_LABEL, STATUS_PILL } from "./lib/format";
import type { Mode, ParcelStatus } from "./lib/types";

/** Contenu du QR collé sur le carton : retrouvé à la remise. */
export const qrText = (slug: string, number: number) => `MCM:${slug}:${number}`;
export const parseQr = (t: string) => { const m = /^MCM:[^:]+:(\d+)$/.exec(t.trim()); return m ? Number(m[1]) : null; };

export function QrImg({ text, size = 96 }: { text: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(text, { margin: 1, width: size * 2, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(null)); }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt={`QR code ${text}`} /> : <span style={{ width: size, height: size, display: "inline-block" }} />;
}

export function StatusPill({ s }: { s: ParcelStatus }) {
  return <span className={"pill " + STATUS_PILL[s]}>{STATUS_LABEL[s]}</span>;
}

/** Photo privée du colis (lien signé), ou carton dessiné. */
export function ParcelPhoto({ path, size = 80 }: { path: string | null; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; if (path) photoUrl(path).then((u) => on && setUrl(u)); return () => { on = false; }; }, [path]);
  return (
    <span className="pphoto" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="Photo du colis" /> : (
        <svg width={size * 0.42} height={size * 0.42} viewBox="0 0 24 24" fill="none" stroke="#6b4a2e" strokeWidth="1.8" strokeLinejoin="round" aria-label="Colis"><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M3 7l9 4 9-4M12 11v10" /></svg>
      )}
    </span>
  );
}

/** Étiquette à coller sur le carton (imprimable). */
export function Label({ slug, number, name, phone, route, mode, weight, tenant }: {
  slug: string; number: number | null; name: string; phone: string; route: string; mode: Mode; weight: number | null; tenant: string;
}) {
  return (
    <div className="plabel">
      {number != null ? <QrImg text={qrText(slug, number)} size={80} /> : <span className="qrph">QR</span>}
      <span className="stack" style={{ gap: 2, fontSize: 13 }}>
        <b style={{ fontSize: 18 }}>N° {number ?? "…"}</b>
        <span>{name || "Non identifié"}{phone ? ` · ${showPhone(phone)}` : ""}</span>
        <span>{route.toUpperCase()} · {MODE_LABEL[mode].replace("Avion ", "").toUpperCase()}{weight != null ? ` · ${kg(weight)}` : ""}</span>
        <span className="muted">{tenant}</span>
      </span>
    </div>
  );
}
