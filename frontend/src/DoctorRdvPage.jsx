import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";
import { Schedule } from "./Appointments.jsx";
import "./doctor-rdv.css";

const name = (s) => (s || "").trim().toLocaleLowerCase("fr-FR").replace(/(^|[\s'-])\p{L}/gu, (m) => m.toLocaleUpperCase("fr-FR"));
const initials = (s) => name(s).split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const send = (path, body, method = "POST") => api(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });

function Row({ patient, meta, children }) {
  return <li><span className="av" aria-hidden="true">{initials(patient)}</span><div><b>{name(patient)}</b><span>{meta}</span></div><div className="acts">{children}</div></li>;
}

export default function DoctorRdvPage({ onExpired }) {
  const [data, setData] = useState(null);
  const [wait, setWait] = useState([]);
  const [msg, setMsg] = useState({ text: "" });
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [order, setOrder] = useState("old");
  const [open, setOpen] = useState(null);      // { key, mode: "accept" | "remove" | "cancel" }
  const [slot, setSlot] = useState("");
  const hours = useRef(null);
  const fail = (e) => (e.status === 401 ? onExpired() : setMsg({ bad: true, text: e.message }));
  const load = () => Promise.all([api("/rdv"), api("/rdv/waitlist")]).then(([d, w]) => { setData(d); setWait(w); }).catch(fail);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
  if (!data) return <p className={msg.bad ? "error" : "muted"} aria-live="polite">{msg.text || "Chargement des rendez-vous…"}</p>;

  const run = async (work, done) => {
    setBusy(true); setMsg({ text: "" });
    try { await work; setOpen(null); if (done) setMsg({ text: done }); } catch (e) { fail(e); }
    await load(); setBusy(false);
  };
  const start = (key, mode) => { setOpen({ key, mode }); setSlot(""); setMsg({ text: "" }); };
  const free = data.slots.filter((s) => !s.taken);
  const upcoming = data.requests.filter((r) => !r.past && (r.status === "accepted" || r.status === "pending")).reverse();
  const pending = upcoming.filter((r) => r.status === "pending");
  const confirmed = upcoming.filter((r) => r.status === "accepted");
  const list = wait.filter((w) => w.patient.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (order === "name" ? a.patient.localeCompare(b.patient, "fr") : (a.created_at || "9").localeCompare(b.created_at || "9")));
  const stats = [["Demandes à traiter", pending.length], ["Liste d'attente", wait.length], ["Rendez-vous confirmés", confirmed.length], ["Créneaux libres", free.length]];
  const sure = (label, action) => <><span className="ask">Confirmer ?</span><button className="danger" disabled={busy} onClick={action}>{label}</button><button onClick={() => setOpen(null)}>Non</button></>;

  return (
    <div className="drdv">
      <header className="hero">
        <div><h2>Mes rendez-vous</h2><p>Vos créneaux sont générés automatiquement à partir de vos horaires.</p>
          <button onClick={() => hours.current.scrollIntoView({ behavior: "smooth" })}>Gérer mes horaires</button></div>
        <ul>{stats.map(([t, n]) => <li key={t}><b>{n}</b>{t}</li>)}</ul>
      </header>
      <p className={msg.bad ? "drdv-status bad-text" : "drdv-status"} aria-live="polite">{msg.text}</p>

      {pending.length > 0 && (
        <section><h3>Demandes à traiter ({pending.length})</h3>
          <ul>{pending.map((r) => <Row key={r.id} patient={r.patient} meta={`${day(r.day)} à ${r.hour} · ${r.reason}`}>
            <button className="main" disabled={busy} onClick={() => run(send(`/rdv/${r.id}/accept`), "Demande acceptée.")}>Accepter</button>
            {open?.key === `r${r.id}` ? sure("Refuser", () => run(send(`/rdv/${r.id}/refuse`), "Demande refusée.")) : <button onClick={() => start(`r${r.id}`, "remove")}>Refuser</button>}
          </Row>)}</ul>
        </section>
      )}

      <section>
        <h3>Liste d'attente ({wait.length})</h3>
        {wait.length > 3 && <div className="tools">
          <input type="search" aria-label="Filtrer la liste d'attente" placeholder="Filtrer par nom…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Trier" value={order} onChange={(e) => setOrder(e.target.value)}><option value="old">Plus anciens d'abord</option><option value="name">Nom</option></select>
        </div>}
        {!list.length && <p className="empty">{wait.length ? "Aucun patient ne correspond." : "Aucun patient en liste d'attente."}</p>}
        <ul>{list.map((w) => {
          const mode = open?.key === `w${w.id}` && open.mode;
          return (
            <Row key={w.id} patient={w.patient} meta={w.created_at ? `Depuis le ${new Date(w.created_at).toLocaleDateString("fr-FR")}` : "Date non précisée"}>
              {mode === "accept" ? <>
                <select aria-label={`Créneau pour ${name(w.patient)}`} value={slot} onChange={(e) => setSlot(e.target.value)}>
                  <option value="">{free.length ? "Choisir un créneau…" : "Aucun créneau libre"}</option>
                  {free.map((s) => <option key={s.id} value={s.id}>{day(s.day)} à {s.hour}</option>)}
                </select>
                <button className="main" disabled={!slot || busy} onClick={() => run(send(`/rdv/waitlist/${w.id}/accept`, { slot_id: Number(slot) }), "Rendez-vous confirmé.")}>Confirmer</button>
                <button onClick={() => setOpen(null)}>Fermer</button>
              </> : mode === "remove" ? sure("Retirer", () => run(send(`/rdv/waitlist/${w.id}/done`), "Patient retiré de la liste."))
                : <><button className="main" onClick={() => start(`w${w.id}`, "accept")}>Accepter</button><button onClick={() => start(`w${w.id}`, "remove")}>Retirer</button></>}
            </Row>
          );
        })}</ul>
      </section>

      <section>
        <h3>À venir ({confirmed.length})</h3>
        {!confirmed.length && <p className="empty">Aucun rendez-vous confirmé.</p>}
        <ul>{confirmed.map((r) => <Row key={r.id} patient={r.patient} meta={`${day(r.day)} à ${r.hour} · ${r.reason}`}>
          <em>Confirmé</em>
          {open?.key === `r${r.id}` ? sure("Annuler le rendez-vous", () => run(send(`/rdv/${r.id}/cancel`), "Rendez-vous annulé.")) : <button onClick={() => start(`r${r.id}`, "cancel")}>Annuler</button>}
        </Row>)}</ul>
      </section>

      <div ref={hours}><Schedule key={JSON.stringify(data.config)} saved={data.config} run={(p) => run(p)} /></div>
    </div>
  );
}
