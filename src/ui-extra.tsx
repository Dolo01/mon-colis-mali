import { useState, type FormEvent } from "react";
import { changePassword, parcelReceipt, passwordChanged, resetPassword, setTenantLogo, uploadLogo } from "./lib/api";
import { shrinkLogo } from "./lib/image";
import { dateFr, kg, lineLabel, MODE_LABEL, money, PAY_LABEL, showPhone, timeFr, waLink } from "./lib/format";
import { useSession } from "./lib/session";
import type { Receipt } from "./lib/types";
import { ErrorBox, Loading, Modal, useAction, useLoad } from "./ui";

/** Bouton « Réinitialiser le mot de passe » : confirmation, puis mot de passe provisoire à envoyer par WhatsApp. */
export function ResetPasswordButton({ phone, name, tenantId, className = "btn sm ghost nowrap" }: { phone: string; name: string; tenantId?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>Mot de passe oublié</button>
      {open && <ResetPasswordModal phone={phone} name={name} tenantId={tenantId} onClose={() => setOpen(false)} />}
    </>
  );
}

function ResetPasswordModal({ phone, name, tenantId, onClose }: { phone: string; name: string; tenantId?: string; onClose: () => void }) {
  const act = useAction();
  const [pw, setPw] = useState<string | null>(null);
  const first = name.split(" ")[0] || "";
  const msg = pw ? `Bonjour ${first}, voici votre nouveau mot de passe provisoire pour Mon Colis Mali : ${pw}\nConnectez-vous avec votre numéro, puis choisissez un nouveau mot de passe.\nhttps://mon-colis-mali.vercel.app/connexion` : "";
  return (
    <Modal title="Mot de passe oublié" onClose={onClose}>
      {!pw ? (
        <div className="stack" style={{ gap: 14 }}>
          <p style={{ margin: 0 }}>Créer un nouveau mot de passe provisoire pour <b>{name || showPhone(phone)}</b> ({showPhone(phone)}) ?</p>
          <span className="small muted">L'ancien mot de passe ne marchera plus. À sa prochaine connexion, la personne devra choisir son propre mot de passe.</span>
          <ErrorBox error={act.error} />
          <button type="button" className="btn orange lg" disabled={act.busy}
            onClick={() => act.run(async () => { const r = await resetPassword(phone, tenantId); setPw(r.temp_password); })}>
            {act.busy ? "Un instant…" : "Créer le mot de passe provisoire"}</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <p style={{ margin: 0 }}>Envoyez-le maintenant. <b>Il ne sera plus affiché.</b></p>
          <div className="secret">{pw}</div>
          <a className="btn green lg" href={waLink(phone, msg)} target="_blank" rel="noreferrer">Envoyer par WhatsApp</a>
          <button type="button" className="btn ghost" onClick={onClose}>Fermer</button>
        </div>
      )}
    </Modal>
  );
}

/** Après une réinitialisation : le client choisit son propre mot de passe avant d'entrer. */
export function NewPasswordScreen() {
  const { reload } = useSession();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const act = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (pw.length < 6) throw new Error("Le mot de passe doit faire au moins 6 caractères.");
      if (pw !== pw2) throw new Error("Les deux mots de passe ne sont pas identiques.");
      await changePassword(pw);
      await passwordChanged();
      await reload();
    });
  };
  return (
    <div className="center-screen" style={{ padding: 16 }}>
      <form className="card" style={{ width: "100%", maxWidth: 420, padding: 24, gap: 14 }} onSubmit={submit}>
        <span className="logo-txt" style={{ color: "var(--navy)" }}>Mon Colis <span>Mali</span></span>
        <div><h1>Choisissez votre mot de passe</h1><p className="muted" style={{ margin: "6px 0 0" }}>Vous vous êtes connecté avec un mot de passe provisoire. Choisissez-en un que vous seul connaissez.</p></div>
        <label className="field">Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <label className="field">Confirmer<input type="password" autoComplete="new-password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        <ErrorBox error={act.error} />
        <button className="btn orange lg" disabled={act.busy}>{act.busy ? "Un instant…" : "Enregistrer et continuer"}</button>
      </form>
    </div>
  );
}

/** Changer son propre mot de passe (profil). */
export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const act = useAction();
  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); act.run(async () => {
      if (pw.length < 6) throw new Error("Le mot de passe doit faire au moins 6 caractères.");
      if (pw !== pw2) throw new Error("Les deux mots de passe ne sont pas identiques.");
      await changePassword(pw); setPw(""); setPw2(""); onDone();
    }); }}>
      <label className="field">Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label className="field">Confirmer<input type="password" autoComplete="new-password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      <ErrorBox error={act.error} />
      <button className="btn" disabled={act.busy}>{act.busy ? "Un instant…" : "Changer mon mot de passe"}</button>
    </form>
  );
}

/** Reçu de retrait d'un colis remis : à l'écran et à imprimer. */
export function ReceiptModal({ parcelId, onClose }: { parcelId: string; onClose: () => void }) {
  const r = useLoad(() => parcelReceipt(parcelId), [parcelId]);
  return (
    <Modal title="Reçu de retrait" onClose={onClose}>
      <ErrorBox error={r.error} onRetry={r.reload} />
      {r.loading && !r.data ? <Loading /> : r.data && <>
        <ReceiptView r={r.data} />
        <button type="button" className="btn lg noprint" onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
      </>}
    </Modal>
  );
}

