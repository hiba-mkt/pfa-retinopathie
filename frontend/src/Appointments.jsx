import React, { useEffect, useState } from "react";
import { api } from "./shared.js";
import "./rdv.css";

const STATE = { pending: "En attente", accepted: "Accepté", refused: "Refusé", cancelled: "Annulé" };
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long" });
const send = (path, body, method = "POST") => api(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });

export function useRdv(url, onFail) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const fail = (e) => (e.status === 401 ? onFail() : setErr(e.message));
  const load = () => api(url).then(setData).catch(fail);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  const run = (p) => { setErr(null); return p.then(() => true).catch((e) => { fail(e); return false; }).finally(load); };
  return { data, err, run };
}

function List({ items, who, actions }) {
  const upcoming = items.filter((r) => !r.past && (r.status === "pending" || r.status === "accepted")).reverse();
  const history = items.filter((r) => !upcoming.includes(r));
  const row = (r) => (
    <li key={r.id}>
      <div><b>{day(r.day)} à {r.hour}</b><span>{who(r)} · {r.reason}</span></div>
      <span className={`rdv-state ${r.status}`}>{r.past && r.status === "pending" ? "Expiré" : STATE[r.status]}</span>
      {!r.past && actions(r)}
    </li>
  );
  return (
    <>
      <h3>À venir</h3>
      {upcoming.length ? <ul className="rdv-list">{upcoming.map(row)}</ul> : <p className="muted">Aucun rendez-vous à venir.</p>}
      {history.length > 0 && <><h3>Historique</h3><ul className="rdv-list">{history.map(row)}</ul></>}
    </>
  );
}

export function Calendar({ dates, value, onPick }) {
  const [shift, setShift] = useState(0);
  const first = new Date(`${dates[0].slice(0, 7)}-01T12:00`);
  first.setMonth(first.getMonth() + shift);
  const month = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}`;
  const size = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return (
    <div className="rdv-cal">
      <div className="rdv-cal-head">
        <button aria-label="Mois précédent" disabled={shift <= 0} onClick={() => setShift(shift - 1)}>‹</button>
        <b>{first.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</b>
        <button aria-label="Mois suivant" disabled={month >= dates[dates.length - 1].slice(0, 7)} onClick={() => setShift(shift + 1)}>›</button>
      </div>
      <div className="rdv-grid">
        {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d) => <small key={d}>{d}</small>)}
        {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: size }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, "0")}`;
          return <button key={d} disabled={!dates.includes(d)} className={value === d ? "on" : ""} onClick={() => onPick(d)}>{i + 1}</button>;
        })}
      </div>
    </div>
  );
}

