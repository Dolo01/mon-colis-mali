import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { myClientTenants } from "../../lib/api";
import { lineLabel, MODE_LABEL, money, shortPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import { CHead, ClientShell, ErrorBox, Loading, copyText, useLoad, useToast } from "../../ui";

/** Libellés bilingues selon le pays de l'entrepôt, pour que le vendeur comprenne. */
const LOCAL: Record<string, { name: string; phone: string; addr: string }> = {
  chine: { name: "收件人", phone: "电话", addr: "地址" },
  "dubaï": { name: "المستلم", phone: "الهاتف", addr: "العنوان" },
  dubai: { name: "المستلم", phone: "الهاتف", addr: "العنوان" },
  turquie: { name: "Alıcı", phone: "Telefon", addr: "Adres" },
};

export default function ClientAddresses() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const mine = useLoad(myClientTenants);
  const toast = useToast();
  const tenants = mine.data ?? [];
  const tenant = tenants.find((t) => t.id === params.get("t")) ?? tenants[0];
  const lines = (tenant?.lines ?? []).filter((l) => l.active);
  const [lineId, setLineId] = useState<string | null>(null);
  const line = lines.find((l) => l.id === lineId) ?? lines[0];
  useEffect(() => setLineId(null), [tenant?.id]);

  const first = me!.profile.full_name.split(" ")[0]!.toUpperCase();
  const mark = `${first} ${shortPhone(me!.profile.phone)}`;
  const loc = LOCAL[line?.origin_country.toLowerCase() ?? ""];
  const full = line ? `${mark}\n${line.warehouse_phone}\n${line.warehouse_address}` : "";

  return (
    <ClientShell>
      <CHead title="Mes adresses de livraison" sub="Une adresse par ligne. Collez-la chez le vendeur." back={{ to: "/c/transitaires", label: tenant?.name ?? "Mes transitaires" }} />
      <div className="cbody">
        {tenants.length > 1 && (
          <select className="input" value={tenant?.id} onChange={(e) => setParams({ t: e.target.value })} aria-label="Transitaire">
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        {lines.length > 1 && (
          <div className="seg wide" role="tablist" aria-label="Lignes">
            {lines.map((l) => <button key={l.id} type="button" role="tab" aria-selected={l.id === line?.id} onClick={() => setLineId(l.id)}>{lineLabel(l.origin_country)}</button>)}
          </div>
        )}
        <ErrorBox error={mine.error} onRetry={mine.reload} />
        {mine.loading && !mine.data ? <Loading /> : !tenant ? (
          <div className="card"><b>Pas encore de transitaire.</b><Link to="/c/transitaires" className="btn">Choisir un transitaire</Link></div>
        ) : !line ? <div className="card">Ce transitaire n'a pas encore de ligne ouverte.</div> : (
          <>
            <div className="addr">
              <div><div className="k">DESTINATAIRE{loc ? ` (${loc.name})` : ""}</div><div className="v mono mark">{mark}</div></div>
              <div><div className="k">TÉLÉPHONE{loc ? ` (${loc.phone})` : ""}</div><div className="v">{line.warehouse_phone || "Bientôt renseigné par votre transitaire"}</div></div>
              <div><div className="k">ADRESSE{loc ? ` (${loc.addr})` : ""}</div><div className="v">{line.warehouse_address || `Adresse de l'entrepôt de ${line.origin_city} bientôt renseignée par votre transitaire.`}</div></div>
              <button type="button" className="btn" onClick={async () => toast((await copyText(full)) ? "Adresse copiée" : "Copie impossible")}>Copier l'adresse complète</button>
            </div>
            <div className="note"><b>Gardez toujours {shortPhone(me!.profile.phone)} dans le nom.</b> C'est avec ce numéro que l'entrepôt enregistre le colis à votre nom.</div>
            <div className="card ccard" style={{ gap: 8 }}>
              <b className="ctitle">Modes de cette ligne</b>
              {line.line_modes.filter((x) => x.active).map((x) => (
                <div key={x.id} className="row between" style={{ fontSize: 15 }}><span>{MODE_LABEL[x.mode]} · {x.delay_label}</span>
                  <b>{x.price != null ? `${money(x.price)} / ${x.unit === "m3" ? "m³" : "kg"}` : "Prix sur demande"}</b></div>
              ))}
            </div>
            <Link to="/c/declarer" className="btn orange block cfoot">Déclarer un colis (facultatif)</Link>
          </>
        )}
      </div>
    </ClientShell>
  );
}
