import DashboardPro, { NavIcon } from "./DashboardPro.jsx";
import DoctorRdvPage from "./DoctorRdvPage.jsx";
import Waitlist from "./Waitlist.jsx";
import Profile from "./Profile.tsx";
import RecordsView from "./RecordsView.tsx";
import Referrals, { useReferrals } from "./Referrals.jsx";
import Signature from "./Signature.jsx";
import { DoctorRdv } from "./Appointments.jsx";
﻿import Access from "./Access.jsx";
import Validation from "./Validation.jsx";
import { useEffect, useState } from "react";
import { GRADES, pct, api } from "./shared.js";
import { NewPatientForm, StatusBadge, Evolution, ExamTable, CompareExams, finalOf, dFr, gradeLabel } from "./Doctor.jsx";
import MedicalFile from "./MedicalFile.jsx";
import { buildReport, downloadReport } from "./report.js";

const SECTIONS = [["access", "Accès aux dossiers"], ["referrals", "Demandes de patients"], ["dashboard", "Tableau de bord"], ["patients", "Gestion des patients"], ["records", "Dossiers médicaux"],
  ["exams", "Examens et validation"], ["reports", "Comptes rendus"], ["rdv", "Rendez-vous"], ["signature", "Ma signature"]];

const matches = (q, ...values) => values.some((v) => (v || "").toLowerCase().includes(q.trim().toLowerCase()));
const who = (x) => `${x.code}${x.name ? ` · ${x.name}` : ""}`;

function Head({ title, text, children }) {
  return <div className="phead"><div><h2>{title}</h2><p className="muted">{text}</p></div>{children}</div>;
}

