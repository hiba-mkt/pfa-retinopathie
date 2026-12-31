import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";
import { ExamDetail, NewExamForm, StatusBadge, dFr } from "./Doctor.jsx";
import "./exam-queue.css";

const name = (e) => (e.name ? e.name.trim().toLocaleLowerCase("fr-FR").replace(/(^|[\s'-])\p{L}/gu, (m) => m.toLocaleUpperCase("fr-FR")) : e.code);
const grade = (e) => (e.status === "pending" ? e.ai_grade : e.final_grade);
const severity = (e) => grade(e) ?? ((e.status === "pending" ? e.ai_detected : e.final_detected) ? 2.5 : -1);
const ORDERS = {
  severity: (a, b) => severity(b) - severity(a) || b.exam_date.localeCompare(a.exam_date),
  date: (a, b) => b.exam_date.localeCompare(a.exam_date) || b.id - a.id,
  status: (a, b) => (b.status === "pending") - (a.status === "pending") || b.exam_date.localeCompare(a.exam_date),
};

function Summary({ pid }) {
  const [f, setF] = useState(null);
  useEffect(() => { setF(null); api(`/patients/${pid}/file`).then(setF).catch(() => setF(false)); }, [pid]);
  if (f === null) return <p className="muted small">Chargement du dossier…</p>;
  if (f === false) return <p className="muted small">Dossier indisponible.</p>;
  const since = /^\d{4}$/.test(f.diabetes_since || "") ? `${new Date().getFullYear() - f.diabetes_since} an(s)` : null;
  return <dl className="eq-file">{[["HbA1c", f.hba1c && `${f.hba1c} %`], ["Tension", f.blood_pressure], ["Ancienneté du diabète", since], ["Type", f.diabetes]]
    .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "Non renseigné"}</dd></div>)}</dl>;
}

export default function ExamQueue({ patients, exams, examId, setExamId, patientId, setPatientId, refresh, onContext, expired, fail }) {
  const [filter, setFilter] = useState("pending");
  const [order, setOrder] = useState("severity");
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const detail = useRef(null);
  useEffect(() => { if (asking) dialog.current.showModal(); }, [asking]);
  const list = exams.filter((e) => filter === "all" || (filter === "pending") === (e.status === "pending")).sort(ORDERS[order]);
  const current = exams.find((e) => e.id === examId);
  const patient = patients.find((p) => p.id === patientId);
  const near = (e) => exams.some((x) => x.id !== e.id && x.patient_id === e.patient_id && x.eye === e.eye && Math.abs(new Date(x.exam_date) - new Date(e.exam_date)) <= 30 * 864e5);
  const remove = async () => {
    setBusy(true);
    try { await api(`/exams/${examId}?reason=${encodeURIComponent(reason.trim())}`, { method: "DELETE" }); dialog.current.close(); setExamId(null); refresh(); }
    catch (e) { dialog.current.close(); fail(e); }
    setBusy(false);
  };
  return (
    <div className="eq">
      <h2>Examens et validation</h2>
      <details className="eq-new" open={!!patientId}><summary>Nouvel examen</summary>
        <label>Patient<select value={patientId || ""} onChange={(e) => setPatientId(Number(e.target.value) || null)}>
          <option value="">Choisir un patient</option>{patients.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}</select></label>
        {patient && <NewExamForm key={patient.id} patient={patient} onCreated={(ex) => { refresh(); setExamId(ex.id); }} />}
      </details>
      <div className="eq-bar">
        <div className="tabs-l">{[["pending", "À valider"], ["done", "Validés"], ["all", "Tous"]].map(([k, l]) => <button key={k} className={filter === k ? "active" : ""} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
        <label>Trier par<select value={order} onChange={(e) => setOrder(e.target.value)}><option value="severity">Gravité</option><option value="date">Date</option><option value="status">Statut</option></select></label>
      </div>
      {list.length === 0 && <p className="empty-state">Aucun examen dans cette liste.</p>}
      <ul className="eq-list">{list.map((e) => (
        <li key={e.id}><button aria-current={e.id === examId} onClick={() => setExamId(e.id)}>
          <span><b>{name(e)}</b><small>{e.eye} · {dFr(e.exam_date)}{near(e) && <em>Même œil à moins de 30 jours</em>}</small></span>
          <span className="eq-grade">{grade(e) == null ? "Grade n.d." : `Grade ${grade(e)}/4`}<small>{e.status === "pending" ? "proposé par l'IA" : "retenu"}</small></span>
          <StatusBadge status={e.status} />
        </button></li>))}</ul>
      {current && (
        <section ref={detail}>
          <div className="eq-head"><h3>{name(current)}</h3>
            <button className="eq-go" onClick={() => detail.current.querySelector(".review")?.scrollIntoView({ behavior: "smooth", block: "center" })}>{current.status === "pending" ? "Valider ou corriger" : "Modifier le grade"}</button>
            <details className="eq-menu"><summary aria-label="Autres actions">…</summary><button onClick={() => { setReason(""); setAsking(true); }}>Supprimer l'examen</button></details>
          </div>
          <Summary pid={current.patient_id} />
          <ExamDetail key={examId} id={examId} onChanged={refresh} onContext={onContext} onUnauthorized={expired} />
        </section>
      )}
      {asking && current && (
        <dialog ref={dialog} onClose={() => setAsking(false)} aria-labelledby="del-title">
          <h3 id="del-title">Supprimer définitivement cet examen ?</h3>
          <p>{name(current)} · {current.eye} · {dFr(current.exam_date)}</p>
          {current.status !== "pending" && <p className="error">Cet examen a déjà été validé. Son compte rendu ne sera plus disponible dans l'application.</p>}
          <label>Motif (conservé dans le journal, 10 caractères minimum)<textarea rows="3" maxLength="300" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="eq-head"><button className="secondary auto" autoFocus onClick={() => dialog.current.close()}>Conserver</button>
            <button className="eq-danger" disabled={busy || reason.trim().length < 10} onClick={remove}>{busy ? "Suppression…" : "Supprimer"}</button></div>
        </dialog>
      )}
    </div>
  );
}
