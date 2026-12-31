import { useEffect, useState } from "react";
import { api } from "./shared.js";

const STATUS = { pending: "En attente", review: "En cours de vérification", info: "Complément demandé", approved: "Accepté", rejected: "Refusé", suspended: "Suspendu" };
const SPECIALTIES = ["Ophtalmologie", "Médecine générale", "Endocrinologie-diabétologie", "Médecine interne", "Autre"];
const ACTIONS = { review: ["Commencer la vérification", ["pending", "info", "rejected", "suspended"]], approve: ["Accepter", ["review"]],
  request_info: ["Demander un complément", ["pending", "review"]], reject: ["Refuser", ["pending", "review", "info"]],
  suspend: ["Suspendre", ["approved"]], reactivate: ["Réactiver", ["suspended"]] };
const EMPTY = { reason: "", organism: "Conseil régional de l'Ordre national des médecins", reference: "", specialty: "", confirmed: false, identity_ok: false, number_ok: false, document_ok: false };
const day = (s) => new Date(s).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

function Review({ d, onDone, fail }) {
  const [info, setInfo] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState(null);
  const load = () => api(`/admin/doctors/${d.id}`).then(setInfo).catch(fail);
  useEffect(() => { load(); }, [d.id, d.status]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const latest = info?.documents[info.documents.length - 1];
  const missing = [
    !d.pro_number && "numéro d'inscription (demandez un complément)",
    !SPECIALTIES.includes(d.specialty) && "spécialité déclarée (demandez un complément)",
    !latest && "justificatif (demandez un complément)",
    latest && !latest.viewed && "ouvrir le dernier justificatif",
    !f.identity_ok && "identité", !f.number_ok && "numéro", !f.document_ok && "justificatif examiné",
    !f.specialty && "spécialité confirmée", !f.confirmed && "confirmation de l'organisme",
    f.organism.trim().length < 5 && "organisme", f.reference.trim().length < 3 && "référence",
    f.reason.trim().length < 5 && "motif",
  ].filter(Boolean);
  const act = async (a) => {
    setErr(null);
    try {
      await api(`/admin/doctors/${d.id}/${a}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      setF(EMPTY); onDone(); load();
    } catch (x) { setErr(x.message); }
  };
  return (
    <section className="review-panel">
      <h3>{d.name}</h3>
      <dl>
        <dt>E-mail</dt><dd>{d.email}</dd>
        <dt>Inscription à l'Ordre (déclarée)</dt><dd>{d.pro_number || "Non renseigné"}</dd>
        <dt>Spécialité déclarée</dt><dd>{d.specialty || "Non renseignée"}</dd>
        <dt>Spécialité vérifiée</dt><dd>{d.verified_specialty || "Aucune"}</dd>
        <dt>Statut</dt><dd>{STATUS[d.status]}</dd>
        <dt>Justificatifs</dt><dd>{info?.documents.length ? info.documents.map((x, i) => <a key={x.id} className="link" href={`/api/admin/documents/${x.id}`} target="_blank" rel="noreferrer" onClick={() => setTimeout(load, 1500)}>Document {i + 1} ({day(x.at)})</a>) : "Aucun"}</dd>
      </dl>
      {d.status === "review" && <fieldset>
        <legend>Vérification auprès de l'organisme</legend>
        <p className="muted">Le numéro saisi et le document ne prouvent rien à eux seuls. Contactez l'Ordre avec des coordonnées obtenues par vous-même.</p>
        <label>Organisme contacté<input maxLength="150" value={f.organism} onChange={set("organism")} /></label>
        <label>Référence de la réponse (courrier, e-mail, interlocuteur et date)<input maxLength="150" value={f.reference} onChange={set("reference")} /></label>
        <label>Spécialité confirmée<select value={f.specialty} onChange={set("specialty")}><option value="">Choisir</option>{SPECIALTIES.map((s) => <option key={s}>{s}</option>)}</select></label>
        {[["identity_ok", "L'identité du médecin est vérifiée."], ["number_ok", "Le numéro d'inscription à l'Ordre est vérifié."], ["document_ok", "J'ai examiné le justificatif."]].map(([k, t]) => <label key={k} className="check"><input type="checkbox" checked={f[k]} onChange={set(k)} />{t}</label>)}
        <label className="check"><input type="checkbox" checked={f.confirmed} onChange={set("confirmed")} />L'organisme a confirmé l'identité, l'inscription et la spécialité.</label>
      </fieldset>}
      <label>Motif (obligatoire pour toute décision)<textarea rows="2" maxLength="500" value={f.reason} onChange={set("reason")} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      {d.status === "review" && missing.length > 0 && <p className="muted">Pour accepter, il reste : {missing.join(", ")}.</p>}
      <div className="admin-head">{Object.entries(ACTIONS).filter(([a, v]) => v[1].includes(d.status) && (a !== "reactivate" || d.verified_at)).map(([a, v]) => <button key={a} className={a === "approve" ? "primary" : "secondary"} disabled={a === "approve" && missing.length > 0} onClick={() => act(a)}>{v[0]}</button>)}</div>
      <h3>Historique des décisions</h3>
      {info?.history.length ? <ul>{info.history.map((h, i) => <li key={i}><b>{ACTIONS[h.action]?.[0]}</b> par {h.admin_name}, le {day(h.at)}{h.reason && <>. Motif : {h.reason}</>}{h.verification && <>. Vérification : {h.verification}</>}</li>)}</ul> : <p className="muted">Aucune décision enregistrée.</p>}
    </section>
  );
}

function Referents({ doctors, fail }) {
  const [rows, setRows] = useState([]);
  const load = () => api("/admin/patients").then(setRows).catch(fail);
  useEffect(() => { load(); }, []);
  const set = (pid, id) => api(`/admin/patients/${pid}/referent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doctor_id: Number(id) }) }).then(load).catch(fail);
  return (
    <section className="review-panel">
      <h3>Médecin référent des patients</h3>
      <div className="tablewrap"><table className="etable"><tbody>{rows.map((p) => (
        <tr key={p.id}><td>{p.code}{p.name && ` · ${p.name}`}</td><td>
          <select aria-label="Médecin référent" value={p.referent_id || ""} onChange={(e) => set(p.id, e.target.value)}>
            <option value="" disabled>Aucun référent</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></td></tr>))}</tbody></table></div>
    </section>
  );
}

