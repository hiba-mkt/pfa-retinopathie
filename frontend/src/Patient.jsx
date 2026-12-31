import PatientNav from "./PatientNav.tsx";
import Profile from "./Profile.tsx";
import PatientRendezVous from "./PatientRendezVous.tsx";
import { useEffect, useState } from "react";
import { GRADES, api } from "./shared.js";
import { dFr } from "./Doctor.jsx";
import ReportPage from "./ReportPage.jsx";
import DoctorChoice from "./DoctorChoice.jsx";
import Quick from "./Quick.jsx";
import MedicalFile from "./MedicalFile.jsx";
import PatientEvolution, { AddImage, CSS } from "./PatientEvolution.jsx";

const post = (path, body) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

function Field({ label, ...props }) {
  return <label>{label}<input required {...props} /></label>;
}

function Login({ onDone }) {
  const [signup, setSignup] = useState(false);
  const [f, setF] = useState({ name: "", username: "", password: "", confirm: "" });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (signup) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.username.trim())) return setErr("Saisissez une adresse e-mail valide, par exemple nom@exemple.com.");
      if (f.name.trim().length < 2) return setErr("Indiquez votre nom.");
      if (f.password.length < 8) return setErr("Mot de passe : 8 caractères minimum.");
      if (f.password !== f.confirm) return setErr("Les deux mots de passe ne correspondent pas.");
    }
    setBusy(true);
    try {
      await post(signup ? "/portal/register" : "/portal/login", { name: f.name.trim(), username: f.username.trim(), password: f.password });
      onDone();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const switchMode = () => { setSignup(!signup); setErr(null); setF({ name: "", username: "", password: "", confirm: "" }); };
  return (
    <div className="p-login">
      <div className="p-intro">
        <h2>Analysez votre image de fond d'œil</h2>
        <p>Connectez-vous pour lancer une analyse et retrouver les résultats validés par votre médecin.</p>
        <ol className="p-steps">
          <li>Importez votre image de fond d'œil</li>
          <li>L'IA recherche des signes de rétinopathie</li>
          <li>Votre médecin valide le résultat</li>
        </ol>
      </div>
      <form onSubmit={submit}>
        <h3>{signup ? "Créer un compte" : "Connexion"}</h3>
        {signup && <Field label="Nom complet" value={f.name} onChange={set("name")} />}
        <Field label={signup ? "Adresse e-mail" : "E-mail ou identifiant"} type={signup ? "email" : "text"} value={f.username} onChange={set("username")} autoComplete="username" />
        <Field label="Mot de passe" type="password" value={f.password} onChange={set("password")} autoComplete={signup ? "new-password" : "current-password"} />
        {signup && <Field label="Confirmer le mot de passe" type="password" value={f.confirm} onChange={set("confirm")} autoComplete="new-password" />}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary" disabled={busy}>{signup ? "Créer mon compte" : "Se connecter"}</button>
        <button type="button" className="link" onClick={switchMode}>{signup ? "J'ai déjà un compte" : "Nouvel utilisateur ? Créer un compte"}</button>
      </form>
    </div>
  );
}

function NewPassword({ onDone, onLogout }) {
  const [f, setF] = useState({ current: "", new: "", confirm: "" });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (f.new.length < 8) return setErr("8 caractères minimum.");
    if (f.new !== f.confirm) return setErr("Les deux mots de passe ne correspondent pas.");
    try { await post("/portal/password", { current: f.current, new: f.new }); onDone(); } catch (x) { setErr(x.message); }
  };
  return (
    <form className="auth" onSubmit={submit}>
      <h2>Choisissez votre mot de passe</h2>
      <p className="muted">Première connexion : remplacez le mot de passe provisoire.</p>
      <Field label="Mot de passe provisoire" type="password" value={f.current} onChange={set("current")} />
      <Field label="Nouveau mot de passe" type="password" value={f.new} onChange={set("new")} autoComplete="new-password" />
      <Field label="Confirmer" type="password" value={f.confirm} onChange={set("confirm")} autoComplete="new-password" />
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary">Enregistrer</button>
      <button type="button" className="link" onClick={onLogout}>Se déconnecter</button>
    </form>
  );
}

// Demandes envoyées au médecin : envoi d'une image et état de chaque examen
function Requests({ onLogout, onSent }) {
  const [list, setList] = useState([]);
  const [err, setErr] = useState(null);
  const load = () => api("/portal/timeline").then((x) => { setList([...x].reverse()); setErr(null); }).catch((e) => (e.status === 401 ? onLogout() : setErr(e.message)));
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);   // la décision du médecin apparaît sans recharger la page
    return () => clearInterval(t);
  }, []);
  const state = { pending: "En attente du médecin", validated: "Validé", corrected: "Corrigé par le médecin" };
  return (
    <div className="card">
      <style>{CSS}</style>
      <h3>Demander l'avis du médecin</h3>
      <p className="muted small">1. Envoyez votre image. 2. Le médecin l'examine. 3. Son avis et le compte rendu apparaissent sur cette page.</p>
      <AddImage label="Envoyer au médecin" onAdded={() => { load(); onSent(); }} />
      {err && <p className="error" role="alert">{err}</p>}
      {list.length > 0 && <ul className="my-imgs">{list.map((e) => <li key={e.id}><span>{dFr(e.exam_date)}, {e.eye}</span><span className={`state ${e.status}`}>{state[e.status]}</span></li>)}</ul>}
      <p className="muted small">En cas de baisse soudaine de la vue ou de douleur, consultez sans attendre cette réponse.</p>
    </div>
  );
}

