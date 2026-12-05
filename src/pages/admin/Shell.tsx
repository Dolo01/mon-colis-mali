import type { ReactNode } from "react";
import { useSession } from "../../lib/session";
import { SideShell } from "../../ui";

export default function AdminShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  return (
    <SideShell
      brand="Mon Colis Mali" sub="Super administrateur" logo="/logo.webp"
      user={me?.profile.full_name ?? ""}
      nav={[
        { to: "/admin", label: "Transitaires", end: true },
        { to: "/admin/nouveau", label: "Créer un transitaire" },
        ...(me?.memberships ?? []).map((m) => ({ to: `/t/${m.tenant_id}`, label: `Mon espace : ${m.tenant.name}` })),
      ]}
    >
      {children}
    </SideShell>
  );
}
