import { useState, type ReactNode } from "react";
import { useRdv, Calendar } from "./Appointments.jsx";
import { api } from "./shared.js";
import "./tw.css";

type Appt = { id: number; day: string; hour: string; reason: string; status: "pending" | "accepted" | "refused" | "cancelled"; doctor: string; past: boolean };
type Data = { doctors: { id: number; name: string }[]; slots: { id: number; day: string; hour: string; doctor_id: number }[]; mine: Appt[] };
type Props = { onUnauthorized: () => void; onGo: (tab: "record") => void };

const STATE = { pending: "En attente", accepted: "Accepté", refused: "Refusé", cancelled: "Annulé" };
const BADGE = { pending: "bg-amber-50 text-amber-800", accepted: "bg-emerald-50 text-emerald-800", refused: "bg-red-50 text-red-800", cancelled: "bg-slate-100 text-slate-600" };
const card = "box-border min-w-0 rounded-2xl border border-solid border-slate-200 bg-white p-5 shadow-sm";
const input = "box-border w-full rounded-xl border border-solid border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const primary = "cursor-pointer rounded-full border-0 bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300";
const ghost = "cursor-pointer rounded-full border border-solid border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700";
const post = (path: string, body?: unknown) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const when = (a: Appt) => `${new Date(`${a.day}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${a.hour}`;
const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="grid min-w-0 gap-1 text-xs font-medium text-slate-500">{label}{children}</label>;

export default function PatientRendezVous({ onUnauthorized, onGo }: Props) {
  const { data, err, run } = useRdv("/portal/rdv", onUnauthorized) as { data: Data | null; err: string | null; run: (p: Promise<unknown>) => Promise<boolean> };
  const [doctor, setDoctor] = useState("");
  const [reason, setReason] = useState("Contrôle du fond d'œil");
  const [mode, setMode] = useState("Au cabinet");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<number | null>(null);
  const [tab, setTab] = useState<"next" | "past">("next");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) return (
    <div className="mx-auto box-border max-w-4xl p-4" aria-live="polite">
      {err ? <p className="text-red-700">{err}</p> : <div role="status" aria-label="Chargement" className="h-40 animate-pulse rounded-2xl bg-slate-200" />}
    </div>
  );
  const slots = data.slots.filter((s) => s.doctor_id === Number(doctor));
  const dates = [...new Set(slots.map((s) => s.day))];
  const upcoming = data.mine.filter((a) => !a.past && (a.status === "pending" || a.status === "accepted"));
  const history = data.mine.filter((a) => !upcoming.includes(a));
  const shown = tab === "next" ? upcoming : history;

  const act = async (task: Promise<unknown>, ok: string) => { setBusy(true); setNote(""); if (await run(task)) { setNote(ok); setSlot(null); } setBusy(false); };

  return (
    <div className="mx-auto box-border grid w-full max-w-4xl min-w-0 gap-4 px-3 pt-2 pb-28">
      <section className={card} aria-labelledby="book-title">
        <h2 id="book-title" className="m-0 mb-4 text-lg font-semibold text-slate-900">Prendre un rendez-vous</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-3">
          <Field label="Ophtalmologue">
            <select id="rdv-doctor" className={input} value={doctor} onChange={(e) => { setDoctor(e.target.value); setDate(""); setSlot(null); setNote(""); }}>
              <option value="">Choisir un médecin…</option>
              {data.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Motif"><input className={input} value={reason} maxLength={250} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Modalité">
            <select className={input} value={mode} onChange={(e) => setMode(e.target.value)}><option>Au cabinet</option><option>Téléconsultation</option></select>
          </Field>
        </div>
        {mode === "Téléconsultation" && <p className="mb-0 text-xs text-slate-500">La téléconsultation permet d'échanger, pas d'examiner le fond de l'œil.</p>}

        <div className="mt-4">
          {!doctor ? <p className="m-0 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">{data.doctors.length ? "Choisissez un médecin pour voir ses créneaux." : "Aucun ophtalmologue n'est disponible pour le moment."}</p>
          : !dates.length ? (
            <div className="rounded-xl bg-indigo-50 p-4 text-center">
              <p className="mt-0 text-sm font-semibold text-slate-900">Aucun créneau ouvert</p>
              <button type="button" className={ghost} disabled={busy} onClick={() => act(post("/portal/rdv/waitlist", { doctor_id: Number(doctor) }), "Vous êtes sur la liste d'attente. Revenez consulter les créneaux : aucune notification n'est envoyée.")}>M'inscrire sur la liste d'attente</button>
            </div>
          ) : (
            <>
              <Calendar key={doctor} dates={dates} value={date} onPick={(d: string) => { setDate(d); setSlot(null); }} />
              {date && <div role="group" aria-label="Heures disponibles" className="mt-3 flex flex-wrap gap-2">
                {slots.filter((s) => s.day === date).map((s) => <button key={s.id} type="button" aria-pressed={slot === s.id} onClick={() => setSlot(s.id)}
                  className={slot === s.id ? primary : ghost}>{s.hour}</button>)}
              </div>}
              <button type="button" className={`${primary} mt-4`} disabled={!slot || busy || reason.trim().length < 3}
                onClick={() => act(post("/portal/rdv", { slot_id: slot, reason: `${mode} · ${reason.trim()}` }), "Demande envoyée au médecin.")}>Envoyer la demande</button>
            </>
          )}
        </div>
        <p aria-live="polite" className="mb-0 text-sm text-emerald-700">{note}</p>
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        <p className="mb-0 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600"><b>Avant votre visite :</b> des gouttes peuvent dilater vos pupilles et brouiller la vue quelques heures, évitez donc de conduire. Mettez à jour « Mon dossier » et apportez vos traitements.</p>
      </section>

      <section className={card} aria-label="Mes rendez-vous">
        <div role="tablist" className="mb-3 flex gap-2">
          {([["next", `À venir (${upcoming.length})`], ["past", `Historique (${history.length})`]] as const).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tab === k ? primary : ghost}>{t}</button>
          ))}
        </div>
        {!shown.length ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
            <p className="mt-0 text-sm text-slate-500">{tab === "next" ? "Vous n'avez aucun rendez-vous prévu." : "Vos anciens rendez-vous apparaîtront ici."}</p>
            {tab === "next" && <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={primary} onClick={() => document.getElementById("rdv-doctor")?.focus()}>Choisir un ophtalmologue</button>
              <button type="button" className={ghost} onClick={() => onGo("record")}>Voir mes avis médicaux</button>
            </div>}
          </div>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {shown.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-solid border-slate-200 p-3 text-sm">
                <span className="min-w-0 break-words"><b>{when(a)}</b><br />{a.doctor}<br /><span className="text-slate-500">{a.reason}</span></span>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${BADGE[a.status]}`}>{STATE[a.status]}</span>
                  {tab === "next" && <button type="button" className={ghost} onClick={() => window.confirm("Annuler ce rendez-vous ?") && act(post(`/portal/rdv/${a.id}/cancel`), "Rendez-vous annulé.")}>Annuler</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
