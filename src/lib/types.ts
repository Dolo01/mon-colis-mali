export type UiStyle = "classique" | "billet";
export type Mode = "express" | "fret" | "bateau";
export type Plan = "essentiel" | "pro" | "entreprise";
export type Period = "mois" | "an";

export interface Profile {
  id: string; full_name: string; phone: string; city: string | null;
  platform_role: "user" | "superadmin"; ui_style: UiStyle;
  notify_whatsapp: boolean; notify_sms: boolean; must_change_password?: boolean;
}
export interface Tenant {
  id: string; name: string; slug: string; logo_url: string | null; whatsapp: string;
  pickup_address: string; city: string; ui_style: UiStyle; visible: boolean;
}
export interface Membership {
  tenant_id: string; role: "gerant" | "agent"; label: string | null; must_change_password: boolean;
  tenant: Tenant;
}
export interface LineMode { id: string; line_id: string; mode: Mode; delay_label: string; price: number | null; unit: "kg" | "m3"; active: boolean; }
export interface Line {
  id: string; tenant_id: string; origin_country: string; origin_city: string; destination_city: string;
  warehouse_address: string; warehouse_phone: string; active: boolean; position: number;
  line_modes: LineMode[];
}
export interface DirectoryTenant { id: string; name: string; slug: string; logo_url: string | null; city: string; pickup_address: string; lines: string[] | null; }
export interface TenantOverview {
  id: string; name: string; city: string; visible: boolean; plan: Plan; period: Period; client_limit: number | null;
  paid_until: string | null; status: "actif" | "suspendu"; clients: number; lines: string[] | null;
  manager_name: string | null; manager_phone: string | null;
}

export type ParcelStatus = "entrepot" | "en_route" | "arrive" | "remis";
export type PayMethod = "especes" | "orange_money" | "moov_money" | "wave" | "autre";
export interface Parcel {
  id: string; tenant_id: string; number: number; line_id: string; mode: Mode;
  client_id: string | null; client_phone: string; client_name: string; declaration_id: string | null;
  description: string; weight_kg: number | null; cartons: number; dims: string; volume_m3: number | null;
  amount_due: number | null; photo_path: string | null; shipment_id: string | null; status: ParcelStatus;
  pickup_code: string | null; received_at: string; arrived_at: string | null; delivered_at: string | null;
  delivered_by: string | null; paid_method: PayMethod | null; created_by: string | null;
}
export interface Shipment {
  id: string; tenant_id: string; line_id: string; mode: Mode; code: string; status: "en_route" | "arrive";
  departed_on: string; arrived_at: string | null; created_at: string;
}
export interface Declaration {
  id: string; tenant_id: string; client_id: string; line_id: string; mode: Mode; tracking_no: string;
  description: string; parcel_id: string | null; created_at: string;
}
export interface Notice { id: number; parcel_id: string; kind: "enregistre" | "arrive" | "code" | "remis"; body: string; created_at: string }
export interface ClientHit { id: string; full_name: string; phone: string; decl?: Declaration | null }

/* ---------- étape 3 ---------- */
export interface Announcement { id: string; tenant_id: string; line_id: string | null; mode: Mode | null; departs_on: string | null; body: string; created_at: string }
export type ClaimKind = "abime" | "manquant" | "retard" | "montant" | "autre";
export type ClaimStatus = "ouverte" | "en_cours" | "resolue";
export interface Claim { id: string; tenant_id: string; parcel_id: string; client_id: string; kind: ClaimKind; body: string; status: ClaimStatus; reply: string; created_at: string; updated_at: string }
export type GroupStatus = "demande" | "fait" | "refuse";
export interface GroupRequest { id: string; tenant_id: string; client_id: string; parcel_ids: string[]; note: string; status: GroupStatus; reply: string; created_at: string; updated_at: string }

/* ---------- super admin ---------- */
export interface SaActivity {
  tenant_id: string; name: string; received: number; stock: number; en_route: number; to_hand: number; delivered: number;
  collected: number; to_collect: number; clients: number; new_clients: number; open_claims: number; pending_groups: number; last_activity: string | null;
}
export interface SaMonth { month: string; received: number; delivered: number; collected: number; new_clients: number }
export interface SubPayment { id: string; tenant_id: string; plan: Plan; period: Period; amount: number; provider: string; provider_ref: string | null; status: "en_attente" | "paye" | "echoue"; created_at: string; paid_at: string | null; payer_phone?: string | null; proof_path?: string | null; note?: string; reviewed_at?: string | null }
export interface PaySettings { pay_orange: string; pay_moov: string; pay_wave: string; pay_name: string; pay_note: string }
export interface AppNotice { id: string; audience: "superadmin" | "tenant"; tenant_id: string | null; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string }
export interface TenantClient { phone: string; name: string; client_id: string | null; joined: string | null; total: number; at_warehouse: number; en_route: number; to_collect: number; due: number; delivered: number; paid: number; last_at: string | null }
export interface CashRow { parcel_id: string; number: number; client_name: string; client_phone: string; amount: number; method: string; agent: string; delivered_at: string }
export interface CashClosing { id: string; tenant_id: string; day: string; total: number; cash_expected: number; cash_counted: number; note: string; closed_by: string | null; closed_at: string }
export interface Receipt { number: number; client_name: string; client_phone: string; description: string; weight_kg: number | null; cartons: number; volume_m3: number | null; mode: Mode; origin: string; amount: number | null; method: string | null; received_at: string; arrived_at: string | null; delivered_at: string; agent: string; tenant: string; address: string; city: string; whatsapp: string; logo_url: string | null }
