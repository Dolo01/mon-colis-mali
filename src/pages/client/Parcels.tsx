import { Link } from "react-router-dom";
import { ClientShell } from "../../ui";

export default function ClientParcels() {
  return (
    <ClientShell>
      <header className="chead"><h1>Mes colis</h1><p>Chaque colis reçu par votre transitaire apparaîtra ici, avec sa photo et son suivi.</p></header>
      <div className="cbody">
        <div className="card">
          <b>Aucun colis pour l'instant</b>
          <span className="muted">Commandez avec votre adresse de livraison : vous serez prévenu dès que l'entrepôt reçoit votre colis.</span>
          <Link to="/c/adresses" className="btn">Voir mes adresses</Link>
        </div>
      </div>
    </ClientShell>
  );
}
