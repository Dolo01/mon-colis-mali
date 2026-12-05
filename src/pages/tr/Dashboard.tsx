import { Link } from "react-router-dom";
import { tenantClientCount, tenantLines, tenantSubscription } from "../../lib/api";
import { dateFr, MODE_LABEL, money } from "../../lib/format";
import { ErrorBox, Loading, PageHead, copyText, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

export default function TrDashboard() {
  const { m, isManager } = useTr();
  const toast = useToast();
  const data = useLoad(async () => {
    const [lines, clients, sub] = await Promise.all([tenantLines(m.tenant_id), tenantClientCount(m.tenant_id), tenantSubscription(m.tenant_id)]);
    return { lines, clients, sub };
  }, [m.tenant_id]);

  const invite = `${location.origin}/rejoindre/${m.tenant.slug}`;
  const billet = m.tenant.ui_style === "billet";

  return (
    <>
      <PageHead title="Tableau de bord" sub={m.tenant.name} />
      <ErrorBox error={data.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : data.data && (
        <>
          <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
            <div className="card"><span className="eyebrow">Clients inscrits</span>
              <b style={{ fontSize: 28 }}>{data.data.clients}{data.data.sub?.client_limit ? <span className="muted" style={{ fontSize: 16 }}> / {data.data.sub.client_limit}</span> : null}</b></div>
            <div className="card"><span className="eyebrow">Lignes ouvertes</span><b style={{ fontSize: 28 }}>{data.data.lines.filter((l) => l.active).length}</b></div>
            {isManager && <div className="card"><span className="eyebrow">Abonnement payé jusqu'au</span><b style={{ fontSize: 22 }}>{dateFr(data.data.sub?.paid_until)}</b></div>}
          </div>

          <div className="grid2">
            <section className="card">
              <h2>Faites venir vos clients</h2>
              <p className="muted" style={{ margin: 0 }}>Partagez ce lien : vos clients s'inscrivent directement chez vous.</p>
              <div className="secret" style={{ fontSize: 14, wordBreak: "break-all" }}>{invite}</div>
              <div className="row wrap">
                <a className="btn green grow" target="_blank" rel="noreferrer"
                  href={`https://wa.me/?text=${encodeURIComponent(`Inscrivez-vous chez ${m.tenant.name} pour suivre vos colis jusqu'au Mali : ${invite}`)}`}>Partager sur WhatsApp</a>
                <button type="button" className="btn ghost" onClick={async () => toast((await copyText(invite)) ? "Lien copié" : "Copie impossible")}>Copier</button>
              </div>
            </section>

            <section className={billet ? "board" : "card"}>
              {billet ? <b style={{ color: "#fff" }}>DÉPARTS · TARIFS</b> : <h2>Vos lignes et tarifs</h2>}
              {data.data.lines.map((l) => (
                <div key={l.id} className={billet ? "" : "stack"} style={{ gap: 4 }}>
                  <b>{l.origin_country} → {l.destination_city}</b>
                  {l.line_modes.filter((x) => x.active).map((x) => (
                    <div key={x.id} className={billet ? "r" : "row between small"}><span>{MODE_LABEL[x.mode]} · {x.delay_label}</span><span>{x.price != null ? `${money(x.price)} / ${x.unit === "m3" ? "m³" : "kg"}` : "prix à fixer"}</span></div>
                  ))}
                </div>
              ))}
              {isManager && !billet && <Link to="parametres" className="small">Modifier mes prix</Link>}
            </section>
          </div>

          <section className="card" style={{ background: "var(--primary-soft)" }}>
            <h2>Bientôt dans votre espace</h2>
            <p style={{ margin: 0 }}>Enregistrement des colis avec photo et étiquette QR, envois groupés, message d'arrivée par WhatsApp ou SMS, remise avec code de retrait. C'est la prochaine étape de construction.</p>
          </section>
        </>
      )}
    </>
  );
}
