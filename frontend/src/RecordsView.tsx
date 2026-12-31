import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "./shared.js";
import MedicalFile from "./MedicalFile.jsx";
import { Evolution, CompareExams, StatusBadge, dFr, finalOf, gradeLabel } from "./Doctor.jsx";
import "./tw.css";

type Patient = { id: number; code: string; name?: string; created_at: string; birth_year?: number; diabetes?: string };
type Exam = { id: number; eye: string; exam_date: string; status: string; ai_grade: number | null; ai_discordant: boolean };
type MedFile = Partial<Record<"diabetes" | "diabetes_since" | "hba1c" | "blood_pressure" | "treatments" | "allergies" | "history" | "eye_history", string>> & { birth_year?: number };
type Data = { patient: Patient; exams: Exam[]; file: MedFile };
type Props = {
  patients: Patient[]; patientId: number | null; setPatientId: (id: number | null) => void; version: number;
  onExam: (e: { id: number; patient_id: number }) => void; onNewExam: (id: number) => void; fail: (e: Error) => void;
  go: (section: string) => void; Access?: (p: { pid: number; fail: (e: Error) => void }) => ReactNode;
};

const RECENT = "dossiers-recents";
const readRecent = (): number[] => { try { return JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { return []; } };
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const label = (p: Patient) => (p.name ? `${p.name} · ${p.code}` : p.code);
const card = "rounded-2xl border border-solid border-slate-200 bg-white p-5 shadow-sm min-w-0";
const btn = "cursor-pointer rounded-full border border-solid border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600";

const Section = ({ title, rows }: { title: string; rows: [string, ReactNode][] }) => (
  <section className={card}>
    <h3 className="m-0 mb-3 text-base font-semibold text-slate-900">{title}</h3>
    <dl className="m-0 grid gap-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 border-0 border-b border-solid border-slate-100 pb-2 text-sm">
          <dt className="text-slate-500">{k}</dt>
          <dd className="m-0 text-right font-medium whitespace-pre-line break-words text-slate-900">{v || "Non renseigné"}</dd>
        </div>
      ))}
    </dl>
  </section>
);

