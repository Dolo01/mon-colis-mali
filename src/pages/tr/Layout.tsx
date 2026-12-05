import { useState, type FormEvent } from "react";
import { Outlet, useOutletContext, useParams } from "react-router-dom";
import { changePassword, finishOnboarding } from "../../lib/api";
import { useSession } from "../../lib/session";
import type { Membership, UiStyle } from "../../lib/types";
import { ErrorBox, SideShell, Wall, useAction } from "../../ui";

export interface TrCtx { m: Membership; isManager: boolean }
export const useTr = () => useOutletContext<TrCtx>();

export default function TrLayout() {
  const { tid } = useParams();
  const { me } = useSession();
  const m = me?.memberships.find((x) => x.tenant_id === tid);

  if (!m) {
    // Super admin qui n'est pas membre : pas d'accès aux colis d'un transitaire.
    return <div className="center-screen">Cet espace est réservé à l'équipe du transitaire.</div>;
  }
  if (m.must_change_password) return <Welcome m={m} />;

  const isManager = m.role === "gerant";
  const base = `/t/${m.tenant_id}`;
  return (
    <SideShell
      brand={m.tenant.name} sub={m.role === "gerant" ? "Gérant" : m.label || "Agent"} logo={m.tenant.logo_url}
      user={me!.profile.full_name}
      nav={[
        { to: base, label: "Tableau de bord", end: true },
        { to: `${base}/colis`, label: "Enregistrer un colis", soon: true },
        { to: `${base}/envois`, label: "Envois et arrivées", soon: true },
        { to: `${base}/remise`, label: "Remise des colis", soon: true },
        { to: `${base}/reclamations`, label: "Réclamations", soon: true },
        ...(isManager ? [{ to: `${base}/parametres`, label: "Paramètres" }, { to: `${base}/abonnement`, label: "Mon abonnement" }] : []),
        ...(me!.profile.platform_role === "superadmin" ? [{ to: "/admin", label: "← Super admin" }] : []),
      ]}
    >
      <Outlet context={{ m, isManager } satisfies TrCtx} />
    </SideShell>
  );
}

/** Première connexion : nouveau mot de passe + choix du style. */
function Welcome({ m }: { m: Membership }) {
  const { reload } = useSession();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [style, setStyle] = useState<UiStyle>(m.tenant.ui_style);
  const act = useAction();
  const isManager = m.role === "gerant";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (pw.length < 6) throw new Error("Le mot de passe doit faire au moins 6 caractères.");
      if (pw !== pw2) throw new Error("Les deux mots de passe ne sont pas identiques.");
      await changePassword(pw);
      await finishOnboarding(m.tenant_id, style);
      await reload();
    });
  };

  return (
    <>
      <Wall />
      <div className="auth">
        <form className="auth-box wide card" onSubmit={submit}>
          <div><span className="eyebrow">Bienvenue chez Mon Colis Mali</span>
            <h1 style={{ marginTop: 4 }}>Votre espace {m.tenant.name} est prêt</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>{isManager ? "Vous êtes le gérant." : `Vous êtes ${m.label || "agent"}.`} Deux petites choses avant de commencer.</p></div>
          <h2>1. Votre mot de passe</h2>
          <div className="row wrap">
            <label className="field grow">Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
            <label className="field grow">Encore une fois<input type="password" autoComplete="new-password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          </div>
          {isManager && (
            <>
              <h2>2. Le style de votre espace</h2>
              <div className="row wrap" role="radiogroup">
                <label className={"pick grow" + (style === "classique" ? " on" : "")} style={{ flexBasis: 220 }}>
                  <input type="radio" name="style" checked={style === "classique"} onChange={() => setStyle("classique")} />
                  <span><b style={{ display: "block" }}>Classique</b><span className="small muted">Clair, menu sur le côté</span></span></label>
                <label className={"pick grow" + (style === "billet" ? " on" : "")} style={{ flexBasis: 220 }}>
                  <input type="radio" name="style" checked={style === "billet"} onChange={() => setStyle("billet")} />
                  <span><b style={{ display: "block" }}>Billet d'avion</b><span className="small muted">Tableau des départs, colis en billets</span></span></label>
              </div>
              <span className="small muted">Vous pourrez changer plus tard dans Paramètres. Vos clients choisissent leur propre style.</span>
            </>
          )}
          <ErrorBox error={act.error} />
          <button className="btn orange" disabled={act.busy}>{act.busy ? "Un instant…" : "Entrer dans mon espace"}</button>
        </form>
      </div>
    </>
  );
}
