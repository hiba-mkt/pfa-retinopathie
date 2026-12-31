import { useState } from "react";
import { api } from "./shared.js";

const FIELDS = [["first_name", "Prénom"], ["last_name", "Nom"], ["email", "Adresse e-mail", "email"],
  ["pro_number", "Numéro d'inscription à l'Ordre"], ["password", "Mot de passe (10 caractères minimum)", "password"],
  ["confirm", "Confirmer le mot de passe", "password"]];

export default function DoctorAuth({ admin = false, hasAdmin, onDone }) {
  const [signup, setSignup] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const complement = async (e) => {
    const form = e.target.form, data = new FormData(form);
    if (!data.get("proof")?.size) return setErr("Choisissez un document.");
    setBusy(true); setErr(null);
    try { await api("/auth/complement", { method: "POST", body: data }); form.reset(); setMsg("Document envoyé. Votre demande est de nouveau en attente."); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const submit = async (e) => {
    e.preventDefault(); setErr(null); setMsg(null);
    const form = e.currentTarget, data = new FormData(form);
    if (signup && data.get("password") !== data.get("confirm")) return setErr("Les deux mots de passe ne correspondent pas.");
    setBusy(true);
    try {
      if (signup) {
        data.delete("confirm");
        await api("/auth/register", { method: "POST", body: data });
        form.reset(); setSignup(false);
        setMsg("Demande envoyée. Vous pourrez vous connecter après sa validation par l'administrateur.");
      } else {
        const user = await api("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(data)) });
        if ((user.role === "admin") !== admin) {
          await api("/auth/logout", { method: "POST" });
          throw new Error(admin ? "Ce compte n'est pas administrateur." : "Compte administrateur : utilisez l'onglet Administration.");
        }
        onDone();
      }
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className={signup ? "auth signup" : "auth"} key={signup ? "up" : "in"} onSubmit={submit}>
      <h2>{signup ? "Demande de compte médecin" : admin ? "Administration" : "Espace médecin"}</h2>
      {!hasAdmin && <p className="error">Aucun administrateur. Sur le serveur, lancez : python -m api.create_admin</p>}
      {signup ? <>
        {FIELDS.map(([n, label, type = "text"]) => <label key={n}>{label}<input name={n} type={type} required minLength={type === "password" ? 10 : 2} /></label>)}
        <label>Spécialité<select name="specialty" required defaultValue=""><option value="" disabled>Choisir</option>{["Ophtalmologie", "Médecine générale", "Endocrinologie-diabétologie", "Médecine interne", "Autre"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="wide">Justificatif professionnel (PDF, PNG ou JPG, 5 Mo maximum)<input name="proof" type="file" accept=".pdf,.png,.jpg,.jpeg" required /></label>
      </> : <>
        <label>E-mail ou identifiant<input name="username" autoComplete="username" required /></label>
        <label>Mot de passe<input name="password" type="password" autoComplete="current-password" required /></label>
      </>}
      {err && <p className="error" role="alert">{err}</p>}
      {!admin && !signup && err?.startsWith("Complément demandé") && <>
        <label>Spécialité (si elle manque)<select name="specialty" defaultValue=""><option value="">Inchangée</option>{["Ophtalmologie", "Médecine générale", "Endocrinologie-diabétologie", "Médecine interne", "Autre"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Numéro d'inscription à l'Ordre (s'il manque ou est erroné)<input name="pro_number" maxLength="40" /></label>
        <label>Document complémentaire<input name="proof" type="file" accept=".pdf,.png,.jpg,.jpeg" /></label>
        <button type="button" className="secondary" disabled={busy} onClick={complement}>Envoyer le document</button>
      </>}
      {msg && <p role="status">{msg}</p>}
      <button className="primary" disabled={busy}>{signup ? "Envoyer la demande" : "Se connecter"}</button>
      {!admin && <button type="button" className="link" onClick={() => { setSignup(!signup); setErr(null); setMsg(null); }}>{signup ? "J'ai déjà un compte" : "Médecin ? Demander un compte"}</button>}
    </form>
  );
}
