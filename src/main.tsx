import { StrictMode, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import "./styles.css";
import { SessionProvider, homeFor, useSession } from "./lib/session";
import { ToastProvider, Loading } from "./ui";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import AdminTenants from "./pages/admin/Tenants";
import AdminCreate from "./pages/admin/CreateTenant";
import AdminStats from "./pages/admin/Stats";
import AdminSubscriptions from "./pages/admin/Subscriptions";
import AdminNotifications from "./pages/admin/Notifications";
import TrLayout from "./pages/tr/Layout";
import TrDashboard from "./pages/tr/Dashboard";
import TrSettings from "./pages/tr/Settings";
import TrSubscription from "./pages/tr/Subscription";
import TrReception from "./pages/tr/Reception";
import TrShipments from "./pages/tr/Shipments";
import TrHandover from "./pages/tr/Handover";
import TrClaims from "./pages/tr/Claims";
import TrClients from "./pages/tr/Clients";
import TrCash from "./pages/tr/Cash";
import TrAccount from "./pages/tr/Account";
import { NewPasswordScreen } from "./ui-extra";
import ClientHome from "./pages/client/Home";
import ClientAddresses from "./pages/client/Addresses";
import ClientParcels from "./pages/client/Parcels";
import ClientProfile from "./pages/client/Profile";
import ClientTrack from "./pages/client/Track";
import ClientDeclare from "./pages/client/Declare";
import ClientPrice from "./pages/client/Price";

/** Applique le style choisi (classique / billet) à toute la page. */
function useStyle(style: string | undefined, active = true) {
  useEffect(() => {
    if (active) document.documentElement.dataset.style = style || "classique";
  }, [style, active]);
}

function Home() {
  const { me, loading } = useSession();
  if (loading) return <div className="center-screen"><Loading /></div>;
  return <Navigate to={homeFor(me)} replace />;
}

function Guard({ need, children }: { need: "auth" | "superadmin" | "client"; children: ReactNode }) {
  const { me, loading, error, reload } = useSession();
  // L'espace transitaire applique son propre style (voir TenantGuard).
  useStyle(need === "client" ? me?.profile.ui_style : undefined, need !== "auth");
  if (loading) return <div className="center-screen"><Loading /></div>;
  if (error) return <div className="center-screen"><div className="stack" style={{ alignItems: "center" }}><span>{error}</span><button className="btn" onClick={reload}>Réessayer</button></div></div>;
  if (!me) return <Navigate to="/connexion" replace />;
  if (need === "superadmin" && me.profile.platform_role !== "superadmin") return <Navigate to={homeFor(me)} replace />;
  // Mot de passe réinitialisé : on choisit le sien avant d'entrer (les membres passent par l'écran Bienvenue).
  if (need === "client" && me.profile.must_change_password) return <NewPasswordScreen />;
  return <>{children}</>;
}

function TenantGuard({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const { tid } = useParams();
  const m = me?.memberships.find((x) => x.tenant_id === tid);
  useStyle(m?.tenant.ui_style);
  if (!m && me?.profile.platform_role !== "superadmin") return <Navigate to={homeFor(me)} replace />;
  return <>{children}</>;
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/connexion" element={<Login />} />
      <Route path="/inscription" element={<Signup />} />
      <Route path="/rejoindre/:slug" element={<Signup />} />

      <Route path="/admin" element={<Guard need="superadmin"><AdminTenants /></Guard>} />
      <Route path="/admin/nouveau" element={<Guard need="superadmin"><AdminCreate /></Guard>} />
      <Route path="/admin/stats" element={<Guard need="superadmin"><AdminStats /></Guard>} />
      <Route path="/admin/notifications" element={<Guard need="superadmin"><AdminNotifications /></Guard>} />
      <Route path="/admin/abonnements" element={<Guard need="superadmin"><AdminSubscriptions /></Guard>} />

      <Route path="/t/:tid" element={<Guard need="auth"><TenantGuard><TrLayout /></TenantGuard></Guard>}>
        <Route index element={<TrDashboard />} />
        <Route path="parametres" element={<TrSettings />} />
        <Route path="abonnement" element={<TrSubscription />} />
        <Route path="colis" element={<TrReception />} />
        <Route path="envois" element={<TrShipments />} />
        <Route path="remise" element={<TrHandover />} />
        <Route path="reclamations" element={<TrClaims />} />
        <Route path="clients" element={<TrClients />} />
        <Route path="caisse" element={<TrCash />} />
        <Route path="compte" element={<TrAccount />} />
        <Route path="*" element={<div className="card"><h2>Page introuvable</h2><p className="muted" style={{ margin: 0 }}>Cette page n'existe pas.</p></div>} />
      </Route>

      <Route path="/c" element={<Guard need="client"><ClientParcels /></Guard>} />
      <Route path="/c/transitaires" element={<Guard need="client"><ClientHome /></Guard>} />
      <Route path="/c/adresses" element={<Guard need="client"><ClientAddresses /></Guard>} />
      <Route path="/c/colis" element={<Navigate to="/c" replace />} />
      <Route path="/c/colis/:id" element={<Guard need="client"><ClientTrack /></Guard>} />
      <Route path="/c/declarer" element={<Guard need="client"><ClientDeclare /></Guard>} />
      <Route path="/c/prix" element={<Guard need="client"><ClientPrice /></Guard>} />
      <Route path="/c/profil" element={<Guard need="client"><ClientProfile /></Guard>} />

      <Route path="*" element={<Home />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
