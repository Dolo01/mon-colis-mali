import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { initials } from "./lib/format";
import { signOut } from "./lib/api";

/* ---------- petit message en bas de l'écran ---------- */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3200);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <ToastCtx.Provider value={setMsg}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- chargement de données ---------- */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(async () => {
    setLoading(true);
    try { setError(null); setData(await fn()); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { data, error, loading, reload: run, setData };
}

/** Exécute une action et garde l'état « en cours » / erreur. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

/* ---------- éléments ---------- */
export function Avatar({ name, url, size }: { name: string; url?: string | null; size?: "lg" }) {
  return <span className={"avatar" + (size ? " " + size : "")} aria-hidden="true">{url ? <img src={url} alt="" /> : initials(name)}</span>;
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  return <div className="empty" role="status">{label}</div>;
}

export function ErrorBox({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="err row between wrap">
      <span>{error}</span>
      {onRetry && <button type="button" className="btn sm ghost" onClick={onRetry}>Réessayer</button>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between"><h2>{title}</h2><button type="button" className="btn sm ghost" onClick={onClose} aria-label="Fermer">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Wall() {
  return (
    <div className="wall" aria-hidden="true">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs><radialGradient id="gdot"><stop offset="0" stopColor="#ffd27a" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient></defs>
        <g fill="none" stroke="#ffffff" strokeOpacity=".16" strokeWidth="1.5" strokeDasharray="4 8">
          <path d="M1320 140 Q 1000 40 640 470" /><path d="M380 560 Q 520 420 640 470" /><path d="M180 430 Q 400 330 640 470" />
          <path d="M1400 330 Q 1000 300 640 470" /><path d="M560 120 Q 600 300 640 470" />
          <path d="M-40 760 Q 500 640 1480 820" strokeOpacity=".08" />
        </g>
        <path d="M-60 880 C 300 700, 900 980, 1500 640" fill="none" stroke="#f39314" strokeOpacity=".55" strokeWidth="5" />
        <g fill="url(#gdot)"><circle cx="640" cy="470" r="34" /><circle cx="1320" cy="140" r="22" /><circle cx="1400" cy="330" r="18" /><circle cx="560" cy="120" r="18" /></g>
        <g fill="#fff"><circle cx="640" cy="470" r="6" /><circle cx="1320" cy="140" r="4" /><circle cx="1400" cy="330" r="4" /><circle cx="560" cy="120" r="4" /></g>
        <g fill="#ffffff" fillOpacity=".5" fontFamily="Public Sans, sans-serif" fontSize="13" fontWeight="600" letterSpacing="2">
          <text x="655" y="500">BAMAKO</text><text x="1260" y="120">CHINE</text><text x="1330" y="360">DUBAÏ</text><text x="530" y="100">FRANCE</text>
        </g>
      </svg>
      <div className="tri"><i /><i /><i /></div>
    </div>
  );
}

/* ---------- icônes ---------- */
const I = (d: string) => () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export const IconHome = I("M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z");
export const IconBox = I("M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10");
export const IconPin = I("M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z");
export const IconUser = I("M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z");

/* ---------- cadre avec menu sur le côté (transitaire, super admin) ---------- */
export interface NavItem { to: string; label: string; short?: string; end?: boolean }

function LogoutButton({ className }: { className?: string }) {
  const go = useNavigate();
  return <button type="button" className={className} onClick={async () => { await signOut(); go("/connexion"); }}>Se déconnecter</button>;
}

/** Barre du haut sur téléphone : bouton ☰ à gauche qui fait glisser le menu depuis la gauche. */
function MobileBar({ brand, logo, onOpen, open }: { brand: string; logo?: string | null; onOpen: () => void; open: boolean }) {
  return (
    <div className="mtop">
      <button type="button" className="burger" onClick={onOpen} aria-expanded={open} aria-label="Ouvrir le menu"><i /><i /><i /></button>
      <Avatar name={brand} url={logo} />
      <b>{brand}</b>
    </div>
  );
}

function useDrawer() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  return [open, setOpen] as const;
}

export function SideShell({ brand, sub, logo, head, nav, children }: {
  brand: string; sub?: string; logo?: string | null; head?: ReactNode; nav: NavItem[]; children: ReactNode;
}) {
  const [open, setOpen] = useDrawer();
  return (
    <div className="shell">
      <MobileBar brand={brand} logo={logo} open={open} onOpen={() => setOpen(true)} />
      <div className={"scrim" + (open ? " open" : "")} onClick={() => setOpen(false)} aria-hidden="true" />
      <nav className={"side" + (open ? " open" : "")} aria-label="Menu">
        <div className="row between" style={{ alignItems: "flex-start" }}>
          {head ?? <div className="brand"><Avatar name={brand} url={logo} /><span><b>{brand}</b>{sub && <span>{sub}</span>}</span></div>}
          <button type="button" className="sclose" onClick={() => setOpen(false)} aria-label="Fermer le menu">✕</button>
        </div>
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}>{n.label}</NavLink>
        ))}
        <div className="foot"><LogoutButton className="navbtn" /></div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

/** Style « billet d'avion » : menu en haut sur ordinateur, tiroir à gauche sur téléphone. */
export function TopShell({ brand, logo, nav, children }: { brand: string; logo?: string | null; nav: NavItem[]; children: ReactNode }) {
  const [open, setOpen] = useDrawer();
  return (
    <div className="tshell">
      <MobileBar brand={brand} logo={logo} open={open} onOpen={() => setOpen(true)} />
      <div className={"scrim" + (open ? " open" : "")} onClick={() => setOpen(false)} aria-hidden="true" />
      <header className={"thead" + (open ? " open" : "")}>
        <span className="tbrand"><Avatar name={brand} url={logo} /><b>{brand}</b>
          <button type="button" className="sclose" onClick={() => setOpen(false)} aria-label="Fermer le menu">✕</button></span>
        <nav aria-label="Menu">
          {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}>{n.short ?? n.label}</NavLink>)}
        </nav>
        <LogoutButton className="tout" />
      </header>
      <main className="tmain">{children}</main>
    </div>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="phead row between wrap" style={{ alignItems: "flex-end" }}>
      <div>{sub && <span className="small muted">{sub}</span>}<h1 style={{ marginTop: 4 }}>{title}</h1></div>
      {right}
    </div>
  );
}

