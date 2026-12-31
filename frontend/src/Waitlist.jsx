import { useEffect, useState } from "react";
import { api } from "./shared.js";

const label = (s) => `${new Date(`${s.day}T12:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} à ${s.hour}`;

export default function Waitlist() {
  const [list, setList] = useState([]);
  const [slots, setSlots] = useState([]);
  const [open, setOpen] = useState(null);
  const [slot, setSlot] = useState("");
  const [msg, setMsg] = useState("");
  const load = () => api("/rdv/waitlist").then(setList).catch((e) => setMsg(e.message));
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  const choose = async (id) => {
    setOpen(id); setSlot(""); setMsg("");
    try { setSlots((await api("/rdv")).slots.filter((s) => !s.taken)); } catch (e) { setMsg(e.message); }
  };
  const send = async (path, body, done) => {
    try { await api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }); setOpen(null); setMsg(done); }
    catch (e) { setMsg(e.message); }
    load();
  };
  if (!list.length && !msg) return null;
  return (
    <div className="card">
      <h3>Liste d'attente ({list.length})</h3>
      {list.map((w) => (
        <div key={w.id} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 10 }}>
          <span style={{ flex: 1, minWidth: 180 }}>{w.patient}{w.created_at && `, depuis le ${new Date(w.created_at).toLocaleDateString("fr-FR")}`}</span>
          {open === w.id ? <>
            <select aria-label={`Créneau pour ${w.patient}`} value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="">{slots.length ? "Choisir un créneau…" : "Aucun créneau libre"}</option>
              {slots.map((s) => <option key={s.id} value={s.id}>{label(s)}</option>)}
            </select>
            <button className="primary auto" disabled={!slot} onClick={() => send(`/rdv/waitlist/${w.id}/accept`, { slot_id: Number(slot) }, "Rendez-vous confirmé.")}>Confirmer</button>
            <button className="link" onClick={() => setOpen(null)}>Fermer</button>
          </> : <>
            <button className="primary auto" onClick={() => choose(w.id)}>Accepter</button>
            <button className="link" onClick={() => send(`/rdv/waitlist/${w.id}/done`, null, "Patient retiré de la liste.")}>Retirer</button>
          </>}
        </div>
      ))}
      <p className="muted small" aria-live="polite">{msg}</p>
    </div>
  );
}
