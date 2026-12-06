import { Link } from "react-router-dom";
import { myClientTenants } from "../../lib/api";
import { useSession } from "../../lib/session";
import { CHead, ClientShell, useLoad } from "../../ui";

/** Mes colis (maquettes « client-colis » et « b-client-colis »). Les colis arrivent à l'étape 2. */
export default function ClientParcels() {
  const { me } = useSession();
  const mine = useLoad(myClientTenants);
  const n = mine.data?.length ?? 0;
  const billet = me!.profile.ui_style === "billet";
  return (
    <ClientShell>
      <CHead title={billet ? "Mes billets colis" : "Mes colis"} name={me!.profile.full_name}
        sub={`0 colis chez ${n} transitaire${n > 1 ? "s" : ""}`} />
      <div className="cbody">
        <div className="card">
          <b>Aucun colis pour l'instant</b>
          <span className="muted">Commandez avec votre adresse de livraison : chaque colis reçu par votre transitaire apparaîtra ici, avec son suivi.</span>
          <Link to="/c/adresses" className="btn">Mes adresses de livraison</Link>
        </div>
      </div>
    </ClientShell>
  );
}