export default function Admin({ user, onLogout }) {
  const [list, setList] = useState([]);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState(null);
  const fail = (e) => (e.status === 401 ? onLogout(true) : setErr(e.message));
  const load = () => api("/admin/doctors").then(setList).catch(fail);
  useEffect(() => { load(); }, []);
  const shown = filter === "all" ? list : list.filter((d) => d.status === filter);
  const current = list.find((d) => d.id === open);
  return (
    <div className="admin">
      <div className="card">
        <div className="admin-head"><h2>Administration</h2><span className="muted">{user.name}</span><button className="secondary" onClick={() => onLogout()}>Se déconnecter</button></div>
        <div className="admin-head">{[["all", "Tous les médecins"], ...Object.entries(STATUS)].map(([k, v]) => <button key={k} className={filter === k ? "primary" : "secondary"} onClick={() => { setFilter(k); setOpen(null); }}>{v} ({k === "all" ? list.length : list.filter((d) => d.status === k).length})</button>)}</div>
        {err && <p className="error" role="alert">{err}</p>}
        {!shown.length ? <p className="muted">Aucun compte dans cette catégorie.</p> : (
          <div className="tablewrap"><table className="etable">
            <thead><tr><th>Médecin</th><th>Spécialité</th><th>Inscription</th><th>Statut</th><th></th></tr></thead>
            <tbody>{shown.map((d) => (
              <tr key={d.id}>
                <td>{d.name}<br /><span className="muted">{d.email}</span></td>
                <td>{d.verified_specialty || `${d.specialty || "Non renseignée"} (à vérifier)`}</td>
                <td>{day(d.created_at)}</td>
                <td>{STATUS[d.status]}</td>
                <td><button className="secondary" onClick={() => setOpen(d.id)}>Examiner</button></td>
              </tr>))}</tbody>
          </table></div>)}
        <Referents doctors={list.filter((d) => d.status === "approved")} fail={fail} />
        {current && <Review key={current.id} d={current} onDone={load} fail={fail} />}
      </div>
    </div>
  );
}
