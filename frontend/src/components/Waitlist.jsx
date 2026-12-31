import { useEffect, useState } from "react";
import { api } from "./shared.js";

function Row({ w, reload }) {
  const [day, setDay] = useState("");
  const [hour, setHour] = useState("");
  const [err, setErr] = useState("");
  const post = (action, body) => {
    setErr("");
    api(`/rdv/waitlist/${w.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) })
      .then(reload).catch((e) => setErr(e.message));
  };
  return (
    <div>
      <p>{w.patient}, depuis le {new Date(w.created_at).toLocaleDateString("fr-FR")}{" "}
        <button className="link" onClick={() => post("done")}>Retirer</button></p>
      <div className="rdv-add">
        <label>Date<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label>Heure<input type="time" value={hour} onChange={(e) => setHour(e.target.value)} /></label>
        <button className="secondary auto" disabled={!day || !hour} onClick={() => post("schedule", { day, hour })}>Fixer le rendez-vous</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}

export default function Waitlist() {
  const [list, setList] = useState([]);
  const load = () => api("/rdv/waitlist").then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!list.length) return null;
  return (
    <div className="card">
      <h3>Liste d'attente ({list.length})</h3>
      {list.map((w) => <Row key={w.id} w={w} reload={load} />)}
    </div>
  );
}
