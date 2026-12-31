import { useEffect, useState } from "react";
import { api } from "./shared.js";
import "./medical.css";

/** Types du dossier (schéma serveur : MedicalFile dans api/dossier.py)
 * @typedef {{birth_year:?number, sex:string, diabetes:string, diabetes_since:string, hba1c:string, blood_pressure:string,
 *  last_eye_exam:string, dr_history:string, eye_treatments:string, eye_history:string, history:string,
 *  treatments:string, allergies:string, no_allergy:boolean}} MedicalFileData */
const KEYS = ["birth_year", "sex", "diabetes", "diabetes_since", "hba1c", "blood_pressure", "last_eye_exam", "dr_history", "eye_treatments", "eye_history", "history", "treatments", "allergies", "no_allergy"];
const YEAR = new Date().getFullYear();
const TODAY = new Date().toLocaleDateString("sv-SE");
const items = (s) => (s || "").split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
const payload = (f) => Object.fromEntries(KEYS.map((k) => [k, k === "birth_year" ? (f[k] === "" || f[k] == null ? null : Number(f[k])) : k === "no_allergy" ? !!f[k] : f[k] ?? ""]));

/** Validation : errors bloque l'enregistrement, warnings informe seulement. */
function validate(f, bp) {
  const errors = {}, warnings = [];
  const birth = Number(f.birth_year), since = Number(f.diabetes_since), hba = Number(String(f.hba1c || "").replace(",", "."));
  if (f.birth_year && (birth < 1900 || birth > YEAR)) errors.birth_year = `Entre 1900 et ${YEAR}.`;
  if (f.diabetes_since && (!/^\d{4}$/.test(f.diabetes_since) || since > YEAR || (birth && since < birth))) errors.diabetes_since = "Année entre la naissance et aujourd'hui.";
  if (f.hba1c && !(hba >= 3 && hba <= 20)) errors.hba1c = "Entre 3 et 20 %.";
  if (bp && (bp[0] || bp[1])) {
    const [s, d] = bp.map(Number);
    if (!(s >= 60 && s <= 260 && d >= 30 && d <= 160 && s > d)) errors.bp = "Systolique 60 à 260, diastolique 30 à 160, et systolique supérieure.";
  }
  const cited = [...(f.history || "").matchAll(/diab[^.;\n]{0,50}?\b((?:19|20)\d\d)\b/gi)].map((m) => Number(m[1]));
  if (since && cited.some((y) => y !== since)) warnings.push(`Les antécédents citent ${cited.join(", ")} pour le diabète, mais le début indiqué est ${since}.`);
  if (f.diabetes === "Aucun" && f.diabetes_since) warnings.push("« Aucun » diabète, mais une année de début est renseignée.");
  return { errors, warnings, hba };
}

function Field({ label, error, hint, wide, children }) {
  return <label className={wide ? "wide" : ""}><span>{label}</span>{children}{error ? <em role="alert">{error}</em> : hint && <small>{hint}</small>}</label>;
}

function Chips({ label, value, onChange, quick, disabled }) {
  const [text, setText] = useState("");
  const list = items(value);
  const add = (v) => { const t = v.trim().replace(/;/g, ","); if (t && !list.includes(t)) onChange([...list, t].join("\n")); setText(""); };
  return (
    <fieldset className="chips wide" disabled={disabled}>
      <legend>{label}</legend>
      <div>{list.map((x) => <button type="button" className="chip" key={x} aria-label={`Retirer ${x}`} onClick={() => onChange(list.filter((y) => y !== x).join("\n"))}>{x} ×</button>)}
        {quick.filter((q) => !list.includes(q)).map((q) => <button type="button" className="ghost" key={q} onClick={() => add(q)}>+ {q}</button>)}</div>
      <div className="add"><input value={text} aria-label={`Ajouter : ${label}`} placeholder="Autre (nom, dose…)" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(text); } }} />
        <button type="button" className="ghost" onClick={() => add(text)}>Ajouter</button></div>
    </fieldset>
  );
}

