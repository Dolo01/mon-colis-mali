import { useState } from "react";
import { Link } from "react-router-dom";
import { joinTenant, listTenants, myClientTenants } from "../../lib/api";
import { shortPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import { Avatar, ClientShell, ErrorBox, Loading, Modal, useAction, useLoad, useToast } from "../../ui";

export default function ClientHome() {
  const { me, reload: reloadMe } = useSession();
  const mine = useLoad(myClientTenants);
  const [joining, setJoining] = useState(false);
  const first = me!.profile.full_name.split(" ")[0];

  return (
    <ClientShell>
      <header className="chead">
        <span className="small" style={{ color: "#c9d2f2" }}>Bonjour {first}</span>
        <h1>Mes transitaires</h1>
        <p>Votre marque sur chaque colis : <b className="mono" style={{ color: "#fff" }}>{first.toUpperCase()} {shortPhone(me!.profile.phone)}</b></p>
      </header>
      <div className="cbody">
        <ErrorBox error={mine.error} onRetry={mine.reload} />
        {mine.loading && !mine.data ? <Loading /> : (
          <>
            {!mine.data?.length && <div className="card"><b>Vous n'avez pas encore de transitaire.</b><span className="muted">Choisissez-en un pour obtenir vos adresses de livraison.</span></div>}
            {mine.data?.map((t) => (
              <div key={t.id} className="card">
                <div className="row"><Avatar name={t.name} url={t.logo_url} /><div className="grow"><b>{t.name}</b>
                  <div className="small muted">Retrait : {t.pickup_address || t.city}</div></div></div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {t.lines.filter((l) => l.active).map((l) => <span key={l.id} className="pill blue">{l.origin_country} → {l.destination_city}</span>)}
                </div>
                <div className="row">
                  <Link className="btn grow" to={`/c/adresses?t=${t.id}`}>Mes adresses</Link>
                  {t.whatsapp && <a className="btn ghost" target="_blank" rel="noreferrer" href={`https://wa.me/${t.whatsapp.replace(/\D/g, "").replace(/^(\d{8})$/, "223$1")}`}>WhatsApp</a>}
                </div>
              </div>
            ))}
          </>
        )}
        <button type="button" className="btn ghost" onClick={() => setJoining(true)}>+ Ajouter un transitaire</button>
      </div>
      {joining && <JoinModal exclude={(mine.data ?? []).map((t) => t.id)} onClose={() => setJoining(false)} onJoined={() => { setJoining(false); mine.reload(); reloadMe(); }} />}
    </ClientShell>
  );
}

function JoinModal({ exclude, onClose, onJoined }: { exclude: string[]; onClose: () => void; onJoined: () => void }) {
  const dir = useLoad(listTenants);
  const act = useAction();
  const toast = useToast();
  const list = (dir.data ?? []).filter((t) => !exclude.includes(t.id));
  return (
    <Modal title="Ajouter un transitaire" onClose={onClose}>
      <ErrorBox error={dir.error ?? act.error} onRetry={dir.error ? dir.reload : undefined} />
      {dir.loading ? <Loading /> : !list.length ? <div className="empty">Aucun autre transitaire disponible pour le moment.</div> : list.map((t) => (
        <button key={t.id} type="button" className="pick" disabled={act.busy}
          onClick={() => act.run(async () => { await joinTenant(t.id); toast(`Bienvenue chez ${t.name}`); onJoined(); })}>
          <Avatar name={t.name} url={t.logo_url} />
          <span className="grow"><b style={{ display: "block" }}>{t.name}</b><span className="small muted">{(t.lines ?? []).join(" · ")}</span></span>
        </button>
      ))}
    </Modal>
  );
}
