import { useNavigate } from "react-router-dom";
import { signOut, updateMyPrefs } from "../../lib/api";
import { showPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Profile, UiStyle } from "../../lib/types";
import { ClientShell, ErrorBox, useAction, useToast } from "../../ui";

export default function ClientProfile() {
  const { me, reload } = useSession();
  const p = me!.profile;
  const act = useAction();
  const toast = useToast();
  const go = useNavigate();

  const save = (patch: Partial<Pick<Profile, "ui_style" | "notify_whatsapp" | "notify_sms">>) =>
    act.run(async () => { await updateMyPrefs(p.id, patch); await reload(); toast("Enregistré"); });

  return (
    <ClientShell>
      <header className="chead"><h1>Mon profil</h1><p>{p.full_name} · <span className="mono">{showPhone(p.phone)}</span></p></header>
      <div className="cbody">
        <ErrorBox error={act.error} />
        <section className="card">
          <b>Style de l'application</b>
          {(["classique", "billet"] as UiStyle[]).map((s) => (
            <label key={s} className={"pick" + (p.ui_style === s ? " on" : "")}>
              <input type="radio" name="style" checked={p.ui_style === s} disabled={act.busy} onChange={() => save({ ui_style: s })} />
              <span><b style={{ display: "block" }}>{s === "classique" ? "Classique" : "Billet d'avion"}</b>
                <span className="small muted">{s === "classique" ? "Clair et simple" : "Vos colis présentés comme des billets"}</span></span>
            </label>
          ))}
        </section>
        <section className="card">
          <b>Être prévenu</b>
          <label className="check"><input type="checkbox" checked={p.notify_whatsapp} disabled={act.busy} onChange={(e) => save({ notify_whatsapp: e.target.checked })} /> Par WhatsApp</label>
          <label className="check"><input type="checkbox" checked={p.notify_sms} disabled={act.busy} onChange={(e) => save({ notify_sms: e.target.checked })} /> Par SMS</label>
          <span className="small muted">Arrivée du colis, code de retrait, réponses à vos réclamations.</span>
        </section>
        <button type="button" className="btn ghost" onClick={async () => { await signOut(); go("/connexion"); }}>Se déconnecter</button>
      </div>
    </ClientShell>
  );
}
