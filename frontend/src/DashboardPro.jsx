import { CalendarDays, ClipboardCheck, Clock3, FileCheck2, FilePlus2, FileText, FolderHeart, KeyRound, LayoutDashboard, LogOut, PenLine, TriangleAlert, UserPlus, UserRound, Users } from "lucide-react";
import { GRADES } from "./shared.js";
import { StatusBadge, dFr, finalOf } from "./Doctor.jsx";
import "./doctor-ui.css";

const ICONS = { access: KeyRound, referrals: UserPlus, dashboard: LayoutDashboard, patients: Users, records: FolderHeart, exams: ClipboardCheck, reports: FileText, rdv: CalendarDays, signature: PenLine };
export function NavIcon({ name }) {
  const I = ICONS[name] || FileText;
  return <I className="nav-ico" size={17} strokeWidth={1.75} aria-hidden="true" />;
}

export default function DashboardPro({ patients, exams, onExam, go, user, onLogout }) {
  // mêmes calculs que l'ancien tableau de bord
  const pending = exams.filter((e) => e.status === "pending");
  const reviewed = exams.length - pending.length;
  const rate = exams.length ? Math.round((reviewed / exams.length) * 100) : 0;
  const severe = pending.filter((e) => e.ai_grade >= 3).length;
  const counts = GRADES.map((_, i) => exams.filter((e) => finalOf(e).grade === i).length);
  const max = Math.max(1, ...counts);
  const queue = [...pending].sort((a, b) => (b.ai_grade ?? 3.5) - (a.ai_grade ?? 3.5)).slice(0, 5);
  const kpis = [["Patients suivis", patients.length, "patients", Users, "teal"], ["Examens réalisés", exams.length, "exams", FileCheck2, "navy"],
    ["En attente de validation", pending.length, "exams", Clock3, "orange"], ["Cas sévères à vérifier", severe, "exams", TriangleAlert, "red"]];
  return (
    <div className="dp">
      <header className="dp-head">
        <div>
          <p className="dp-date">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          <h1>Tableau de bord</h1>
          <p>Bonjour, Dr {user.name.replace(/^dr\.?\s+/i, "")}.</p>
        </div>
        <div className="dp-actions">
          <button type="button" className="dp-btn primary-teal" onClick={() => go("exams")}><FilePlus2 size={16} aria-hidden="true" />Nouvel examen</button>
          <button type="button" className="dp-btn" onClick={() => go("profile")}><UserRound size={16} aria-hidden="true" />Mon profil</button>
          <button type="button" className="dp-btn icon" aria-label="Se déconnecter" title="Se déconnecter" onClick={() => onLogout(false)}><LogOut size={16} aria-hidden="true" /></button>
        </div>
      </header>

      <div className="dp-kpis">
        {kpis.map(([label, n, to, I, tone]) => (
          <button type="button" key={label} className={`dp-kpi ${tone}`} onClick={() => go(to)}>
            <span className="dp-ico"><I size={18} strokeWidth={1.75} aria-hidden="true" /></span><span><b>{n}</b><small>{label}</small></span>
          </button>
        ))}
      </div>

      <section className="dp-card">
        <div className="dp-title"><h2>File de validation prioritaire</h2><button type="button" className="dp-link" onClick={() => go("exams")}>Voir tous les examens ({pending.length} en attente)</button></div>
        {!queue.length ? <p className="dp-empty">Aucun examen en attente de validation.</p> : (
          <div className="dp-scroll"><table>
            <thead><tr><th>Patient</th><th>Date de l'examen</th><th>Œil</th><th>Degré proposé par l'IA</th><th>Statut</th><th><span className="sr">Action</span></th></tr></thead>
            <tbody>{queue.map((e) => (
              <tr key={e.id} className={e.ai_grade >= 3 ? "severe" : ""}>
                <td><b>{e.name || e.code}</b></td><td>{dFr(e.exam_date)}</td><td>{e.eye}</td>
                <td>{e.ai_grade == null ? "Non précisé" : <span className="dp-grade"><i style={{ background: GRADES[e.ai_grade].color }} />{e.ai_grade} · {GRADES[e.ai_grade].name}</span>}</td>
                <td><StatusBadge status={e.status} /></td>
                <td><button type="button" className="dp-btn small" onClick={() => onExam(e)}>Examiner</button></td>
              </tr>))}</tbody>
          </table></div>)}
      </section>

      <div className="dp-charts">
        <section className="dp-card">
          <div className="dp-title"><h2>Examens par degré de rétinopathie</h2></div>
          {counts.every((n) => !n) ? <p className="dp-empty">Aucune donnée à afficher.</p> : (
            <ul className="dp-bars">{GRADES.map((g, i) => (
              <li key={g.name} tabIndex={0} title={`Degré ${i} : ${counts[i]} examen(s)`}>
                <span>{i} · {i ? g.name : "Aucune"}</span><i><em style={{ width: `${(counts[i] / max) * 100}%`, background: g.color }} /></i><b>{counts[i]}</b>
              </li>))}</ul>)}
        </section>
        <section className="dp-card dp-rate">
          <div className="dp-title"><h2>Validation médicale</h2></div>
          <svg viewBox="0 0 42 42" role="img" aria-label={`${rate} % des examens vérifiés`}>
            <circle cx="21" cy="21" r="15.9" fill="none" stroke="#e8eef4" strokeWidth="4" />
            <circle cx="21" cy="21" r="15.9" fill="none" stroke="#1f9d6b" strokeWidth="4" pathLength="100" strokeDasharray={`${rate} 100`} transform="rotate(-90 21 21)" />
            <text x="21" y="23.5" textAnchor="middle">{rate} %</text>
          </svg>
          <p>{reviewed} vérifié(s) · {pending.length} en attente</p>
        </section>
      </div>
    </div>
  );
}
