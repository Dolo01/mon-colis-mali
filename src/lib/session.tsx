import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { sb } from "./supabase";
import { loadMe, type Me } from "./api";

interface SessionCtx {
  me: Me | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const Ctx = createContext<SessionCtx>({ me: null, loading: true, error: null, reload: async () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setError(null);
      setMe(await loadMe());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        // On sort du rappel avant d'appeler Supabase (recommandation de supabase-js).
        setTimeout(reload, 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);

  return <Ctx.Provider value={{ me, loading, error, reload }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

/** Où envoyer la personne après connexion. */
export function homeFor(me: Me | null): string {
  if (!me) return "/connexion";
  // Première connexion d'un membre (même super admin) : d'abord choisir son mot de passe.
  const first = me.memberships.find((m) => m.must_change_password);
  if (first) return `/t/${first.tenant_id}`;
  if (me.profile.platform_role === "superadmin") return "/admin";
  if (me.memberships.length) return `/t/${me.memberships[0]!.tenant_id}`;
  return "/c";
}