export function ReceiptView({ r }: { r: Receipt }) {
  const at = r.delivered_at;
  return (
    <div className="receipt printme">
      <div className="rc-head">
        <div><b className="rc-name">{r.tenant}</b><span>{[r.address, r.city].filter(Boolean).join(", ")}</span>{r.whatsapp && <span>WhatsApp {showPhone(r.whatsapp)}</span>}</div>
        <div className="rc-no"><span>REÇU</span><b>N° {r.number}</b></div>
      </div>
      <div className="rc-paid"><span>Payé</span><b>{r.amount != null ? money(r.amount).replace(" F", " FCFA") : "—"}</b><span>{r.method ? PAY_LABEL[r.method as keyof typeof PAY_LABEL] ?? r.method : ""}</span></div>
      <dl className="rc-grid">
        <dt>Client</dt><dd>{r.client_name || "—"}{r.client_phone ? ` · ${showPhone(r.client_phone)}` : ""}</dd>
        <dt>Colis</dt><dd>N° {r.number}{r.description ? ` · ${r.description}` : ""}</dd>
        <dt>Trajet</dt><dd>{lineLabel(r.origin)} · {MODE_LABEL[r.mode]}</dd>
        <dt>Poids</dt><dd>{[kg(r.weight_kg), r.volume_m3 ? `${String(r.volume_m3).replace(".", ",")} m³` : "", r.cartons > 1 ? `${r.cartons} cartons` : ""].filter(Boolean).join(" · ") || "—"}</dd>
        <dt>Reçu à l'entrepôt</dt><dd>{dateFr(r.received_at.slice(0, 10))}</dd>
        {r.arrived_at && <><dt>Arrivé au Mali</dt><dd>{dateFr(r.arrived_at.slice(0, 10))}</dd></>}
        <dt>Remis le</dt><dd>{dateFr(at.slice(0, 10))} à {timeFr(at)}</dd>
        <dt>Remis par</dt><dd>{r.agent}</dd>
      </dl>
      <p className="rc-foot">Colis remis contre le code de retrait du client. Merci de votre confiance. · Mon Colis Mali</p>
    </div>
  );
}

/** Changer le logo : photo du téléphone / de l'ordinateur, ou lien d'une image sur Internet. */
export function LogoPicker({ tenantId, name, current, onClose, onDone }: { tenantId: string; name: string; current: string | null; onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<string | null>(current);
  const act = useAction();
  const pickFile = (f: File | null) => { setFile(f); setLink(""); setPreview(f ? URL.createObjectURL(f) : current); };
  const linkOk = /^https:\/\/\S+$/i.test(link.trim());
  const save = () => act.run(async () => {
    let url: string | null = null;
    if (file) url = await uploadLogo(tenantId, await shrinkLogo(file));
    else if (link.trim()) {
      if (!linkOk) throw new Error("Le lien doit commencer par https://");
      // On vérifie que le lien affiche bien une image, puis on la copie chez nous si le site l'autorise.
      const ok = await new Promise<boolean>((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = link.trim(); });
      if (!ok) throw new Error("Ce lien n'affiche pas d'image. Copiez l'adresse de l'image elle-même (clic droit ou appui long → « Copier l'adresse de l'image »).");
      try {
        const res = await fetch(link.trim());
        if (!res.ok) throw new Error();
        url = await uploadLogo(tenantId, await shrinkLogo(new File([await res.blob()], "logo")));
      } catch { url = link.trim(); }   // le site refuse la copie : on garde le lien tel quel
    } else throw new Error("Choisissez une image ou collez un lien.");
    await setTenantLogo(tenantId, url);
    onDone();
  });
  return (
    <Modal title="Changer le logo" onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 14 }}>
          <span className="avatar lg" style={{ width: 84, height: 84 }}>{preview ? <img src={preview} alt="" onError={() => setPreview(null)} /> : name.slice(0, 2).toUpperCase()}</span>
          <span className="small muted">Le logo apparaît dans votre espace, sur la page d'inscription des clients et sur leurs colis. Une image carrée sur fond blanc ou transparent rend le mieux.</span>
        </div>
        <label className="field">Depuis votre téléphone ou ordinateur
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} /></label>
        <div className="row" style={{ gap: 10, alignItems: "center" }}><hr style={{ flex: 1, border: 0, borderTop: "1px solid var(--line)" }} /><span className="small muted">ou</span><hr style={{ flex: 1, border: 0, borderTop: "1px solid var(--line)" }} /></div>
        <label className="field">Lien d'une image sur Internet
          <input inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setFile(null); if (/^https:\/\//i.test(e.target.value.trim())) setPreview(e.target.value.trim()); }} placeholder="https://…/logo.png" /></label>
        <span className="small muted">Utilisez votre propre logo, ou une image que vous avez le droit d'utiliser.</span>
        <ErrorBox error={act.error} />
        <button type="button" className="btn orange lg" disabled={act.busy || (!file && !link.trim())} onClick={save}>{act.busy ? "Envoi…" : "Enregistrer le logo"}</button>
        {current && <button type="button" className="btn ghost" disabled={act.busy} onClick={() => act.run(async () => { await setTenantLogo(tenantId, null); onDone(); })}>Retirer le logo</button>}
      </div>
    </Modal>
  );
}
