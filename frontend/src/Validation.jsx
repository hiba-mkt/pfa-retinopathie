import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";
import { NewExamForm, ExamDetail, StatusBadge, finalOf, dFr, gradeLabel } from "./Doctor.jsx";

const who = (x) => `${x.name || x.code}`;
const FILTERS = [["pending", "À valider", (e) => e.status === "pending"], ["done", "Validés", (e) => e.status !== "pending"], ["all", "Tous", () => true]];
// file d'attente : degré incertain ou grave d'abord, puis la demande la plus ancienne
const urgency = (a, b) => (b.ai_grade ?? 3.5) - (a.ai_grade ?? 3.5) || String(a.created_at).localeCompare(String(b.created_at));
const age = (d) => {
  const n = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return Number.isNaN(n) ? "" : n <= 0 ? "aujourd'hui" : `il y a ${n} j`;
};

export default function Validation({ patients, exams, examId, setExamId, patientId, setPatientId, refresh, onContext, expired, fail, wantNew, onNewShown }) {
  const [filter, setFilter] = useState("pending");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState(null);
  const dialog = useRef(null);
  const last = useRef(null);
  const q = query.trim().toLowerCase();
  const test = FILTERS.find((f) => f[0] === filter)[2];
  const list = exams.filter((e) => test(e) && (!q || `${e.name || ""} ${e.code}`.toLowerCase().includes(q)));
  if (filter === "pending") list.sort(urgency);
  const current = exams.find((e) => e.id === examId);

  useEffect(() => { if (wantNew) { setCreating(true); onNewShown(); } }, [wantNew]);
  useEffect(() => { if (creating && !dialog.current.open) dialog.current.showModal(); }, [creating]);
  useEffect(() => { if (!examId && list.length) setExamId(list[0].id); }, [examId, filter, exams.length]);
  // après validation ou correction : passage à l'examen en attente suivant
  useEffect(() => {
    const before = last.current;
    last.current = current ? { id: current.id, status: current.status } : null;
    if (!current) return;
    if (before?.id === current.id && before.status === "pending" && current.status !== "pending") {
      const next = exams.filter((e) => e.status === "pending").sort(urgency)[0];
      setNotice(`Examen de ${who(current)} enregistré.${next ? " Voici le suivant." : " Plus aucun examen en attente."}`);
      if (filter === "pending") setExamId(next ? next.id : null);
    } else if (!before && filter === "pending" && current.status !== "pending") setFilter("all");
  }, [current?.id, current?.status]);

  const remove = async () => {
    if (!window.confirm("Supprimer cet examen et ses images ? Cette action est définitive.")) return;
    try { await api(`/exams/${examId}`, { method: "DELETE" }); setExamId(null); refresh(); } catch (e) { fail(e); }
  };
  const patient = patients.find((p) => p.id === patientId);

  return (
    <>
      <div className="phead">
        <div><h2>Examens et validation</h2><p className="muted">Les cas les plus graves sont en haut de la file.</p></div>
        <button className="primary auto" onClick={() => setCreating(true)}>Nouvel examen</button>
      </div>
      {notice && <p className="v-notice" role="status">{notice}<button className="link" onClick={() => setNotice(null)}>Fermer</button></p>}
      <div className="vsplit">
        <div className="v-list">
          <input className="search" placeholder="Rechercher un patient" aria-label="Rechercher un patient" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="tabs-l">
            {FILTERS.map(([k, label, f]) => <button key={k} className={filter === k ? "active" : ""} onClick={() => setFilter(k)}>{label} ({exams.filter(f).length})</button>)}
          </div>
          {list.length === 0 && <p className="empty-state">{q ? "Aucun patient ne correspond." : filter === "pending" ? "Tout est validé." : "Aucun examen."}</p>}
          <ul>
            {list.map((e) => (
              <li key={e.id}>
                <button className={e.id === examId ? "on" : ""} onClick={() => { setExamId(e.id); setNotice(null); }}>
                  <span><b>{who(e)}</b><StatusBadge status={e.status} /></span>
                  <span>{gradeLabel(finalOf(e).grade, e.ai_discordant)}{finalOf(e).reviewed ? "" : " (IA)"} · {e.eye}</span>
                  <small>{dFr(e.exam_date)} · {e.from_patient ? "envoyé par le patient" : "créé par un médecin"} {age(e.created_at)}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="v-detail">
          {current ? (
            <>
              <div className="sec-row"><h3 className="sec">{who(current)}</h3><button className="link danger" onClick={remove}>Supprimer l'examen</button></div>
              <ExamDetail key={examId} id={examId} onChanged={refresh} onContext={onContext} onUnauthorized={expired} />
            </>
          ) : <p className="empty-state">Sélectionnez un examen dans la liste.</p>}
        </div>
      </div>
      {creating && (
        <dialog ref={dialog} className="nx" onClose={() => setCreating(false)}>
          <div className="sec-row"><h3 className="sec">Nouvel examen</h3><button type="button" className="link" onClick={() => dialog.current.close()}>Fermer</button></div>
          <label className="pick">Patient
            <select value={patientId || ""} onChange={(e) => setPatientId(Number(e.target.value) || null)}>
              <option value="">Choisir un patient</option>
              {patients.map((x) => <option key={x.id} value={x.id}>{x.code}{x.name ? ` · ${x.name}` : ""}</option>)}
            </select>
          </label>
          <NewExamForm patient={patient} onCreated={(ex) => { dialog.current.close(); refresh(); setExamId(ex.id); }} />
        </dialog>
      )}
    </>
  );
}