export default function RecordsView({ patients, patientId, setPatientId, version, onExam, onNewExam, fail, go, Access }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<number[]>(readRecent);
  const request = useRef(0);

  const load = () => {
    const n = ++request.current;
    setError("");
    if (!patientId) return setData(null);
    Promise.all([api(`/patients/${patientId}`), api(`/patients/${patientId}/file`)])
      .then(([d, file]) => { if (n === request.current) setData({ ...d, file }); })
      .catch((e: Error & { status?: number }) => { if (n !== request.current) return; if (e.status === 401) fail(e); else setError(e.message); });
  };
  useEffect(() => { setData(null); load(); }, [patientId, version]);

  const results = patients.filter((p) => norm(label(p)).includes(norm(q.trim()))).slice(0, 8);
  const select = (id: number) => {
    const next = [id, ...recent.filter((x) => x !== id)].slice(0, 4);
    setRecent(next); try { localStorage.setItem(RECENT, JSON.stringify(next)); } catch { /* stockage indisponible */ }
    setPatientId(id); setQ(""); setOpen(false);
  };
  const recents = recent.map((id) => patients.find((p) => p.id === id)).filter(Boolean) as Patient[];
  const p = data?.patient, f = data?.file, year = new Date().getFullYear();
  const exams = data ? [...data.exams].reverse() : [];

  return (
    <div className="box-border grid w-full min-w-0 gap-4 pb-28">
      <header>
        <h2 className="m-0 text-2xl font-semibold text-slate-900">Dossiers médicaux</h2>
        <p className="m-0 text-slate-500">Consulter les informations et les historiques.</p>
      </header>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="patient-search" className="text-sm font-semibold text-slate-900">Rechercher un patient</label>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{patients.length} dossier(s) accessible(s)</span>
        </div>
        <input id="patient-search" role="combobox" aria-expanded={open} aria-controls="patient-list" aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `pt-${results[active].id}` : undefined}
          className="mt-2 box-border w-full rounded-xl border border-solid border-slate-300 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-2 focus:outline-indigo-200"
          placeholder="Nom, e-mail ou identifiant" autoComplete="off" value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(Math.min(active + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
            if (e.key === "Enter" && open && results[active]) select(results[active].id);
            if (e.key === "Escape") setOpen(false);
          }} />
        {open && (
          <ul id="patient-list" role="listbox" className="m-0 mt-1 max-h-64 list-none overflow-auto rounded-xl border border-solid border-slate-200 p-1">
            {results.map((x, i) => (
              <li key={x.id} id={`pt-${x.id}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); select(x.id); }}
                className={`cursor-pointer rounded-lg px-3 py-2 text-sm break-all ${i === active ? "bg-indigo-50 text-indigo-800" : "text-slate-800"}`}>{label(x)}</li>
            ))}
            {!results.length && <li className="px-3 py-2 text-sm text-slate-500">Aucun patient ne correspond.</li>}
          </ul>
        )}
        {recents.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Récemment consultés</span>
            {recents.map((x) => <button key={x.id} type="button" className={btn} onClick={() => select(x.id)}>{x.name || x.code}</button>)}
          </div>
        )}
      </div>

      {!patientId && (
        <div className={`${card} text-center`}>
          <h3 className="m-0 mb-2 text-base font-semibold text-slate-900">{patients.length ? "Choisissez un dossier" : "Aucun dossier pour le moment"}</h3>
          <p className="mx-auto mt-0 mb-3 max-w-prose text-sm text-slate-500">Vous accédez aux dossiers des patients qui vous sont rattachés, et à ceux pour lesquels une autorisation vous a été accordée.</p>
          {!patients.length && <button type="button" className={btn} onClick={() => go("referrals")}>Voir les demandes de patients</button>}
        </div>
      )}
      {error && (
        <div className={card} role="alert">
          <p className="mt-0 text-sm text-red-700">{error}</p>
          <button type="button" className={btn} onClick={load}>Réessayer</button>
        </div>
      )}
      {patientId && !data && !error && (
        <div role="status" aria-label="Chargement du dossier" className="grid animate-pulse gap-4">
          {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-2xl bg-slate-200" />)}
        </div>
      )}

      {p && f && (
        <>
          <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <h3 className="m-0 text-xl font-semibold break-words text-slate-900">{p.name || p.code}</h3>
              <p className="m-0 text-sm break-all text-slate-500">{p.code} · Dossier créé le {dFr(p.created_at)}</p>
            </div>
            <button type="button" className={btn} onClick={() => onNewExam(p.id)}>Ajouter un examen</button>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4">
            <Section title="Profil et diabète" rows={[["Âge", f.birth_year ? `${year - f.birth_year} ans` : ""], ["Diabète", f.diabetes],
              ["Ancienneté", Number(f.diabetes_since) ? `${year - Number(f.diabetes_since)} ans` : ""], ["Dernière HbA1c", f.hba1c && `${f.hba1c} %`], ["Tension", f.blood_pressure]]} />
            <Section title="Antécédents" rows={[["Ophtalmologiques", f.eye_history], ["Médicaux", f.history]]} />
            <Section title="Traitements et allergies" rows={[["Traitements", f.treatments], ["Allergies", f.allergies]]} />
          </div>
          <details className={card} onToggle={(e) => { if (!e.currentTarget.open) load(); }}>
            <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Modifier le dossier médical</summary>
            <MedicalFile key={p.id} url={`/patients/${p.id}/file`} />
          </details>
          <section className={card}>
            <h3 className="m-0 mb-3 text-base font-semibold text-slate-900">Examens et comptes rendus</h3>
            {!exams.length ? <p className="m-0 text-sm text-slate-500">Aucun examen dans ce dossier.</p> : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {exams.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-solid border-slate-200 p-3">
                    <span className="text-sm"><b>{dFr(e.exam_date)}</b> · {e.eye}<br /><span className="text-slate-500">{gradeLabel(finalOf(e).grade, e.ai_discordant)}{e.status === "pending" ? " (IA, à vérifier)" : ""}</span></span>
                    <span className="flex items-center gap-3">
                      <StatusBadge status={e.status} />
                      <button type="button" className={btn} onClick={() => onExam({ id: e.id, patient_id: p.id })}>{e.status === "pending" ? "Valider" : "Ouvrir"}</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {exams.length > 0 && <section className={card}><Evolution exams={data!.exams} /></section>}
          {exams.length >= 2 && <section className={card}><CompareExams key={`${p.id}-${exams.length}`} exams={data!.exams} /></section>}
          {Access && <Access key={p.id} pid={p.id} fail={fail} />}
        </>
      )}
    </div>
  );
}
