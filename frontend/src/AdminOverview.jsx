import React, { useEffect, useState } from "react";
import { api } from "./shared.js";

const day = (s) => (s ? new Date(s).toLocaleDateString("fr-FR") : "–");
const time = (s) => new Date(s).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const result = (found, grade) => (found == null ? "–" : `${found ? "Détectée" : "Non détectée"}${grade == null ? "" : ` (${grade}/4)`}`);
const STATE = { pending: "En attente", validated: "Validé", corrected: "Corrigé" };

function Table({ head, rows }) {
  if (!rows.length) return <p className="muted">Aucun élément.</p>;
  return (
    <div className="tablewrap"><table className="etable">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]}>{r.slice(1).map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

function Overview({ onLogout }) {
  const [data, setData] = useState(null);
  const [view, setView] = useState("exams");
  const [q, setQ] = useState("");
  const [err, setErr] = useState(null);
  const load = () => api("/admin/overview").then((d) => { setData(d); setErr(null); }).catch((e) => (e.status === 401 ? onLogout(true) : setErr(e.message)));
  useEffect(() => { load(); }, []);
  if (!data) return <p className={err ? "error doc-msg" : "muted doc-msg"}>{err || "Chargement…"}</p>;

  const has = (...v) => v.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const pending = data.exams.filter((e) => e.status === "pending");
  const orphans = data.patients.filter((p) => !p.doctor);
  const tables = {
    exams: ["Examens", data.exams.length, ["Date", "Patient", "Œil", "Médecin référent", "Résultat IA", "Conclusion médicale", "Statut"],
      data.exams.filter((e) => has(e.code, e.name, e.doctor, e.reviewer, STATE[e.status])).map((e) => [e.id, day(e.exam_date), e.name || e.code, e.eye, e.doctor || "Aucun",
        result(e.ai_detected, e.ai_grade), e.reviewer ? `${result(e.final_detected, e.final_grade)} par ${e.reviewer}` : "–", STATE[e.status]])],
    patients: ["Patients", data.patients.length, ["Identifiant", "Nom", "Médecin référent", "Examens"],
      data.patients.filter((p) => has(p.code, p.name, p.doctor)).map((p) => [p.id, p.code, p.name || "–", p.doctor || "Aucun", p.exams])],
    doctors: ["Médecins", data.doctors.length, ["Nom", "Spécialité vérifiée", "Patients", "Examens en attente", "Examens validés"],
      data.doctors.filter((d) => has(d.name, d.verified_specialty)).map((d) => [d.id, d.name, d.verified_specialty || "Aucune", d.patients, d.pending, d.reviewed])],
    log: ["Journal d'activité", data.log.length, ["Date", "Auteur", "Patient", "Action"],
      data.log.filter((l) => has(l.actor, l.code, l.action)).map((l) => [l.id, time(l.at), l.actor, l.code || "–", l.action])],
  };

  return (
    <div className="card">
      <div className="admin-head"><h2>Supervision</h2><button className="secondary" onClick={load}>Actualiser</button><button className="secondary" onClick={() => onLogout()}>Se déconnecter</button></div>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="kpis">{[["patients", "Patients", data.patients.length], ["doctors", "Médecins", data.doctors.length], ["exams", "Examens", data.exams.length], ["exams", "En attente", pending.length]].map(([k, t, n]) =>
        <button key={t} style={{ "--k": t === "En attente" ? "#d9962b" : "#533afd" }} onClick={() => { setView(k); setQ(t === "En attente" ? STATE.pending : ""); }}><b>{n}</b>{t}</button>)}</div>
      {orphans.length > 0 && <p className="notice">{orphans.length} patient(s) sans médecin référent : leurs examens ne sont reçus par personne. Affectez-les dans « Comptes médecins ».</p>}
      <div className="admin-head">{Object.entries(tables).map(([k, t]) => <button key={k} className={view === k ? "primary" : "secondary"} onClick={() => { setView(k); setQ(""); }}>{t[0]}</button>)}</div>
      <input type="search" aria-label="Rechercher" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
      <Table head={tables[view][2]} rows={tables[view][3]} />
      {view === "log" && <p className="muted small">Les 200 dernières entrées.</p>}
    </div>
  );
}

export default function AdminTabs({ onLogout, children }) {
  const [tab, setTab] = useState("overview");
  return (
    <>
      <div className="admin admin-tabs">
        <button className={tab === "overview" ? "primary auto" : "secondary auto"} onClick={() => setTab("overview")}>Supervision</button>
        <button className={tab === "accounts" ? "primary auto" : "secondary auto"} onClick={() => setTab("accounts")}>Comptes médecins</button>
      </div>
      {tab === "overview" ? <div className="admin wide"><Overview onLogout={onLogout} /></div> : children}
    </>
  );
}