// Liste d'examens commune au tableau de bord, à la validation et aux comptes rendus
function ExamList({ exams, selected, onOpen, action, empty }) {
  if (!exams.length) return <p className="empty-state">{empty}</p>;
  return (
    <div className="tablewrap">
      <table className="etable">
        <thead><tr><th>Patient</th><th>Date</th><th>Œil</th><th>Degré</th><th>Statut</th><th /></tr></thead>
        <tbody>
          {exams.map((e) => {
            const f = finalOf(e);
            return (
              <tr key={e.id} className={selected === e.id ? "on" : ""} onClick={() => onOpen(e)}>
                <td>{who(e)}</td><td>{dFr(e.exam_date)}</td><td>{e.eye}</td>
                <td>{gradeLabel(f.grade, e.ai_discordant)}{f.reviewed ? "" : " (IA)"}</td>
                <td><StatusBadge status={e.status} /></td>
                <td><button className="link" onClick={(ev) => { ev.stopPropagation(); onOpen(e); }}>{action}</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// 1. Tableau de bord
function Dashboard({ patients, exams, onExam, go }) {
  const pending = exams.filter((e) => e.status === "pending");
  const reviewed = exams.length - pending.length;
  const rate = exams.length ? Math.round((reviewed / exams.length) * 100) : 0;
  const severe = pending.filter((e) => e.ai_grade >= 3).length;
  const counts = GRADES.map((_, i) => exams.filter((e) => finalOf(e).grade === i).length);
  const max = Math.max(1, ...counts);
  const kpis = [["Patients suivis", patients.length, "patients", "#1d6a85"], ["Examens réalisés", exams.length, "exams", "#4b5fa8"],
    ["En attente de validation", pending.length, "exams", "#d9962b"], ["Sévères à vérifier", severe, "exams", "#c2503c"]];
  return (
    <>
      <Head title="Tableau de bord" text={new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>
        <button className="primary auto" onClick={() => go("exams")}>Nouvel examen</button>
      </Head>
      <div className="kpis">{kpis.map(([label, n, to, color]) => <button key={label} style={{ "--k": color }} onClick={() => go(to)}><span>{label}</span><b>{n}</b></button>)}</div>
      <div className="dash">
        <div className="card">
          <h3>Répartition par degré</h3>
          <div className="columns">
            {GRADES.map((g, i) => <div key={g.name}><b>{counts[i]}</b><i style={{ height: `${(counts[i] / max) * 120 + 4}px`, background: g.color }} /><span>{i} · {i ? g.name : "Aucune"}</span></div>)}
          </div>
        </div>
        <div className="card center">
          <h3>Validation médicale</h3>
          <div className="donut" style={{ background: `conic-gradient(var(--clear) ${rate}%, #e4ecef 0)` }}><span>{rate} %</span></div>
          <p className="muted small">{reviewed} examen(s) vérifié(s) sur {exams.length}</p>
        </div>
      </div>
      <div className="card">
        <h3>File de validation prioritaire</h3>
        <ExamList exams={[...pending].sort((a, b) => (b.ai_grade ?? 3.5) - (a.ai_grade ?? 3.5)).slice(0, 5)} onOpen={onExam} action="Examiner" empty="Aucun examen en attente de validation." />
      </div>
    </>
  );
}

// 2. Gestion des patients
function Patients({ patients, onOpen, onCreated }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const list = patients.filter((p) => matches(q, p.code, p.name));
  return (
    <>
      <Head title="Gestion des patients" text="Ajouter, rechercher et consulter les patients."><button className="primary auto" onClick={() => setAdding(true)}>Ajouter un patient</button></Head>
      {adding && <NewPatientForm onCancel={() => setAdding(false)} onCreated={(p) => { setAdding(false); onCreated(p); }} />}
      <input className="search" placeholder="Rechercher par identifiant ou nom" aria-label="Rechercher un patient" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0 ? <p className="empty-state">{patients.length ? "Aucun patient ne correspond." : "Aucun patient. Ajoutez le premier."}</p> : (
        <div className="tablewrap">
          <table className="etable">
            <thead><tr><th>Patient</th><th>Naissance</th><th>Diabète</th><th>Examens</th><th>Dernier examen</th><th /></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} onClick={() => onOpen(p.id)}>
                  <td>{who(p)}</td><td>{p.birth_year || "–"}</td><td>{p.diabetes || "–"}</td>
                  <td>{p.exams_count}{p.pending > 0 ? ` (${p.pending} à valider)` : ""}</td><td>{p.last ? dFr(p.last.exam_date) : "–"}</td>
                  <td><button className="link" onClick={(ev) => { ev.stopPropagation(); onOpen(p.id); }}>Ouvrir le dossier</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// Accès du patient à son espace personnel
function PatientAccess({ pid, fail }) {
  const [access, setAccess] = useState(null);
  const [password, setPassword] = useState(null);
  useEffect(() => { api(`/patients/${pid}/access`).then(setAccess).catch(fail); }, [pid]);
  const create = async () => {
    try { const r = await api(`/patients/${pid}/access`, { method: "POST" }); setAccess({ username: r.username }); setPassword(r.password); } catch (e) { fail(e); }
  };
  if (!access) return null;
  return (
    <div className="access">
      <b>Espace patient</b>
      <span>{access.username ? `Accès actif. Identifiant : ${access.username}` : "Aucun accès créé."}</span>
      {!access.username && <button className="secondary auto" onClick={create}>Créer l'accès</button>}
      {password && <p>Mot de passe provisoire : <code>{password}</code>. Notez-le et remettez-le au patient : il ne sera plus affiché.</p>}
    </div>
  );
}

// 3. Dossiers médicaux
// 5. Comptes rendus
function Reports({ exams, fail }) {
  const [q, setQ] = useState("");
  const [report, setReport] = useState(null);   // { id, html, name }
  const [busy, setBusy] = useState(false);
  const done = exams.filter((e) => e.status !== "pending" && matches(q, e.code, e.name));
  const open = async (x) => {
    setBusy(true); setReport(null);
    try {
      const e = await api(`/exams/${x.id}`);
      setReport({ id: e.id, html: await buildReport(e), name: `compte-rendu_${e.patient.code.replace(/[^A-Za-z0-9_-]+/g, "-")}_${e.exam_date}.html` });
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const print = () => { const w = document.getElementById("report-frame").contentWindow; w.focus(); w.print(); };
  return (
    <>
      <Head title="Comptes rendus" text="Consulter, télécharger et imprimer les rapports des examens validés ou corrigés." />
      <input className="search" placeholder="Rechercher par identifiant ou nom" aria-label="Rechercher un compte rendu" value={q} onChange={(e) => setQ(e.target.value)} />
      <ExamList exams={done} selected={report?.id} onOpen={open} action="Consulter" empty="Aucun compte rendu. Validez d'abord un examen." />
      {busy && <p className="muted">Préparation du compte rendu…</p>}
      {report && (
        <>
          <div className="actions">
            <button className="primary auto" onClick={print}>Imprimer ou enregistrer en PDF</button>
            <button className="secondary auto" onClick={() => downloadReport(report.html, report.name)}>Télécharger (PDF)</button>
            <button className="link" onClick={() => setReport(null)}>Fermer</button>
          </div>
          <iframe id="report-frame" className="report-frame" onLoad={(e) => { const f = e.currentTarget; f.style.height = "0px"; f.style.height = `${f.contentDocument.documentElement.scrollHeight + 4}px`; }} title="Aperçu du compte rendu" srcDoc={report.html} />
        </>
      )}
    </>
  );
}

export default function Workspace({ user, onLogout, onContext }) {
  const [section, setSection] = useState("dashboard");
  const [referrals, reloadReferrals] = useReferrals();
  const asked = referrals.filter((r) => r.status === "pending").length;
  const [patients, setPatients] = useState([]);
  const [exams, setExams] = useState([]);
  const [patientId, setPatientId] = useState(null);
  const [examId, setExamId] = useState(null);
  const [version, setVersion] = useState(0);
  const [wantNew, setWantNew] = useState(false);
  const [err, setErr] = useState(null);
  const fail = (e) => (e.status === 401 ? onLogout(true) : setErr(e.status === 405 || e.status === 404 ? `${e.message} : vérifiez que l'API a été relancée.` : e.message));
  const refresh = () => {
    setVersion((v) => v + 1);
    Promise.all([api("/patients"), api("/exams")]).then(([p, x]) => { setPatients(p.filter((i) => i.access)); setExams(x); setErr(null); }).catch(fail);
  };
  useEffect(refresh, [section]);
  useEffect(() => { if (onContext && (section !== "exams" || !examId)) onContext(null); }, [section, examId]);
  const openRecord = (id) => { setPatientId(id); setSection("records"); };
  const openExam = (e) => { setExamId(e.id); setPatientId(e.patient_id); setSection("exams"); };
  const pending = exams.filter((e) => e.status === "pending").length;
  return (
    <div className="clinic">
      <aside className="plist">
        <nav className="sidenav" aria-label="Espace médecin">
          {SECTIONS.map(([k, label]) => (
            <button key={k} className={section === k ? "on" : ""} aria-current={section === k ? "page" : undefined} onClick={() => setSection(k)}>
              <NavIcon name={k} />{label}{k === "referrals" && asked > 0 ? ` (${asked})` : ""}{k === "exams" && pending > 0 && <i>{pending}</i>}
            </button>
          ))}
        </nav>
        <div className="who"><button type="button" className="profile-link" onClick={() => setSection("profile")}><span>Connecté : <b>{user.name}</b><br />Mon profil</span></button><button className="link" onClick={() => onLogout(false)}>Déconnexion</button></div>
      </aside>
      <section className="pmain">
        {err && <p className="error" role="alert">{err}</p>}
        {section === "access" && <Access />}
        {section === "profile" && <Profile role="doctor" onLink={() => setSection("signature")} onLogout={() => onLogout(false)} />}
        {section === "referrals" && <Referrals list={referrals} reload={reloadReferrals} onAccepted={refresh} />}
        {section === "dashboard" && <DashboardPro patients={patients} exams={exams} onExam={openExam} go={setSection} user={user} onLogout={onLogout} />}
        {section === "patients" && <Patients patients={patients} onOpen={openRecord} onCreated={(p) => { refresh(); openRecord(p.id); }} />}
        {section === "records" && <RecordsView go={setSection} Access={PatientAccess} patients={patients} patientId={patientId} setPatientId={setPatientId} version={version} onExam={openExam} fail={fail}
          onNewExam={(id) => { setPatientId(id); setExamId(null); setWantNew(true); setSection("exams"); }} onDeleted={() => { setPatientId(null); setExamId(null); refresh(); }} />}
        {section === "exams" && <Validation patients={patients} exams={exams} examId={examId} setExamId={setExamId} patientId={patientId} setPatientId={setPatientId}
          refresh={refresh} onContext={onContext} expired={() => onLogout(true)} fail={fail} wantNew={wantNew} onNewShown={() => setWantNew(false)} />}
        {section === "reports" && <Reports exams={exams} fail={fail} />}
        {section === "signature" && <Signature onExpired={() => onLogout(true)} />}
        {section === "rdv" && <DoctorRdvPage onExpired={() => onLogout(true)} />}
      </section>
    </div>
  );
}

