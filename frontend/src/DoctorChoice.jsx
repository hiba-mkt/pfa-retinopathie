import { useEffect, useState } from "react";
import { api } from "./shared.js";
import "./referral.css";

const LABEL = { pending: "En attente", accepted: "Acceptée", refused: "Refusée" };
const day = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "–");

// Choix du médecin référent ; l'envoi d'images (children) n'apparaît qu'après acceptation
export default function DoctorChoice({ children, onStatus, hideAccepted }) {
  const [data, setData] = useState(null);
  const [pick, setPick] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api("/portal/doctors").then((d) => { setData(d); onStatus?.(d.status === "accepted"); }).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);   // la réponse du médecin apparaît sans recharger
    return () => clearInterval(t);
  }, []);
  const send = async () => {
    setErr(null); setBusy(true);
    try {
      await api("/portal/referral", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doctor_id: pick }) });
      setPick(null); await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!data) return <p className={err ? "error" : "muted"}>{err || "Chargement des médecins…"}</p>;
  const { status, doctors } = data;
  const choosing = status === "none" || status === "refused";
  const list = doctors.filter((d) => status !== "refused" || d.id !== data.doctor_id);
  return (
    <>
      {status !== "none" && !(hideAccepted && status === "accepted") && (
        <div className="ref-state" role="status">
          <span><b>{data.doctor_name}</b><br /><small className="muted">{data.requested_at ? `Demande envoyée le ${day(data.requested_at)}` : "Médecin référent attribué"}</small></span>
          <span className={`ref-badge ${status}`}>{LABEL[status]}</span>
        </div>
      )}
      {status === "pending" && <p className="notice">Votre demande attend la réponse du médecin. Vous pourrez lui demander un avis après son acceptation.</p>}
      {status === "refused" && <p className="notice">Le médecin n'a pas accepté votre demande. Choisissez un autre médecin.</p>}
      {choosing && (
        <>
          <h4>{status === "refused" ? "Choisir un autre médecin" : "Choisissez votre médecin référent"}</h4>
          {list.length === 0 && <p className="notice">Aucun autre ophtalmologue vérifié n'est disponible pour le moment.</p>}
          <div className="ref-grid">
            {list.map((d) => (
              <button type="button" key={d.id} className={`ref-card ${pick === d.id ? "on" : ""}`} aria-pressed={pick === d.id} onClick={() => setPick(d.id)}>
                <b>{d.name}</b>{d.specialty}
                <small>N° professionnel : {d.pro_number || "non renseigné"}</small>
                <small>Compte vérifié le {day(d.verified_at)}</small>
              </button>
            ))}
          </div>
          <button type="button" className="primary auto" disabled={!pick || busy} onClick={send}>{busy ? "Envoi…" : "Envoyer la demande de rattachement"}</button>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {status === "accepted" && children}
    </>
  );
}
