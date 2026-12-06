import { useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { joinTenant, listTenants, signUp } from "../lib/api";
import { homeFor, useSession } from "../lib/session";
import { AuthShell } from "../auth-shell";
import { Avatar, ErrorBox, Loading, useAction, useLoad } from "../ui";

export default function Signup() {
  const { slug } = useParams();
  const { me, loading, reload } = useSession();
  const go = useNavigate();
  const dir = useLoad(listTenants);
  const [picked, setPicked] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [form, setForm] = useState({ full_name: "", phone: "", password: "" });
  const act = useAction();

  // Lien partagé par un transitaire : /rejoindre/son-nom
  const preset = useMemo(() => dir.data?.find((t) => t.slug === slug)?.id ?? null, [dir.data, slug]);
  const chosen = picked ?? preset;
  const tenant = dir.data?.find((t) => t.id === chosen);

  if (!loading && me && !act.busy) return <Navigate to={homeFor(me)} replace />;

  const list = (dir.data ?? []).filter((t) => {
    const s = q.trim().toLowerCase();
    return !s || t.name.toLowerCase().includes(s) || t.city.toLowerCase().includes(s) || (t.lines ?? []).some((l) => l.toLowerCase().includes(s));
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      if (!chosen) throw new Error("Choisissez votre transitaire dans la liste.");
      await signUp({ ...form, city: tenant?.city || "Bamako" });
      await joinTenant(chosen);
      await reload();
      go("/c", { replace: true });
    });
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <AuthShell tab="signup">
      <div><h1>Créer mon compte</h1><p className="muted" style={{ margin: "6px 0 0" }}>Gratuit. Une minute, et vous suivez tous vos colis.</p></div>
      <form className="stack signup" style={{ gap: 14 }} onSubmit={submit}>
        <label className="field">Nom complet<input required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} placeholder="Awa Coulibaly" /></label>
        <label className="field">Numéro WhatsApp (votre identifiant)<input required type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="76 11 22 33" /></label>
        <label className="field">Mot de passe<input required type="password" minLength={6} autoComplete="new-password" value={form.password} onChange={set("password")} placeholder="6 caractères minimum" /></label>
        <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
          <legend className="field" style={{ marginBottom: 8 }}>Choisissez votre transitaire</legend>
          <input className="input" type="search" placeholder="Rechercher : nom, ville ou ligne (Dubaï…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un transitaire" />
          {dir.loading && <Loading />}
          <ErrorBox error={dir.error} onRetry={dir.reload} />
          {!dir.loading && !list.length && <div className="empty">Aucun transitaire ne correspond.</div>}
          {list.map((t) => (
            <label key={t.id} className={"pick" + (chosen === t.id ? " on" : "")}>
              <input type="radio" name="tenant" checked={chosen === t.id} onChange={() => setPicked(t.id)} />
              <Avatar name={t.name} url={t.logo_url} />
              <span className="grow"><b style={{ display: "block" }}>{t.name}</b>
                <span className="small muted">{(t.lines ?? []).map((l) => l.replace(/→.*$/, "→ Mali")).join(" · ") || "Lignes à venir"}</span></span>
            </label>
          ))}
          <span className="small muted">Vous pourrez ajouter d'autres transitaires plus tard.</span>
        </fieldset>
        <ErrorBox error={act.error} />
        <button className="btn orange block lg" disabled={act.busy}>{act.busy ? "Création…" : "Créer mon compte"}</button>
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>Déjà un compte ? <Link to="/connexion">Se connecter</Link></p>
      </form>
    </AuthShell>
  );
}
