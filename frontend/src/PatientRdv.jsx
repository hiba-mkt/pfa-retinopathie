import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";
import { Calendar } from "./Appointments.jsx";
import "./patient-rdv.css";

const STATE = { pending: "En attente", accepted: "Accepté", refused: "Refusé", cancelled: "Annulé" };
const KINDS = ["Contrôle du fond d'œil", "Suivi de rétinopathie", "Baisse de la vue", "Autre consultation"];
const MODES = ["Au cabinet", "Téléconsultation"];
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const send = (path, body, method = "POST") => api(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
const active = (r) => !r.past && (r.status === "pending" || r.status === "accepted");
const parts = (reason) => { const [kind, mode] = reason.split(" · "); return { kind, mode: mode || "Modalité non précisée" }; };

export default function PatientRdv({ onUnauthorized, onAdvice }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState(null);
  const [kind, setKind] = useState(KINDS[0]);
  const [mode, setMode] = useState(MODES[0]);
  const [moving, setMoving] = useState(null);
  const [asked, setAsked] = useState(null);
  const dialog = useRef(null);
  const top = useRef(null);
  const fail = (e) => (e.status === 401 ? onUnauthorized() : setErr(e.message));
  const load = () => api("/portal/rdv").then(setData).catch(fail);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  useEffect(() => { if (asked) dialog.current.showModal(); }, [asked]);
  if (!data) return <p className={err ? "error" : "muted"} aria-live="polite">{err || "Chargement des rendez-vous…"}</p>;

  const run = async (p) => { setBusy(true); setErr(null); let ok = true; await p.catch((e) => { ok = false; fail(e); }); await load(); setBusy(false); return ok; };
  const free = (id) => data.slots.filter((s) => s.doctor_id === id);
  const pick = (id) => { setDoctor(id); setDate(""); setSlot(null); };
  const slots = free(Number(doctor));
  const dates = [...new Set(slots.map((s) => s.day))];
  const waiting = data.waiting || [];
  const ready = data.doctors.filter((d) => waiting.includes(d.id) && free(d.id).length);
  const others = data.doctors.filter((d) => d.id !== Number(doctor) && free(d.id).length);
  const upcoming = data.mine.filter(active).reverse();
  const history = data.mine.filter((r) => !active(r));
  const close = upcoming.some((a, i) => upcoming.slice(i + 1).some((b) => a.doctor === b.doctor && parts(a.reason).kind === parts(b.reason).kind
    && Math.abs(new Date(a.day) - new Date(b.day)) <= 14 * 864e5));
  const book = async () => {
    if (await run(send("/portal/rdv", { slot_id: slot, reason: `${kind} · ${mode}`, replace_id: moving?.id ?? null }))) { setSlot(null); setMoving(null); }
  };
  const move = (r) => {
    setMoving(r); pick(String(data.doctors.find((d) => d.name === r.doctor)?.id || ""));
    const p = parts(r.reason); setKind(p.kind); if (MODES.includes(p.mode)) setMode(p.mode);
    top.current.scrollIntoView({ behavior: "smooth" });
  };
  const card = (r, actions) => {
    const p = parts(r.reason);
    return (
      <li key={r.id} className={r.status}>
        <div><b>{day(r.day)} à {r.hour}</b><span>{r.doctor}</span><span>{p.kind} · {p.mode}</span></div>
        <em>{r.past && r.status === "pending" ? "Expiré" : STATE[r.status]}</em>
        {actions && <div className="acts">{actions}</div>}
      </li>
    );
  };

  return (
    <div className="prdv">
      {ready.length > 0 && <p className="info" role="status">Des créneaux sont libres chez {ready.map((d) => d.name).join(", ")}.</p>}
      <section ref={top}>
        <h3>{moving ? `Reprogrammer le rendez-vous du ${day(moving.day)}` : "Prendre un rendez-vous"}</h3>
        {moving && <button className="txt" onClick={() => setMoving(null)}>Abandonner la reprogrammation</button>}
        <div className="grid">
          <label>Ophtalmologue<select value={doctor} onChange={(e) => pick(e.target.value)}>
            <option value="">Choisir un praticien…</option>
            {data.doctors.filter((d) => String(d.id) === doctor || d.name.toLowerCase().includes(q.trim().toLowerCase())).map((d) =>
              <option key={d.id} value={d.id}>{d.name} · {free(d.id).length ? "disponible" : "complet"}</option>)}
          </select></label>
          <label>Motif<select value={kind} onChange={(e) => setKind(e.target.value)}>{[...new Set([...KINDS, kind])].map((k) => <option key={k}>{k}</option>)}</select></label>
          <label>Modalité<select value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
        </div>
        {mode === MODES[1] && <p className="note">La téléconsultation ne permet pas de réaliser un fond d'œil. Les modalités de connexion sont à convenir avec le praticien.</p>}
        {doctor && !dates.length && (
          <div className="empty">
            <b>Aucun nouveau créneau n'est libre chez ce praticien.</b>
            <p>Vos rendez-vous déjà pris restent inchangés.</p>
            {waiting.includes(Number(doctor))
              ? <button className="alt" disabled={busy} onClick={() => run(send(`/portal/waitlist/${doctor}`, null, "DELETE"))}>Quitter la liste d'attente</button>
              : <button className="main" disabled={busy} onClick={() => run(send(`/portal/waitlist/${doctor}`))}>Rejoindre la liste d'attente</button>}
            <small>Le signalement s'affiche dans cette page. Aucun e-mail ni SMS n'est envoyé, et aucun créneau n'est réservé.</small>
            {others.length > 0 && <div className="acts"><span>Disponibles :</span>{others.map((d) => <button className="alt" key={d.id} onClick={() => { setQ(""); pick(String(d.id)); }}>{d.name}</button>)}</div>}
          </div>
        )}
        {dates.length > 0 && <Calendar key={doctor} dates={dates} value={date} onPick={(d) => { setDate(d); setSlot(null); }} />}
        {date && <div className="acts">{slots.filter((s) => s.day === date).map((s) => <button key={s.id} aria-pressed={slot === s.id} className={slot === s.id ? "main" : "alt"} onClick={() => setSlot(s.id)}>{s.hour}</button>)}</div>}
        {slot && <button className="main" disabled={busy} onClick={book}>{busy ? "Envoi…" : moving ? "Confirmer le nouveau créneau" : "Envoyer la demande"}</button>}
        {err && <p className="bad" role="alert">{err}</p>}
        <p className="note"><b>Avant un fond d'œil :</b> des gouttes peuvent dilater la pupille et brouiller la vue quelques heures, évitez de conduire. Mettez à jour « Mon dossier ».</p>
      </section>
      <section>
        <h3>À venir</h3>
        {close && <p className="note">Deux rendez-vous proches ont le même motif et le même praticien. Vérifiez qu'ils sont tous les deux nécessaires.</p>}
        {upcoming.length ? <ul>{upcoming.map((r) => card(r, <>
          <button className="alt" onClick={() => move(r)}>Reprogrammer</button><button className="danger" onClick={() => setAsked(r)}>Annuler</button></>))}</ul>
          : <p className="muted">Aucun rendez-vous à venir.</p>}
      </section>
      <section>
        <h3>Historique</h3>
        {history.length ? <ul>{history.map((r) => card(r, r.past && r.status === "accepted" && <button className="alt" onClick={onAdvice}>Voir « Avis du médecin »</button>))}</ul>
          : <p className="muted">Aucune consultation passée.</p>}
      </section>
      {asked && (
        <dialog ref={dialog} onClose={() => setAsked(null)} aria-labelledby="cancel-title">
          <h3 id="cancel-title">Annuler ce rendez-vous ?</h3>
          <p>{day(asked.day)} à {asked.hour}, {asked.doctor}</p>
          <div className="acts"><button className="alt" autoFocus onClick={() => dialog.current.close()}>Conserver</button>
            <button className="danger" disabled={busy} onClick={async () => { await run(send(`/portal/rdv/${asked.id}/cancel`)); dialog.current.close(); }}>Oui, annuler</button></div>
        </dialog>
      )}
    </div>
  );
}
