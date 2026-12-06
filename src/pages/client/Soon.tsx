import { useSession } from "../../lib/session";
import { CHead, ClientShell } from "../../ui";

/** Écrans client prévus dans les maquettes, construits aux étapes suivantes. */
export default function ClientSoon({ title, text }: { title: string; text: string }) {
  const { me } = useSession();
  return (
    <ClientShell>
      <CHead title={title} name={me!.profile.full_name} />
      <div className="cbody">
        <div className="card"><b>Bientôt disponible</b><span className="muted">{text}</span></div>
      </div>
    </ClientShell>
  );
}