/* ---------- cadre client (téléphone) ---------- */
export const IconBuilding = I("M4 21V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16M16 9h3a1 1 0 0 1 1 1v11M2 21h20M8 8h4M8 12h4M8 16h4");
export const IconPlus = I("M12 5v14M5 12h14");
export const IconCalc = I("M6 2h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM8 6h8v4H8zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01");

export function ClientShell({ children }: { children: ReactNode }) {
  return (
    <div className="cshell">
      {children}
      <nav className="bnav" aria-label="Navigation">
        <NavLink to="/c" end><IconBox /><span className="lc">Mes colis</span><span className="lb">Billets</span></NavLink>
        <NavLink to="/c/transitaires"><IconBuilding /><span>Transitaires</span></NavLink>
        <NavLink to="/c/declarer"><IconPlus /><span>Déclarer</span></NavLink>
        <NavLink to="/c/prix"><IconCalc /><span>Prix</span></NavLink>
      </nav>
    </div>
  );
}

/** En-tête bleu des écrans client : logo + pastille du profil, ou lien retour. */
export function CHead({ title, sub, back, name }: { title: string; sub?: ReactNode; back?: { to: string; label: string }; name?: string }) {
  return (
    <header className="chead">
      {back ? <NavLink to={back.to} end className="cback">‹ {back.label}</NavLink> : (
        <div className="row between">
          <span className="logo-txt">Mon Colis <span>Mali</span></span>
          {name && <NavLink to="/c/profil" className="cme" aria-label="Mon profil">{initials(name)}</NavLink>}
        </div>
      )}
      <span className="ctag">MON COLIS MALI{name ? ` · ${name.split(" ")[0]!.toUpperCase()} ${(name.split(" ")[1] ?? "").slice(0, 1).toUpperCase()}${name.split(" ")[1] ? "." : ""}` : ""}</span>
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </header>
  );
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { return false; }
}
