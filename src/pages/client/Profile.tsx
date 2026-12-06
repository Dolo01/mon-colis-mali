import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { signOut, updateMyName, updateMyPrefs } from "../../lib/api";
import { showPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Profile, UiStyle } from "../../lib/types";
import { CHead, ClientShell, ErrorBox, useAction, useToast } from "../../ui";
import { ChangePasswordForm } from "../../ui-extra";

/** Mon profil (maquette « client-profil »). */
export default function ClientProfile() {
  const { me, reload } = useSession();
  const p = me!.profile;
  const [name, setName] = useState(p.full_name);
  const act = useAction();
  const toast = useToast();
  const go = useNavigate();

  const save = (patch: Partial<Pick<Profile, "ui_style" | "notify_whatsapp" | "notify_sms">>) =>
    act.run(async () => { await updateMyPrefs(p.id, patch); await reload(); toast("Enregistré"); });
  const saveName = () => {
    const n = name.trim();
    if (n.length < 2 || n === p.full_name) return setName(p.full_name);
    act.run(async () => { await updateMyName(p.id, n); await reload(); toast("Nom enregistré"); });
  };

  return (
    <ClientShell>
      <CHead title="Mon profil" sub={`${p.full_name} · ${showPhone(p.phone)}`} back={{ to: "/c", label: "Mes colis" }} />
      <div className="cbody">
        <ErrorBox error={act.error} />
        <section className="card ccard">
          <b className="ctitle">Mes informations</b>
          <label className="field">Nom complet<input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} autoComplete="name" /></label>
          <div className="row between" style={{ fontSize: 15 }}><span>Numéro : {showPhone(p.phone)}</span>
            <button type="button" className="btn link" style={{ textDecoration: "none" }} onClick={() => toast("Pour changer de numéro, contactez votre transitaire : c'est votre identifiant.")}>Changer</button></div>
        </section>
        <section className="card ccard">
          <b className="ctitle">Style de l'application</b>
          {(["classique", "billet"] as UiStyle[]).map((s) => (
            <label key={s} className={"pick" + (p.ui_style === s ? " on" : "")}>
              <input type="radio" name="style" checked={p.ui_style === s} disabled={act.busy} onChange={() => save({ ui_style: s })} />
              <span className="grow"><b style={{ display: "block" }}>{s === "classique" ? "Classique" : "Billet d'avion"}</b>
                <span className="small muted">{s === "classique" ? "Listes claires et simples" : "Chaque colis comme une carte d'embarquement"}</span></span>
              {s === "classique"
                ? <span className="mini-c" aria-hidden="true"><i /><i /><i /></span>
                : <span className="mini-b" aria-hidden="true"><span>CAN→BKO</span><i /></span>}
            </label>
          ))}
          <span className="small muted">Tous vos colis, chez tous vos transitaires, s'affichent dans ce style.</span>
        </section>
        <section className="card ccard">
          <b className="ctitle">Messages</b>
          <label className="row between" style={{ fontSize: 15 }}>Recevoir par WhatsApp <input className="cbox" type="checkbox" checked={p.notify_whatsapp} disabled={act.busy} onChange={(e) => save({ notify_whatsapp: e.target.checked })} /></label>
          <label className="row between" style={{ fontSize: 15 }}>Recevoir par SMS si pas de WhatsApp <input className="cbox" type="checkbox" checked={p.notify_sms} disabled={act.busy} onChange={(e) => save({ notify_sms: e.target.checked })} /></label>
        </section>
        <section className="card ccard">
          <b className="ctitle">Mot de passe</b>
          <ChangePasswordForm onDone={() => toast("Mot de passe changé")} />
        </section>
        <button type="button" className="btn ghost block cfoot" style={{ color: "var(--red)" }} onClick={async () => { await signOut(); go("/connexion"); }}>Se déconnecter</button>
      </div>
    </ClientShell>
  );
}