function Messages({ list }) {
  if (!list?.length) return null;
  return <div className="msg">{list.map((m, i) => <p key={i}><b>{m.doctor} :</b> {m.text}</p>)}</div>;
}

function Record({ onLogout }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const readId = () => Number(window.location.hash.match(/^#compte-rendu-(\d+)$/)?.[1]) || null;
  const [reportId, setReportId] = useState(readId);
  useEffect(() => {
    const sync = () => setReportId(readId());
    window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("popstate", sync); if (readId()) window.history.replaceState(null, "", window.location.pathname); };
  }, []);
  const openReport = (id) => { window.history.pushState(null, "", `#compte-rendu-${id}`); setReportId(id); };
  const closeReport = () => { window.history.replaceState(null, "", window.location.pathname); setReportId(null); };
  const fail = (e) => (e.status === 401 ? onLogout() : setErr(e.message));
  const load = () => api("/portal/record").then(setData).catch(fail);
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);
  if (err) return <p className="error doc-msg">{err}</p>;
  if (!data) return <p className="muted doc-msg">Chargement…</p>;
  const { patient: p, exams, waiting } = data;
  const last = exams[0];
  const verdict = (e) => (e.final_detected ? "Signes de rétinopathie" : "Pas de signe de rétinopathie");
  const selected = exams.find((e) => e.id === reportId);
  if (selected) return <ReportPage key={selected.id} exam={selected} patient={p} onBack={closeReport} />;
  return (
    <div className="portal">
      <DoctorChoice />
      <Requests onLogout={onLogout} onSent={load} />
      {waiting > 0 && <p className="notice">{waiting} examen(s) en attente de validation par votre médecin.</p>}
      {last ? (
        <div className="p-last" style={{ borderColor: last.final_grade != null ? GRADES[last.final_grade].color : "var(--accent)" }}>
          <p className="muted">Dernier résultat validé, examen du {dFr(last.exam_date)} ({last.eye})</p>
          <h3>{verdict(last)}{last.final_grade ? ` : forme ${GRADES[last.final_grade].name.toLowerCase()}` : ""}</h3>
          <p>{last.final_grade != null ? GRADES[last.final_grade].advice : last.final_detected ? "Un avis ophtalmologique est recommandé." : GRADES[0].advice}</p>
          <Messages list={last.messages} />
        </div>
      ) : <p className="empty-state">Aucun avis du médecin pour le moment.</p>}
      {exams.length > 0 && <h3 className="sec">Mes examens</h3>}
      <div className="p-cards">
        {exams.map((e) => (
          <article key={e.id}>
            <img src={`/api/portal/exams/${e.id}/image`} alt={`Fond d'œil du ${dFr(e.exam_date)}`} />
            <div>
              <b>{dFr(e.exam_date)}, {e.eye}</b>
              <p>{verdict(e)}{e.final_grade != null ? `, degré ${e.final_grade} / 4` : ""}</p>
              <p className="muted small">Vérifié par {e.reviewed_by}</p>
              <Messages list={e.messages} />
              <button className="secondary" onClick={() => openReport(e.id)}>Voir le compte rendu</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function PatientSpace({ onContext }) {
  const [status, setStatus] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState("analyse");
  const [saved, setSaved] = useState(null);
  // chaque image analysée rejoint automatiquement le suivi (date du jour)
  const keep = async (file, eye) => {
    const body = new FormData();
    body.append("file", file); body.append("eye", eye);
    body.append("exam_date", new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
    setSaved("Ajout à votre évolution…");
    try {
      const r = await api("/portal/timeline", { method: "POST", body });
      setSaved(r.duplicate ? "Cette image est déjà dans votre évolution." : "Image ajoutée à votre évolution et transmise au médecin.");
    } catch (e) { setSaved(`L'image n'a pas été ajoutée à votre évolution : ${e.message}`); }
  };
  const load = () => api("/portal/status").then(setStatus).catch(() => setErr("L'espace patient ne répond pas. Relancez l'API."));
  useEffect(() => { load(); }, []);
  const logout = async () => { await post("/portal/logout").catch(() => {}); setTab("analyse"); setSaved(null); onContext?.(null); load(); };
  if (err) return <p className="error doc-msg">{err}</p>;
  if (!status) return <p className="muted doc-msg">Chargement…</p>;
  if (!status.user) return <Login onDone={load} />;
  if (status.user.must_change) return <NewPassword onDone={load} onLogout={logout} />;
  return (
    <>
      <PatientNav tab={tab} onTab={setTab} username={status.user.username} onLogout={logout} />
      {/* l'analyse reste montée pour garder l'image et le résultat ; la déconnexion efface tout */}
      <div key={status.user.username} style={{ display: tab === "analyse" ? "block" : "none" }}>
        <DoctorChoice hideAccepted>
        <p className="p-warn screen-only">Le résultat de cette analyse n'est pas vérifié par un médecin : ce n'est pas un diagnostic.</p>
        {saved && <p className="p-saved screen-only" role="status">{saved}</p>}
        <Quick onContext={onContext} onAnalyzed={keep} />
        </DoctorChoice>
      </div>
      {tab === "evolution" && <div className="screen-only"><PatientEvolution onLogout={logout} /></div>}
      {tab === "file" && <div className="portal screen-only"><MedicalFile url="/portal/file" onUnauthorized={logout} /></div>}
      {tab === "profile" && <Profile role="patient" onLink={() => setTab("file")} onLogout={logout} />}
      {tab === "rdv" && <div className="screen-only"><PatientRendezVous onUnauthorized={logout} onGo={setTab} /></div>}
      {tab === "record" && <div className="screen-only"><Record onLogout={logout} /></div>}
    </>
  );
}
