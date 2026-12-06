import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { signIn } from "../lib/api";
import { homeFor, useSession } from "../lib/session";
import { AuthShell } from "../auth-shell";
import { ErrorBox, useAction } from "../ui";

export default function Login() {
  const { me, loading } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const act = useAction();

  if (!loading && me) return <Navigate to={homeFor(me)} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run(() => signIn(phone, password));
    // La session se recharge toute seule ; la page redirige dès que « me » arrive.
  };

  return (
    <AuthShell tab="login">
      <div><h1>Bon retour !</h1><p className="muted" style={{ margin: "6px 0 0" }}>Clients, transitaires et agents : même porte d'entrée.</p></div>
      <form className="stack" style={{ gap: 14 }} onSubmit={submit}>
        <label className="field">Numéro de téléphone
          <input type="tel" inputMode="tel" autoComplete="username" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="76 11 22 33" />
          <span className="hint">8 chiffres au Mali. Agents à l'étranger : avec l'indicatif (ex. 86…, 971…).</span>
        </label>
        <label className="field">Mot de passe
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <ErrorBox error={act.error} />
        <button className="btn orange block lg" disabled={act.busy}>{act.busy ? "Connexion…" : "Se connecter"}</button>
        <p className="small muted" style={{ margin: 0, textAlign: "center" }}>
          Pas encore de compte ? <Link to="/inscription">Créer mon compte</Link>
        </p>
      </form>
      <p className="small muted" style={{ margin: 0, textAlign: "center", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        Vous êtes transitaire ? Votre espace est créé par Mon Colis Mali : contactez-nous sur WhatsApp.
      </p>
    </AuthShell>
  );
}
