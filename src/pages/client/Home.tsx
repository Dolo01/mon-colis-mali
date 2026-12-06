import { useState } from "react";
import { Link } from "react-router-dom";
import { joinTenant, listTenants, myClientTenants } from "../../lib/api";
import { lineLabel, showPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { DirectoryTenant } from "../../lib/types";
import { Avatar, CHead, ClientShell, ErrorBox, Loading, useAction, useLoad, useToast } from "../../ui";

/** Mes transitaires (maquette « client-transitaires »). */
export default function ClientTransitaires() {
  const { me, reload: reloadMe } = useSession();
  const mine = useLoad(myClientTenants);

  return (
    <ClientShell>
      <CHead title="Mes transitaires" name={me!.profile.full_name} sub={`Identifiant : ${showPhone(me!.profile.phone)}`} />
      <div className="cbody">
        <ErrorBox error={mine.error} onRetry={mine.reload} />
        {mine.loading && !mine.data ? <Loading /> : (
          <>
            {!mine.data?.length && <div className="card"><b>Vous n'avez pas encore de transitaire.</b><span className="muted">Ajoutez-en un ci-dessous pour obtenir vos adresses de livraison.</span></div>}
            {mine.data?.map((t) => (
              <div key={t.id} className="card ccard">
                <div className="row"><Avatar name={t.name} url={t.logo_url} /><div className="grow"><b className="ctitle">{t.name}</b>
                  <div className="small muted">Retrait : {t.pickup_address || t.city}</div></div></div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {[...new Set(t.lines.filter((l) => l.active).map((l) => l.origin_country))].map((o) => <span key={o} className="pill blue">{lineLabel(o)}</span>)}
                  <span className="small muted">Aucun colis en cours</span>
                </div>
                <Link className="btn" to={`/c/adresses?t=${t.id}`}>Mes adresses de livraison</Link>
              </div>
            ))}
          </>
        )}
        <AddTenant exclude={(mine.data ?? []).map((t) => t.id)} onJoined={() => { mine.reload(); reloadMe(); }} />
      </div>
    </ClientShell>
  );
}

const match = (t: DirectoryTenant, q: string) => {
  const s = q.trim().toLowerCase();
  return !s || t.name.toLowerCase().includes(s) || t.city.toLowerCase().includes(s) || (t.lines ?? []).some((l) => l.toLowerCase().includes(s));
};

function AddTenant({ exclude, onJoined }: { exclude: string[]; onJoined: () => void }) {
  const dir = useLoad(listTenants);
  const [q, setQ] = useState("");
  const [show, setShow] = useState(false);
  const act = useAction();
  const toast = useToast();
  const list = (dir.data ?? []).filter((t) => !exclude.includes(t.id) && match(t, q));
  return (
    <div className="card ccard">
      <b className="ctitle">Ajouter un transitaire</b>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setShow(true); }}>
        <input className="input grow" type="search" placeholder="Nom, ville ou ligne" value={q} onChange={(e) => { setQ(e.target.value); setShow(true); }} aria-label="Rechercher un transitaire" />
        <button className="btn orange">Ajouter</button>
      </form>
      <ErrorBox error={dir.error ?? act.error} onRetry={dir.error ? dir.reload : undefined} />
      {show && (dir.loading ? <Loading /> : !list.length ? <span className="small muted">Aucun autre transitaire ne correspond.</span> : list.map((t) => (
        <button key={t.id} type="button" className="pick" disabled={act.busy}
          onClick={() => act.run(async () => { await joinTenant(t.id); toast(`Bienvenue chez ${t.name}`); setQ(""); setShow(false); onJoined(); })}>
          <Avatar name={t.name} url={t.logo_url} />
          <span className="grow"><b style={{ display: "block" }}>{t.name}</b><span className="small muted">{(t.lines ?? []).map((l) => l.replace(/→.*$/, "→ Mali")).join(" · ")}</span></span>
        </button>
      )))}
      <span className="small muted">Vos colis chez lui seront retrouvés avec le même numéro.</span>
    </div>
  );
}
