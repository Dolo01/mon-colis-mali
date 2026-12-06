import { useState, type FormEvent } from "react";
import { changePassword, parcelReceipt, passwordChanged, resetPassword } from "./lib/api";
import { dateFr, kg, lineLabel, MODE_LABEL, money, PAY_LABEL, showPhone, timeFr, waLink } from "./lib/format";
import { useSession } from "./lib/session";
import type { Receipt } from "./lib/types";
import { ErrorBox, Loading, Modal, useAction, useLoad } from "./ui";

/** Bouton « Réinitialiser le mot de passe » : confirmation, puis mot de passe provisoire à envoyer par WhatsApp. */
export function ResetPasswordButton({ phone, name, tenantId, className = "btn sm ghost" }: { phone: string; name: string; tenantId?: string; className?: string }) {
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