export function PatientRdv({ onUnauthorized }) {
  const { data, err, run } = useRdv("/portal/rdv", onUnauthorized);
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState(null);
  const [reason, setReason] = useState("Contrôle du fond d'œil");
  if (!data) return <p className={err ? "error" : "muted"}>{err || "Chargement…"}</p>;
  const slots = data.slots.filter((s) => s.doctor_id === Number(doctor));
  const dates = [...new Set(slots.map((s) => s.day))];
  const book = async () => { if (await run(send("/portal/rdv", { slot_id: slot, reason }))) setSlot(null); };
  return (
    <div className="card">
      <h3>Prendre un rendez-vous</h3>
      <label>Ophtalmologue
        <select value={doctor} onChange={(e) => { setDoctor(e.target.value); setDate(""); setSlot(null); }}>
          <option value="">Choisir un médecin…</option>
          {data.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      {doctor && !dates.length && <p className="notice">Aucun créneau n'est actuellement disponible. Revenez consulter ce calendrier ultérieurement.</p>}
      {dates.length > 0 && <Calendar key={doctor} dates={dates} value={date} onPick={(d) => { setDate(d); setSlot(null); }} />}
      {date && <div className="rdv-chips">{slots.filter((s) => s.day === date).map((s) => <button key={s.id} className={slot === s.id ? "on" : ""} onClick={() => setSlot(s.id)}>{s.hour}</button>)}</div>}
      {slot && <><label>Motif<input value={reason} maxLength="300" onChange={(e) => setReason(e.target.value)} /></label>
        <button className="primary auto" disabled={reason.trim().length < 3} onClick={book}>Envoyer la demande</button></>}
      {err && <p className="error" role="alert">{err}</p>}
      <List items={data.mine} who={(r) => r.doctor} actions={(r) => (r.status === "pending" || r.status === "accepted") &&
        <button className="link" onClick={() => run(send(`/portal/rdv/${r.id}/cancel`))}>Annuler</button>} />
    </div>
  );
}

const DEFAULTS = { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00", duration: 30, breaks: [{ start: "12:00", end: "14:00" }], off: [] };

export function Schedule({ saved, run }) {
  const [f, setF] = useState(saved || DEFAULTS);
  const [off, setOff] = useState("");
  const [note, setNote] = useState("");
  const set = (k, v) => { setF({ ...f, [k]: v }); setNote(""); };
  const pause = (i, k, v) => set("breaks", f.breaks.map((p, n) => (n === i ? { ...p, [k]: v } : p)));
  const time = (label, value, change) => <label>{label}<input type="time" value={value} onChange={(e) => change(e.target.value)} /></label>;
  const save = () => run(send("/rdv/availability", f, "PUT").then((r) => setNote(r.outside
    ? `Enregistré. ${r.outside} rendez-vous déjà pris sont hors de ces horaires : ils sont conservés, annulez-les si nécessaire.`
    : "Disponibilités enregistrées, créneaux générés.")));
  const remove = () => run(send("/rdv/availability", null, "DELETE").then(() => setNote("Disponibilités supprimées. Les rendez-vous déjà pris sont conservés.")));
  return (
    <div className="card">
      <h3>Mes horaires de consultation</h3>
      {!saved && <p className="notice">Horaires proposés par défaut : ajustez-les puis enregistrez pour les publier.</p>}
      <div className="rdv-chips">{["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((d, i) =>
        <button key={d} aria-pressed={f.days.includes(i)} className={f.days.includes(i) ? "on" : ""} onClick={() => set("days", f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i])}>{d}</button>)}</div>
      <div className="rdv-add">
        {time("Heure de début", f.start, (v) => set("start", v))}
        {time("Heure de fin", f.end, (v) => set("end", v))}
        <label>Durée d'une consultation<select value={f.duration} onChange={(e) => set("duration", Number(e.target.value))}>{[15, 20, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
      </div>
      <b>Pauses</b>
      {f.breaks.map((p, i) => <div className="rdv-add" key={i}>{time("De", p.start, (v) => pause(i, "start", v))}{time("À", p.end, (v) => pause(i, "end", v))}
        <button className="link" onClick={() => set("breaks", f.breaks.filter((_, n) => n !== i))}>Retirer</button></div>)}
      {f.breaks.length < 5 && <button className="link" onClick={() => set("breaks", [...f.breaks, { start: "16:00", end: "16:15" }])}>+ Ajouter une pause</button>}
      <b>Dates d'indisponibilité</b>
      <div className="rdv-add"><label>Date<input type="date" value={off} onChange={(e) => setOff(e.target.value)} /></label>
        <button className="secondary auto" disabled={!off || f.off.includes(off)} onClick={() => { set("off", [...f.off, off].sort()); setOff(""); }}>Ajouter</button></div>
      {f.off.length > 0 && <div className="rdv-chips">{f.off.map((d) => <button key={d} onClick={() => set("off", f.off.filter((x) => x !== d))}>{day(d)} ×</button>)}</div>}
      <div className="rdv-chips">
        <button className="on" disabled={!f.days.length} onClick={save}>{saved ? "Enregistrer les modifications" : "Enregistrer et générer les créneaux"}</button>
        {saved && <button onClick={remove}>Supprimer mes disponibilités</button>}
      </div>
      {note && <p className="notice" role="status">{note}</p>}
    </div>
  );
}

export function DoctorRdv({ onExpired }) {
  const { data, err, run } = useRdv("/rdv", onExpired);
  if (!data) return <p className={err ? "error" : "muted"}>{err || "Chargement…"}</p>;
  const act = (r, a, label) => <button className="secondary auto" onClick={() => run(send(`/rdv/${r.id}/${a}`))}>{label}</button>;
  const count = (st) => data.requests.filter((r) => !r.past && r.status === st).length;
  const stats = [["Demandes à traiter", count("pending")], ["Rendez-vous confirmés", count("accepted")], ["Créneaux libres", data.slots.filter((s) => !s.taken).length]];
  return (
    <>
      <header className="rdv-hero">
        <div><h2>Mes rendez-vous</h2><p>Vos créneaux sont générés automatiquement à partir de vos horaires.</p></div>
        <ul>{stats.map(([t, n]) => <li key={t}><b>{n}</b>{t}</li>)}</ul>
      </header>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="card">
        <List items={data.requests} who={(r) => r.patient} actions={(r) => r.status === "pending" ? <>{act(r, "accept", "Accepter")}{act(r, "refuse", "Refuser")}</>
          : r.status === "accepted" && act(r, "cancel", "Annuler")} />
      </div>
      <Schedule key={JSON.stringify(data.config)} saved={data.config} run={run} />
    </>
  );
}
