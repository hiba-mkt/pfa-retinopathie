import { useEffect, useState } from "react";
import DoctorSpace from "./Doctor.jsx";
import AdminSpace from "./AdminSpace.jsx";
import PatientSpace from "./Patient.jsx";
import "./theme.css";
import "./stripe.css";
import "./auth/auth.css";
import Chatbot from "./Chatbot.jsx";
import RoleGuard from "./auth/RoleGuard";
import { useSession } from "./auth/useSession";
import { DEFAULT_SECTION, SECTIONS, canAccess, sectionFromHash } from "./auth/rbac";

const ignore = () => {};
const openProfile = (label) => [...document.querySelectorAll("button, a")].find((b) => b.textContent.includes(label) && !b.closest(".mainnav"))?.click();

export default function App() {
  const [hash, setHash] = useState(window.location.hash);
  const { session, error, refresh } = useSession();
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (error) return <p className="error doc-msg">L'API ne répond pas. <button className="link" onClick={refresh}>Réessayer</button></p>;
  if (!session) return <p className="muted doc-msg">Chargement…</p>;
  const { role, name } = session;
  const page = sectionFromHash(hash) ?? (role ? DEFAULT_SECTION[role] : "patient");
  const go = (s) => { window.location.hash = SECTIONS[s].hash; };
  const profile = role === "patient" ? "Mon dossier" : role === "doctor" ? "Mon profil" : null;
  return (
    <>
      <nav className="mainnav screen-only" aria-label="Navigation principale">
        <span className="logo"><i />Rétinopathie diabétique<small>Aide au dépistage par IA</small></span>
        {Object.keys(SECTIONS).filter((s) => canAccess(role, s)).map((s) =>
          <button key={s} className={page === s ? "active" : ""} onClick={() => go(s)}>{SECTIONS[s].label}</button>)}
        {profile && <button className="who-chip" onClick={() => { go(DEFAULT_SECTION[role]); setTimeout(() => openProfile(profile), 0); }}>{name} · {profile}</button>}
      </nav>
      <RoleGuard role={role} section={page} onBack={() => go(DEFAULT_SECTION[role])}>
        {page === "patient" && <div style={{ display: "block" }}><PatientSpace onContext={ignore} /></div>}
        {page === "doctor" && <div className="screen-only" style={{ display: "block" }}><DoctorSpace onContext={ignore} /></div>}
        {page === "admin" ? <div className="screen-only" style={{ display: "block" }}><AdminSpace /></div> : <Chatbot key={page} role={page} />}
      </RoleGuard>
    </>
  );
}


