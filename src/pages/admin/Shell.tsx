import type { ReactNode } from "react";
import { notices, subPayments } from "../../lib/api";
import { useSession } from "../../lib/session";
import { SideShell, useLoad } from "../../ui";

export default function AdminShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  // Rechargé à chaque page (chaque page monte son AdminShell).
  const counts = useLoad(async () => {
    const [n, p] = await Promise.all([notices("superadmin", undefined, 100), subPayments()]);
    return { unread: n.filter((x) => !x.read_at).length, pending: p.filter((x) => x.status === "en_attente").length };
  });
  const c = counts.data;
  return (
    <SideShell
      brand="Mon Colis Mali"
      head={<div className="sahead"><span className="logo-txt">Mon Colis <span>Mali</span></span><span className="sabadge">SUPER ADMIN</span></div>}
      nav={[
        { to: "/admin", label: "Transitaires", end: true },
        { to: "/admin/stats", label: "Statistiques" },
        { to: "/admin/notifications", label: c?.unread ? `Notifications (${c.unread})` : "Notifications" },
        { to: "/admin/abonnements", label: c?.pending ? `Abonnements · ${c.pending} à valider` : "Abonnements" },
        { to: "/admin/nouveau", label: "Créer un transitaire" },
        ...(me?.memberships ?? []).map((m) => ({ to: `/t/${m.tenant_id}`, label: `Mon espace : ${m.tenant.name}` })),
      ]}
    >
      {children}
    </SideShell>
  );
}
