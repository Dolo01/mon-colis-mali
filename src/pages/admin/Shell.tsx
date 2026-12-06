import type { ReactNode } from "react";
import { useSession } from "../../lib/session";
import { SideShell } from "../../ui";

export default function AdminShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  return (
    <SideShell
      brand="Mon Colis Mali"
      head={<div className="sahead"><span className="logo-txt">Mon Colis <span>Mali</span></span><span className="sabadge">SUPER ADMIN</span></div>}
      nav={[
        { to: "/admin", label: "Transitaires", end: true },
        { to: "/admin/stats", label: "Statistiques" },
        { to: "/admin/abonnements", label: "Abonnements" },
        { to: "/admin/nouveau", label: "Créer un transitaire" },
        ...(me?.memberships ?? []).map((m) => ({ to: `/t/${m.tenant_id}`, label: `Mon espace : ${m.tenant.name}` })),
      ]}
    >
      {children}
    </SideShell>
  );
}
