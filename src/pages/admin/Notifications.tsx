import { Link } from "react-router-dom";
import { markNoticesRead, notices, tenantOverview } from "../../lib/api";
import { dateFr, dayFr, timeFr } from "../../lib/format";
import { ErrorBox, Loading, PageHead, useAction, useLoad } from "../../ui";
import AdminShell from "./Shell";

const daysTo = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(new Date().toISOString().slice(0, 10) + "T00:00:00").getTime()) / 864e5);
const KIND: Record<string, string> = { paiement: "Paiement", membre: "Équipe" };

/** Notifications du super admin : paiements à valider, nouveaux membres, abonnements expirés ou bientôt. */
export default function AdminNotifications() {
  const data = useLoad(async () => {
    const [list, tenants] = await Promise.all([notices("superadmin", undefined, 100), tenantOverview()]);
    return { list, tenants };
  });
  const act = useAction();
  const list = data.data?.list ?? [];
  const unread = list.filter((n) => !n.read_at);
  const due = (data.data?.tenants ?? []).filter((t) => t.paid_until && daysTo(t.paid_until) <= 15)
    .sort((a, b) => a.paid_until!.localeCompare(b.paid_until!));

  return (
    <AdminShell>
      <PageHead title="Notifications" sub="Paiements reçus, nouveaux membres, abonnements à surveiller" />
      <ErrorBox error={data.error ?? act.error} onRetry={data.reload} />
      {data.loading && !data.data ? <Loading /> : (
        <>
          {!!due.length && (
            <div className="card tablecard">
              <div className="tc-head row between wrap"><b>Abonnements à surveiller · {due.length}</b><Link to="/admin/abonnements" className="btn sm ghost">Voir les abonnements</Link></div>
              {due.map((t) => {
                const d = daysTo(t.paid_until!);
                return (
                  <div key={t.id} className="nrow">
                    <span className="pill" style={d < 0 ? { background: "var(--red-soft)", color: "var(--red)" } : { background: "var(--amber-soft)", color: "var(--amber)" }}>{d < 0 ? "Expiré" : "Bientôt"}</span>
                    <span className="grow"><b>{t.name}</b> · {d < 0 ? `expiré le ${dateFr(t.paid_until)} (${-d} jour${-d > 1 ? "s" : ""})` : d === 0 ? "expire aujourd'hui" : `expire dans ${d} jour${d > 1 ? "s" : ""} (${dateFr(t.paid_until)})`}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="card tablecard">
            <div className="tc-head row between wrap"><b>Activité · {unread.length} non lue{unread.length > 1 ? "s" : ""}</b>
              {!!unread.length && <button type="button" className="btn sm ghost" disabled={act.busy}
                onClick={() => act.run(async () => { await markNoticesRead(unread.map((n) => n.id)); data.reload(); })}>Tout marquer comme lu</button>}</div>
            {!list.length ? <div className="empty">Rien pour l'instant. Vous serez prévenu ici quand un transitaire paie ou ajoute un membre.</div> : list.map((n) => {
              const body = <><span className="dot" /><span className="grow stack" style={{ gap: 2 }}>
                <span><span className="small muted">{KIND[n.kind] ?? "Info"} · </span><b>{n.title}</b></span>
                {n.body && <span className="small">{n.body}</span>}
                <span className="small muted">{dayFr(n.created_at)} à {timeFr(n.created_at)}</span></span></>;
              const cls = "nrow " + (n.read_at ? "read" : "unread");
              const read = () => { if (!n.read_at) markNoticesRead([n.id]).catch(() => {}); };
              return n.link ? <Link key={n.id} to={n.link} className={cls} style={{ color: "inherit", textDecoration: "none" }} onClick={read}>{body}</Link>
                : <div key={n.id} className={cls} onClick={read}>{body}</div>;
            })}
          </div>
        </>
      )}
    </AdminShell>
  );
}
