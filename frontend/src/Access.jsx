import { useEffect, useState } from "react";
import { api } from "./shared.js";

const STATE = { pending: "En attente", granted: "Accordée", refused: "Refusée", revoked: "Retirée" };
const LEVEL = { referent: "Vous êtes référent", granted: "Accès autorisé" };

export default function Access() {
  const [patients, setPatients] = useState([]);
  const [reqs, setReqs] = useState([]);
  const [journal, setJournal] = useState(null);
  const [err, setErr] = useState(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState("");
  const load = () => Promise.all([api("/patients"), api("/access-requests")]).then(([p, r]) => { setPatients(p); setReqs(r); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  const post = (url, body) => { setErr(null); setDone(""); api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).then(() => { setDone("Action enregistrée."); load(); }).catch((e) => setErr(e.message)); };
  const ask = (p) => { const reason = window.prompt(`Motif de la demande d'accès au dossier ${p.code} :`); if (reason) post("/access-requests", { patient_id: p.id, reason }); };
  const show = (p) => api(`/patients/${p.id}/log`).then((rows) => setJournal({ p, rows })).catch((e) => setErr(e.message));
  return (
    <div className="card review-panel">
      <h2>Accès aux dossiers</h2>
      {err && <p className="error" role="alert">{err}</p>}
      {done && <p className="notice" role="status">{done}</p>}
      <input type="search" aria-label="Rechercher un patient" placeholder="Rechercher par nom ou identifiant" value={q} onChange={(e) => setQ(e.target.value)} />
      {loading && <p className="muted" role="status">Chargement des dossiers…</p>}
      <div className="tablewrap"><table className="etable">
        <thead><tr><th>Patient</th><th>Médecin référent</th><th>Votre accès</th></tr></thead>
        <tbody>{patients.filter((p) => `${p.code} ${p.name || ""}`.toLowerCase().includes(q.trim().toLowerCase())).map((p) => (
          <tr key={p.id}><td>{p.code}{p.name && ` · ${p.name}`}</td><td>{p.referent || "Non attribué"}</td>
            <td>{LEVEL[p.access] || (p.referent ? <button className="secondary" onClick={() => ask(p)}>Demander l'accès</button> : "Attribution par l'administrateur")}
              {p.access === "referent" && <button className="link" onClick={() => show(p)}>Journal</button>}</td></tr>))}</tbody>
      </table></div>
      <h3>Autorisations</h3>
      {!reqs.length && <p className="muted">Aucune demande.</p>}
      <ul>{reqs.map((r) => (
        <li key={r.id}>{r.doctor} : dossier {r.code}. Motif : {r.reason}. <b>{STATE[r.status]}</b>
          {r.mine && r.status === "pending" ? <><button className="secondary" onClick={() => post(`/access-requests/${r.id}/grant`)}>Accorder 30 jours</button><button className="secondary" onClick={() => post(`/access-requests/${r.id}/refuse`)}>Refuser</button></> : null}
          {r.mine && r.status === "granted" ? <button className="secondary" onClick={() => post(`/access-requests/${r.id}/revoke`)}>Retirer</button> : null}</li>))}</ul>
      {journal && <><h3>Journal du dossier {journal.p.code}</h3><ul>{journal.rows.map((l, i) => <li key={i}>{new Date(l.at).toLocaleString("fr-FR")} : {l.actor}, {l.action}</li>)}</ul></>}
    </div>
  );
}