export default function MedicalFile({ url, onUnauthorized }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState("");
  const [bp, setBp] = useState(null);       // null : ancienne saisie libre conservée telle quelle
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState(null);
  const fail = (e) => (e.status === 401 && onUnauthorized ? onUnauthorized() : setMsg({ bad: true, text: e.message }));
  const load = (d) => {
    const m = /^\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*$/.exec(d.blood_pressure || "");
    setForm(d); setSaved(JSON.stringify(payload(d))); setBp(m ? [m[1], m[2]] : d.blood_pressure ? null : ["", ""]);
  };
  useEffect(() => { setForm(null); setMsg(null); setLog(null); let live = true; api(url).then((d) => live && load(d)).catch(fail); return () => { live = false; }; }, [url]);
  if (!form) return <p className={msg ? "error" : "muted"}>{msg?.text || "Chargement du dossier…"}</p>;

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null); };
  const input = (k, props) => <input value={form[k] ?? ""} onChange={(e) => set(k, e.target.value)} {...props} />;
  const select = (k, options) => <select value={form[k] || ""} onChange={(e) => set(k, e.target.value)}>{[...new Set(["", ...options, form[k] || ""])].map((o) => <option key={o} value={o}>{o || "Non précisé"}</option>)}</select>;
  const pressure = (i, v) => { const next = [...(bp || ["", ""])]; next[i] = v; setBp(next); set("blood_pressure", next[0] || next[1] ? `${next[0]}/${next[1]}` : ""); };
  const { errors, warnings, hba } = validate(form, bp);
  const dirty = JSON.stringify(payload(form)) !== saved;
  const age = form.birth_year && !errors.birth_year ? `Environ ${YEAR - form.birth_year} ans` : "";
  const length = form.diabetes_since && !errors.diabetes_since ? `Ancienneté : ${YEAR - form.diabetes_since} an(s)` : "";
  const badges = [hba > 7 && !errors.hba1c && "HbA1c au-dessus de 7 %", bp && !errors.bp && (bp[0] >= 140 || bp[1] >= 90) && "Tension élevée"].filter(Boolean);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { load(await api(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload(form)) })); setLog(null); setMsg({ text: "Dossier enregistré." }); }
    catch (x) { fail(x); }
    setBusy(false);
  };

  return (
    <form className="mf" onSubmit={save} noValidate>
      <header><h3>Dossier médical</h3>{form.updated_at && <p>Dernière mise à jour par {form.updated_by}, {new Date(form.updated_at).toLocaleDateString("fr-FR")}</p>}</header>
      <section><h4>Identité et profil</h4><div className="grid">
        <Field label="Année de naissance" error={errors.birth_year} hint={age}>{input("birth_year", { type: "number", inputMode: "numeric" })}</Field>
        <Field label="Sexe">{select("sex", ["Femme", "Homme"])}</Field>
      </div></section>
      <section><h4>Diabète et métabolisme</h4><div className="grid">
        <Field label="Type de diabète">{select("diabetes", ["Type 1", "Type 2", "Gestationnel", "Autre", "Aucun"])}</Field>
        <Field label="Diabète depuis (année)" error={errors.diabetes_since} hint={length}>{input("diabetes_since", { inputMode: "numeric", maxLength: 4 })}</Field>
        <Field label="Dernière HbA1c (%)" error={errors.hba1c}>{input("hba1c", { inputMode: "decimal" })}</Field>
        <fieldset className="bp"><legend>Tension artérielle (mmHg)</legend>
          <div>{["Systolique", "Diastolique"].map((n, i) => <input key={n} type="number" aria-label={n} placeholder={n} value={bp?.[i] ?? ""} onChange={(e) => pressure(i, e.target.value)} />)}</div>
          {errors.bp ? <em role="alert">{errors.bp}</em> : !bp && <small>Ancienne saisie : « {form.blood_pressure} »</small>}</fieldset>
      </div>
        {badges.length > 0 && <p className="flags">{badges.map((b) => <span key={b}>{b}</span>)}<small>À titre indicatif, validation médicale requise.</small></p>}
      </section>
      <section><h4>Ophtalmologie</h4><div className="grid">
        <Field label="Dernier fond d'œil">{input("last_eye_exam", { type: "date", max: TODAY })}</Field>
        <Field label="Antécédent de rétinopathie">{select("dr_history", ["Jamais signalée", "Légère", "Modérée", "Sévère", "Proliférante", "Ne sait pas"])}</Field>
        <Chips label="Traitements oculaires" value={form.eye_treatments} onChange={(v) => set("eye_treatments", v)} quick={["Laser", "Injections intravitréennes", "Vitrectomie"]} />
        <Field wide label="Autres antécédents des yeux"><textarea rows="2" maxLength="800" value={form.eye_history || ""} onChange={(e) => set("eye_history", e.target.value)} /></Field>
      </div></section>
      <section><h4>Traitements et allergies</h4><div className="grid">
        <Chips label="Traitements en cours" value={form.treatments} onChange={(v) => set("treatments", v)} quick={["Metformine", "Insuline", "Antihypertenseur", "Statine"]} />
        <label className="check wide"><input type="checkbox" checked={!!form.no_allergy} disabled={items(form.allergies).length > 0} onChange={(e) => set("no_allergy", e.target.checked)} />Aucune allergie connue</label>
        <Chips label="Allergies" disabled={!!form.no_allergy} value={form.allergies} onChange={(v) => set("allergies", v)} quick={["Pénicilline", "Iode", "Fluorescéine", "Latex"]} />
        <Field wide label="Antécédents médicaux"><textarea rows="3" maxLength="800" value={form.history || ""} onChange={(e) => set("history", e.target.value)} /></Field>
      </div></section>
      {warnings.map((w) => <p className="notice" key={w}>{w}</p>)}
      <details onToggle={(e) => e.target.open && !log && api(`${url}/history`).then(setLog).catch(fail)}>
        <summary>Historique des modifications et confidentialité</summary>
        <p>Données de santé consultables par vous et les médecins autorisés sur votre dossier. Vous pouvez demander leur accès ou leur correction (au Maroc : loi 09-08).</p>
        {log && (log.length ? <ul>{log.map((l, i) => <li key={i}>{new Date(l.at).toLocaleString("fr-FR")}, {l.by} : {l.fields}</li>)}</ul> : <p>Aucune modification enregistrée depuis cette mise à jour de l'application.</p>)}
      </details>
      <footer>
        <p aria-live="polite" className={msg?.bad ? "bad" : ""}>{msg?.text || (Object.keys(errors).length ? "Corrigez les champs signalés." : dirty ? "Modifications non enregistrées." : "")}</p>
        <button className="save" disabled={!dirty || busy || Object.keys(errors).length > 0}>{busy ? "Enregistrement…" : "Enregistrer le dossier"}</button>
      </footer>
    </form>
  );
}
