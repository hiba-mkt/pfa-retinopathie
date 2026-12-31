import { useEffect, useState } from "react";
import { api } from "./shared.js";
import "./referral.css";

const LABEL = { pending: "En attente", accepted: "Acceptée", refused: "Refusée" };

export function useReferrals() {
  const [list, setList] = useState([]);
  const load = () => api("/referrals").then(setList).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  return [list, load];
}

export default function Referrals({ list, reload, onAccepted }) {
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(null);
  const decide = async (r, action) => {
    if (action === "refuse" && !window.confirm(`Refuser la demande de ${r.name || r.code} ?`)) return;
    setErr(null); setBusy(r.id);
    try {
      await api(`/referrals/${r.id}/${action}`, { method: "POST" });
      if (action === "accept") onAccepted();
    } catch (e) { setErr(e.message); } finally { setBusy(null); reload(); }
  };
  return (
    <>
      <div className="phead"><div><h2>Demandes de rattachement</h2><p className="muted">Patients qui souhaitent être suivis par vous.</p></div></div>
      {err && <p className="error" role="alert">{err}</p>}
      {list.length === 0 && <p className="empty-state">Aucune demande pour le moment.</p>}
      {list.map((r) => (
        <div className="card" key={r.id}>
          <div className="ref-row">
            <span><b>{r.name || r.code}</b><br /><small className="muted">{r.code} · Naissance : {r.birth_year || "non renseignée"} · Diabète : {r.diabetes || "non précisé"}<br />Demande du {new Date(r.created_at).toLocaleDateString("fr-FR")}</small></span>
            {r.status === "pending" ? (
              <span className="ref-row">
                <button className="primary auto" disabled={busy === r.id} onClick={() => decide(r, "accept")}>Accepter</button>
                <button className="secondary auto" disabled={busy === r.id} onClick={() => decide(r, "refuse")}>Refuser</button>
              </span>
            ) : <span className={`ref-badge ${r.status}`}>{LABEL[r.status]}</span>}
          </div>
        </div>
      ))}
    </>
  );
}
