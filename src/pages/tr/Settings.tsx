import { useEffect, useState, type FormEvent } from "react";
import { LogoPicker, ResetPasswordButton } from "../../ui-extra";
import { addMember, tenantLines, tenantTeam, updateMode, updateTenant } from "../../lib/api";
import { lineLabel, MODE_LABEL, showPhone } from "../../lib/format";
import { useSession } from "../../lib/session";
import type { Line, UiStyle } from "../../lib/types";
import { Avatar, ErrorBox, Loading, Modal, PageHead, copyText, useAction, useLoad, useToast } from "../../ui";
import { useTr } from "./Layout";

export default function TrSettings() {
  const { m, isManager } = useTr();
  const { reload: reloadMe } = useSession();
  const toast = useToast();
  const [t, setT] = useState({ name: m.tenant.name, whatsapp: m.tenant.whatsapp, pickup_address: m.tenant.pickup_address, city: m.tenant.city, ui_style: m.tenant.ui_style });
  const lines = useLoad(() => tenantLines(m.tenant_id), [m.tenant_id]);
  const team = useLoad(() => tenantTeam(m.tenant_id), [m.tenant_id]);
  const [draft, setDraft] = useState<Line[]>([]);
  const [adding, setAdding] = useState(false);
  const [logoOpen, setLogoOpen] = useState(false);
  const act = useAction();

  useEffect(() => { if (lines.data) setDraft(lines.data); }, [lines.data]);

  if (!isManager) return <div className="card">Seul le gérant peut modifier les paramètres.</div>;

  const setModeField = (li: number, mi: number, patch: Partial<Line["line_modes"][number]>) =>
    setDraft(draft.map((l, i) => (i !== li ? l : { ...l, line_modes: l.line_modes.map((x, j) => (j === mi ? { ...x, ...patch } : x)) })));

  const save = (e: FormEvent) => {
    e.preventDefault();
    act.run(async () => {
      await updateTenant(m.tenant_id, t);
      const before = new Map((lines.data ?? []).flatMap((l) => l.line_modes).map((x) => [x.id, x]));
      const changed = draft.flatMap((l) => l.line_modes).filter((x) => {
        const b = before.get(x.id);
        return b && (b.price !== x.price || b.delay_label !== x.delay_label || b.active !== x.active);
      });
      await Promise.all(changed.map((x) => updateMode(x.id, { price: x.price, delay_label: x.delay_label, active: x.active })));
      await Promise.all([reloadMe(), lines.reload()]);
      toast("Paramètres enregistrés");
    });
  };

  return (
    <>
    <form className="stack" style={{ gap: 20, maxWidth: 1060 }} onSubmit={save}>
      <PageHead title="Paramètres" sub="Espace créé par Mon Colis Mali" />
      <div className="row wrap" style={{ gap: 16, alignItems: "stretch" }}>
        <section className="card" style={{ flex: "1 1 320px", padding: 22 }}>
          <h2>Mon entreprise</h2>
          <div className="row" style={{ gap: 14 }}><Avatar name={t.name} url={m.tenant.logo_url} size="lg" /><button type="button" className="btn ghost" onClick={() => setLogoOpen(true)}>Changer le logo</button></div>
          <label className="field">WhatsApp affiché aux clients<input type="tel" value={t.whatsapp} onChange={(e) => setT({ ...t, whatsapp: e.target.value })} /></label>
          <label className="field">Adresse de retrait au Mali<input value={t.pickup_address} onChange={(e) => setT({ ...t, pickup_address: e.target.value })} placeholder="Bamako, ACI 2000" /></label>

          <h2 style={{ marginTop: 8 }}>Mon équipe</h2>
          <ErrorBox error={team.error} onRetry={team.reload} />
          {team.loading && !team.data ? <Loading /> : (
            <div className="stack" style={{ gap: 10 }}>
              {(team.data ?? []).map((p) => (
                <div key={p.user_id} className="row between wrap" style={{ fontSize: 14, gap: 6 }}>
                  <span>{p.profile?.full_name} · {p.role === "gerant" ? "Gérant" : p.label || "Agent"}</span>
                  <span className="row wrap" style={{ gap: 8 }}><span className="muted">{showPhone(p.profile?.phone)}</span>
                    {p.role === "agent" && p.profile?.phone && <ResetPasswordButton phone={p.profile.phone} name={p.profile.full_name} tenantId={m.tenant_id} />}</span>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => setAdding(true)}>+ Ajouter un agent</button>
        </section>

        <section className="card" style={{ flex: "1 1 380px", padding: 22 }}>
          <h2>Mes lignes</h2>
          <ErrorBox error={lines.error} onRetry={lines.reload} />
          {lines.loading && !lines.data ? <Loading /> : draft.map((l, li) => (
            <div key={l.id} className="card flat">
              <div className="row between"><b style={{ fontSize: 15 }}>{lineLabel(l.origin_country)}</b><span className="small muted">Entrepôt {l.origin_city}</span></div>
              {l.line_modes.filter((x) => x.active).map((x) => {
                const mi = l.line_modes.indexOf(x);
                return (
                  <div key={x.id} className="row between" style={{ fontSize: 14 }}>
                    <span>{MODE_LABEL[x.mode]} · {x.delay_label}</span>
                    <span className="priceinput">
                      <input type="number" min={0} inputMode="numeric" value={x.price ?? ""} placeholder="Prix"
                        onChange={(e) => setModeField(li, mi, { price: e.target.value === "" ? null : Number(e.target.value) })} aria-label={`Tarif ${MODE_LABEL[x.mode]} ${l.origin_country}`} />
                      <span>F / {x.unit === "m3" ? "m³" : "kg"}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          <span className="small muted">Une nouvelle ligne ? Demandez-la à Mon Colis Mali : elle est ajoutée par Mon Colis Mali. Chaque ligne en plus de votre formule coûte 5 000 F / mois (voir « Mon abonnement »).</span>
        </section>
      </div>

      <section className="card" style={{ padding: 22, gap: 12 }}>
        <h2>Apparence</h2>
        <div className="row wrap">
          {(["classique", "billet"] as UiStyle[]).map((s) => (
            <label key={s} className={"pick grow" + (t.ui_style === s ? " on" : "")} style={{ flexBasis: 260 }}>
              <input type="radio" name="style" checked={t.ui_style === s} onChange={() => setT({ ...t, ui_style: s })} />
              <span><b style={{ display: "block" }}>{s === "classique" ? "Classique" : "Billet d'avion"}</b>
                <span className="small muted">{s === "classique" ? "Clair, menu sur le côté" : "Tableau des départs, colis en billets"}</span></span>
            </label>
          ))}
        </div>
        <span className="small muted">Ce style change seulement votre espace. Chaque client choisit le sien dans son profil.</span>
      </section>

      <ErrorBox error={act.error} />
      <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn lg" disabled={act.busy}>{act.busy ? "Enregistrement…" : "Enregistrer"}</button></div>
    </form>
    {logoOpen && <LogoPicker tenantId={m.tenant_id} name={m.tenant.name} current={m.tenant.logo_url} onClose={() => setLogoOpen(false)}
      onDone={async () => { setLogoOpen(false); await reloadMe(); toast("Logo enregistré"); }} />}
    {adding && <AddAgent tenantId={m.tenant_id} tenantName={m.tenant.name} onClose={() => setAdding(false)} onDone={team.reload} />}
    </>
  );
}

function AddAgent({ tenantId, tenantName, onClose, onDone }: { tenantId: string; tenantName: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ full_name: "", label: "", phone: "" });
  const [res, setRes] = useState<{ phone: string; temp_password: string | null } | null>(null);
  const act = useAction();
  const toast = useToast();

  if (res) {
    const msg = `Bonjour ${f.full_name}, vous faites partie de l'équipe ${tenantName} sur Mon Colis Mali.\nConnexion : ${location.origin}/connexion\nNuméro : ${showPhone(res.phone)}\n` +
      (res.temp_password ? `Mot de passe provisoire : ${res.temp_password}` : "Connectez-vous avec votre mot de passe habituel.");
    return (
      <Modal title="Agent ajouté" onClose={onClose}>
        <p style={{ margin: 0 }}>Envoyez-lui ses informations. <b>Le mot de passe provisoire ne sera plus affiché.</b></p>
        {res.temp_password ? <div className="secret">{res.temp_password}</div> : <div className="ok">Ce numéro avait déjà un compte : il garde son mot de passe.</div>}
        <div className="row wrap">
          <a className="btn green grow" target="_blank" rel="noreferrer" href={`https://wa.me/${res.phone}?text=${encodeURIComponent(msg)}`}>Envoyer par WhatsApp</a>
          <button type="button" className="btn ghost" onClick={async () => toast((await copyText(msg)) ? "Message copié" : "Copie impossible")}>Copier</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Ajouter un agent" onClose={onClose}>
      <label className="field">Nom complet<input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
      <label className="field">Rôle<input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Agent Guangzhou" /></label>
      <label className="field">Téléphone<input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Avec l'indicatif s'il est à l'étranger (86…, 971…)" /></label>
      <ErrorBox error={act.error} />
      <button type="button" className="btn" disabled={act.busy}
        onClick={() => act.run(async () => { const r = await addMember({ tenant_id: tenantId, ...f }); setRes(r); onDone(); })}>
        {act.busy ? "Ajout…" : "Ajouter"}</button>
    </Modal>
  );
}
