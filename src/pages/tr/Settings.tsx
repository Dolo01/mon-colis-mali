import { useEffect, useState, type FormEvent } from "react";
import { addMember, tenantLines, tenantTeam, updateMode, updateTenant } from "../../lib/api";
import { MODE_LABEL, showPhone } from "../../lib/format";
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
    <form className="stack" style={{ gap: 20 }} onSubmit={save}>
      <PageHead title="Paramètres" sub="Espace créé par Mon Colis Mali" />
      <div className="grid2">
        <section className="card">
          <h2>Mon entreprise</h2>
          <div className="row"><Avatar name={t.name} url={m.tenant.logo_url} size="lg" /><span className="small muted">Le logo personnalisé arrive bientôt.</span></div>
          <label className="field">Nom<input required minLength={2} maxLength={80} value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></label>
          <label className="field">WhatsApp affiché aux clients<input type="tel" value={t.whatsapp} onChange={(e) => setT({ ...t, whatsapp: e.target.value })} /></label>
          <div className="row wrap">
            <label className="field grow">Adresse de retrait au Mali<input value={t.pickup_address} onChange={(e) => setT({ ...t, pickup_address: e.target.value })} /></label>
            <label className="field" style={{ width: 140 }}>Ville<input value={t.city} onChange={(e) => setT({ ...t, city: e.target.value })} /></label>
          </div>

          <div className="row between" style={{ marginTop: 6 }}><h2>Mon équipe</h2><button type="button" className="btn sm ghost" onClick={() => setAdding(true)}>+ Ajouter un agent</button></div>
          <ErrorBox error={team.error} onRetry={team.reload} />
          {team.loading && !team.data ? <Loading /> : (
            <div className="list">
              {(team.data ?? []).map((p) => (
                <div key={p.user_id} className="row between small">
                  <span><b>{p.profile?.full_name}</b> · {p.role === "gerant" ? "Gérant" : p.label || "Agent"}</span>
                  <span className="muted mono">{showPhone(p.profile?.phone)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2>Mes lignes</h2>
          <ErrorBox error={lines.error} onRetry={lines.reload} />
          {lines.loading && !lines.data ? <Loading /> : draft.map((l, li) => (
            <div key={l.id} className="card flat">
              <div className="row between"><b>{l.origin_country} → {l.destination_city}</b><span className="small muted">Entrepôt {l.origin_city}</span></div>
              {l.line_modes.map((x, mi) => (
                <div key={x.id} className="moderow">
                  <label className="check"><input type="checkbox" checked={x.active} onChange={(e) => setModeField(li, mi, { active: e.target.checked })} /> {MODE_LABEL[x.mode]}</label>
                  <input className="input" value={x.delay_label} onChange={(e) => setModeField(li, mi, { delay_label: e.target.value })} aria-label={`Délai ${MODE_LABEL[x.mode]} ${l.origin_country}`} />
                  <span className="price">
                    <input className="input" type="number" min={0} inputMode="numeric" value={x.price ?? ""} placeholder="Prix"
                      onChange={(e) => setModeField(li, mi, { price: e.target.value === "" ? null : Number(e.target.value) })} aria-label={`Prix ${MODE_LABEL[x.mode]} ${l.origin_country}`} />
                    <span className="muted">F / {x.unit === "m3" ? "m³" : "kg"}</span>
                  </span>
                </div>
              ))}
            </div>
          ))}
          <span className="small muted">Une nouvelle ligne ? Demandez-la à Mon Colis Mali : seul le super administrateur peut l'ajouter.</span>
        </section>
      </div>

      <section className="card">
        <h2>Apparence</h2>
        <div className="row wrap">
          {(["classique", "billet"] as UiStyle[]).map((s) => (
            <label key={s} className={"pick grow" + (t.ui_style === s ? " on" : "")} style={{ flexBasis: 240 }}>
              <input type="radio" name="style" checked={t.ui_style === s} onChange={() => setT({ ...t, ui_style: s })} />
              <span><b style={{ display: "block" }}>{s === "classique" ? "Classique" : "Billet d'avion"}</b>
                <span className="small muted">{s === "classique" ? "Clair, menu sur le côté" : "Tableau des départs, colis en billets"}</span></span>
            </label>
          ))}
        </div>
        <span className="small muted">Ce style change seulement votre espace. Chaque client choisit le sien dans son profil.</span>
      </section>

      <ErrorBox error={act.error} />
      <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" disabled={act.busy}>{act.busy ? "Enregistrement…" : "Enregistrer"}</button></div>
    </form>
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
