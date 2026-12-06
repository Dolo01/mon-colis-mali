import { useState, type FormEvent } from "react";
import { Link, Outlet, useOutletContext, useParams } from "react-router-dom";
import { changePassword, finishOnboarding, markNoticesRead, notices, tenantLines, tenantSubscription } from "../../lib/api";
import { dateFr, linesSubtitle } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Line, Membership, UiStyle } from "../../lib/types";
import { ErrorBox, SideShell, TopShell, useAction, useLoad, type NavItem } from "../../ui";

export interface TrCtx { m: Membership; isManager: boolean; lines: Line[] | null; reloadLines: () => void }
export const useTr = () => useOutletContext<TrCtx>();

export default function TrLayout() {
  const { tid } = useParams();
  const { me } = useSession();
  const m = me?.memberships.find((x) => x.tenant_id === tid);
  const lines = useLoad(() => (m ? tenantLines(m.tenant_id) : Promise.resolve([] as Line[])), [m?.tenant_id]);

  if (!m) {
    // Super admin qui n'est pas membre : pas d'accès aux colis d'un transitaire.
    return <div className="center-screen">Cet espace est réservé à l'équipe du transitaire.</div>;
  }
  if (m.must_change_password) return <Welcome m={m} />;

  const isManager = m.role === "gerant";
  const base = `/t/${m.tenant_id}`;
  const nav: NavItem[] = [
    { to: base, label: "Tableau de bord", short: "DÉPARTS", end: true },
    { to: `${base}/colis`, label: "Enregistrer un colis", short: "ENREGISTRER" },
    { to: `${base}/envois`, label: "Envois et arrivées", short: "ENVOIS" },
    { to: `${base}/remise`, label: "Remise des colis", short: "REMISE" },
    { to: `${base}/caisse`, label: "Caisse du jour", short: "CAISSE" },
    { to: `${base}/clients`, label: "Mes clients", short: "CLIENTS" },
    { to: `${base}/reclamations`, label: "Réclamations et demandes", short: "RÉCLAMATIONS" },
    ...(isManager ? [{ to: `${base}/parametres`, label: "Paramètres", short: "PARAMÈTRES" }, { to: `${base}/abonnement`, label: "Mon abonnement", short: "ABONNEMENT" }] : []),
    { to: `${base}/compte`, label: "Mon compte", short: "COMPTE" },
    ...(me!.profile.platform_role === "superadmin" ? [{ to: "/admin", label: "← Super admin", short: "SUPER ADMIN" }] : []),
  ];
  const sub = linesSubtitle([...new Set((lines.data ?? []).filter((l) => l.active).map((l) => l.origin_country))]);
  const outlet = <><NoticeBar m={m} isManager={isManager} /><Outlet context={{ m, isManager, lines: lines.data, reloadLines: lines.reload } satisfies TrCtx} /></>;

  return m.tenant.ui_style === "billet"
    ? <TopShell brand={m.tenant.name} logo={m.tenant.logo_url} nav={nav}>{outlet}</TopShell>
    : <SideShell brand={m.tenant.name} sub={sub} logo={m.tenant.logo_url} nav={nav}>{outlet}</SideShell>;
}

