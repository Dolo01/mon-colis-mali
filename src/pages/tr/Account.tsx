import { showPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import { PageHead, useToast } from "../../ui";
import { ChangePasswordForm } from "../../ui-extra";
import { useTr } from "./Layout";

/** Mon compte : pour chaque membre de l'équipe (gérant ou agent). */
export default function TrAccount() {
  const { m } = useTr();
  const { me } = useSession();
  const toast = useToast();
  const p = me!.profile;
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 560 }}>
      <PageHead title="Mon compte" sub={`${m.tenant.name} · ${m.role === "gerant" ? "Gérant" : m.label || "Agent"}`} />
      <section className="card" style={{ padding: 22, gap: 8 }}>
        <b style={{ fontSize: 17 }}>{p.full_name}</b>
        <span className="muted">{showPhone(p.phone)} · c'est votre identifiant de connexion</span>
      </section>
      <section className="card" style={{ padding: 22, gap: 12 }}>
        <h2>Changer mon mot de passe</h2>
        <ChangePasswordForm onDone={() => toast("Mot de passe changé")} />
      </section>
    </div>
  );
}
