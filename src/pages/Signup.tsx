import { useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { joinTenant, listTenants, signUp } from "../lib/api";
import { homeFor, useSession } from "../lib/session";
import { Avatar, ErrorBox, Loading, Wall, useAction, useLoad } from "../ui";

export default function Signup() {
  const { slug } = useParams();
  const { me, loading, reload } = useSession();
  const go = useNavigate();
  const dir = useLoad(listTenants);
  const [step, setStep] = useState<1 | 2>(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [form, setForm] = useState({ full_name: "", phone: "", city: "Bamako", password: "" });
  const act = useAction();

  // Lien partagé par un transitaire : /rejoindre/son-nom
  const preset = useMemo(() => dir.data?.find((t) => t.slug === slug)?.id ?? null, [dir.data, slug]);
  const chosen = picked ?? preset;
  const tenant = dir.data?.find((t) => t.id === chosen);

  if (!loading && me && !act.busy) return <Navigate to={homeFor(me)} replace />;

  const list = (dir.data ?? []).filter((t) => {
    const s = q.trim().toLowerCase();
    return !s || t.name.toLowerCase().includes(s) || (t.lines ?? []).some((l) => l.toLowerCase().includes(s));
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      await signUp(form);
      if (chosen) await joinTenant(chosen);
      await reload();
      go("/c", { replace: true });
    });
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <Wall />
      <div className="auth">
        <div className="auth-box wide">
          <div className="auth-logo"><img src="/logo-full.webp" alt="Mon Colis Mali" /></div>
          <div className="card">
            <div className="steps" aria-hidden="true"><i className="on" /><i className={step === 2 ? "on" : ""} /></div>

            {step === 1 && (
              <>
                <div><span className="eyebrow">Étape 1 sur 2</span><h1 style={{ marginTop: 4 }}>Choisissez votre transitaire</h1>
                  <p className="muted" style={{ margin: "6px 0 0" }}>C'est lui qui reçoit vos colis à l'étranger et vous les remet au Mali. Vous pourrez en ajouter d'autres plus tard.</p></div>
                <input className="input" type="search" placeholder="Rechercher : nom, Chine, Dubaï…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un transitaire" />
                {dir.loading && <Loading />}
                <ErrorBox error={dir.error} onRetry={dir.reload} />
                {!dir.loading && !list.length && <div className="empty">Aucun transitaire ne correspond.</div>}
                <div className="stack" style={{ gap: 8 }} role="radiogroup" aria-label="Transitaires">
                  {list.map((t) => (
                    <label key={t.id} className={"pick" + (chosen === t.id ? " on" : "")}>
                      <input type="radio" name="tenant" checked={chosen === t.id} onChange={() => setPicked(t.id)} />
                      <Avatar name={t.name} url={t.logo_url} />
                      <span className="grow"><b style={{ display: "block" }}>{t.name}</b>
                        <span className="small muted">{(t.lines ?? []).join(" · ") || "Lignes à venir"} · retrait à {t.city}</span></span>
                    </label>
                  ))}
                </div>
                <button type="button" className="btn block" disabled={!chosen} onClick={() => setStep(2)}>Continuer</button>
              </>
            )}

            {step === 2 && (
              <form className="stack" onSubmit={submit}>
                <div><span className="eyebrow">Étape 2 sur 2 · {tenant?.name}</span><h1 style={{ marginTop: 4 }}>Mon compte</h1></div>
                <label className="field">Nom complet<input required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} /></label>
                <label className="field">Numéro WhatsApp
                  <input required type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="76 11 22 33" />
                  <span className="hint">Il sert à vous connecter et à marquer vos colis. Vous serez prévenu dessus.</span></label>
                <label className="field">Ville<input value={form.city} onChange={set("city")} autoComplete="address-level2" /></label>
                <label className="field">Mot de passe<input required type="password" minLength={6} autoComplete="new-password" value={form.password} onChange={set("password")} />
                  <span className="hint">6 caractères minimum.</span></label>
                <ErrorBox error={act.error} />
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(1)}>Retour</button>
                  <button className="btn grow" disabled={act.busy}>{act.busy ? "Création…" : "Créer mon compte"}</button>
                </div>
              </form>
            )}
            <p className="small muted" style={{ margin: 0, textAlign: "center" }}>Déjà un compte ? <Link to="/connexion">Se connecter</Link></p>
          </div>
        </div>
      </div>
    </>
  );
}