/** Bandeaux en haut de chaque page : abonnement qui expire et notifications de Mon Colis Mali. */
function NoticeBar({ m, isManager }: { m: Membership; isManager: boolean }) {
  const data = useLoad(async () => {
    const [sub, list] = await Promise.all([tenantSubscription(m.tenant_id), notices("tenant", m.tenant_id, 20)]);
    return { sub, list: list.filter((n) => !n.read_at) };
  }, [m.tenant_id]);
  const [hidden, setHidden] = useState<string[]>([]);
  const sub = data.data?.sub;
  const base = `/t/${m.tenant_id}`;
  const left = sub?.paid_until ? Math.ceil((new Date(sub.paid_until + "T23:59:59").getTime() - Date.now()) / 86400000) : null;
  const unread = (data.data?.list ?? []).filter((n) => !hidden.includes(n.id));
  const ok = (id: string) => { setHidden((h) => [...h, id]); markNoticesRead([id]).catch(() => {}); };
  const pay = isManager ? <Link to={`${base}/abonnement`} className="btn sm orange">Payer</Link> : <span className="small">Prévenez votre gérant.</span>;

  return (
    <>
      {left != null && left < 0 && <div className="err row between wrap noticebar">Votre abonnement a expiré le {dateFr(sub!.paid_until!)}.{pay}</div>}
      {left != null && left >= 0 && left <= 7 && <div className="note row between wrap noticebar">Votre abonnement expire {left === 0 ? "aujourd'hui" : `dans ${left} jour${left > 1 ? "s" : ""}`} ({dateFr(sub!.paid_until!)}).{pay}</div>}
      {unread.map((n) => (
        <div key={n.id} className={(n.kind === "paiement_refuse" ? "err" : "note") + " row between wrap noticebar"}>
          <span><b>{n.title}</b>{n.body ? ` · ${n.body}` : ""}</span>
          <span className="row" style={{ gap: 8 }}>
            {n.link && isManager && <Link to={`${base}/${n.link}`} className="btn sm ghost" onClick={() => ok(n.id)}>Voir</Link>}
            <button type="button" className="btn sm" onClick={() => ok(n.id)}>OK</button>
          </span>
        </div>
      ))}
    </>
  );
}

/** Première connexion : nouveau mot de passe + choix du style (maquette « tr-bienvenue »). */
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
      await finishOnboarding(m.tenant_id, isManager ? style : m.tenant.ui_style);
      await reload();
    });
  };

  return (
    <form className="welcome" onSubmit={submit}>
      <div className="whead">
        <span className="logo-txt">Mon Colis <span>Mali</span></span>
        <h1>Bienvenue, {m.tenant.name}</h1>
        <p className="muted">Votre espace a été créé. {isManager ? "Deux dernières étapes" : "Une dernière étape"} avant de commencer.</p>
      </div>

      <section className="card wsec">
        <h2>1. Choisissez votre mot de passe</h2>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="field" style={{ flex: "1 1 260px" }}>Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label className="field" style={{ flex: "1 1 260px" }}>Confirmer<input type="password" autoComplete="new-password" minLength={6} required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        </div>
      </section>

      {isManager && (
        <section className="card wsec">
          <div><h2>2. Choisissez le style de votre espace</h2><span className="muted" style={{ fontSize: 14 }}>Vous pourrez le changer à tout moment dans Paramètres.</span></div>
          <div className="row wrap" style={{ gap: 16, alignItems: "stretch" }} role="radiogroup">
            <label className={"stylecard" + (style === "classique" ? " on" : "")}>
              <span className="row"><input type="radio" name="style" checked={style === "classique"} onChange={() => setStyle("classique")} /><b>Classique</b><span className="small muted">clair, simple, menu sur le côté</span></span>
              <div className="prev-classic" aria-hidden="true">
                <div className="ps"><i className="a" /><i /><i /><i /></div>
                <div className="pm"><i className="t" /><div className="pg"><i /><i /><i className="n" /></div><i className="f" /></div>
              </div>
            </label>
            <label className={"stylecard" + (style === "billet" ? " on" : "")}>
              <span className="row"><input type="radio" name="style" checked={style === "billet"} onChange={() => setStyle("billet")} /><b>Billet d'avion</b><span className="small muted">tableau des départs, colis en billets</span></span>
              <div className="prev-billet" aria-hidden="true">
                <div className="pt"><i className="o" /><i /><i /></div>
                <div className="pb">
                  <div className="pd">
                    <span>AIR-1209 · CAN → BKO · <em className="g">ARRIVÉ</em></span>
                    <span>DXB-044 · DXB → BKO · <em>EN VOL</em></span>
                    <span>MER-0311 · CAN → BKO · <em>EN MER</em></span>
                  </div>
                  <div className="pk"><i className="o" /><i /></div>
                </div>
              </div>
            </label>
          </div>
          <span className="muted" style={{ fontSize: 14 }}>Ce style change seulement votre espace. Chaque client choisit le sien dans son profil.</span>
        </section>
      )}

      <ErrorBox error={act.error} />
      <div className="wfoot"><button className="btn orange lg" disabled={act.busy}>{act.busy ? "Un instant…" : "Entrer dans mon espace"}</button></div>
    </form>
  );
}
