import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "./shared.js";
import "./tw.css";

export type Role = "patient" | "doctor" | "admin";
export type ProfileData = {
  role: Role; name: string; email: string; phone: string; birth_date: string; emergency_name: string; emergency_phone: string;
  workplace: string; notify_email: boolean; notify_appointments: boolean; updated_at: string | null;
  birth_year?: number | null; specialty?: string | null; pro_number?: string | null; status?: string;
};

const card = "rounded-2xl border border-solid border-slate-200 bg-white p-5 shadow-sm min-w-0";
const input = "box-border w-full rounded-xl border border-solid border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 read-only:bg-slate-100 focus:outline-2 focus:outline-indigo-300";
const primary = "cursor-pointer rounded-full border-0 bg-indigo-600 px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300";
const ghost = "cursor-pointer rounded-full border border-solid border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700";
const json = (method: string, body?: unknown) => ({ method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={card}><h3 className="m-0 mb-3 text-base font-semibold text-slate-900">{title}</h3><div className="grid gap-3">{children}</div></section>
);

export default function Profile({ role, onLink, onLogout }: { role: Role; onLink?: () => void; onLogout: () => void }) {
  const [saved, setSaved] = useState<ProfileData | null>(null);
  const [form, setForm] = useState<ProfileData | null>(null);
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ current: "", new: "", confirm: "" });
  const say = (text: string, bad = false) => setMsg({ text, bad });
  const load = () => api(`/profile/${role}`).then((d: ProfileData) => { setSaved(d); setForm(d); say(""); }).catch((e: Error) => say(e.message, true));
  useEffect(() => { load(); }, [role]);
  const dirty = !!form && JSON.stringify(form) !== JSON.stringify(saved);

  if (!form) return (
    <div className="p-6" aria-live="polite">
      <p className={msg.bad ? "text-red-700" : "text-slate-500"}>{msg.text || "Chargement du profil…"}</p>
      {msg.bad && <button type="button" className={ghost} onClick={load}>Réessayer</button>}
    </div>
  );

  const field = (key: keyof ProfileData, label: string, props: Record<string, unknown> = {}) => (
    <label className="grid gap-1 text-xs font-medium text-slate-500">{label}
      <input className={input} value={String(form[key] ?? "")} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); say(""); }} {...props} />
    </label>
  );
  const run = async (task: () => Promise<void>) => { setBusy(true); say(""); try { await task(); } catch (e) { say((e as Error).message, true); } finally { setBusy(false); } };
  const save = (e: FormEvent) => { e.preventDefault(); run(async () => { const d = await api(`/profile/${role}`, json("PUT", form)); setSaved(d); setForm(d); say("Profil enregistré."); }); };
  const password = (e: FormEvent) => {
    e.preventDefault();
    if (pw.new !== pw.confirm) return say("Les deux nouveaux mots de passe ne correspondent pas.", true);
    run(async () => { await api(`/profile/${role}/password`, json("POST", pw)); setPw({ current: "", new: "", confirm: "" }); say("Mot de passe modifié. Les autres sessions sont fermées."); });
  };
  const initials = (form.name || form.email).split(/[\s.@]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

  return (
    <div className="mx-auto box-border grid w-full max-w-4xl min-w-0 gap-4 px-3 pt-4 pb-28">
      <header className={`${card} flex flex-wrap items-center gap-4`}>
        <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700">{initials}</span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-xl font-semibold text-slate-900">Mon profil</h2>
          <p className="m-0 text-sm break-all text-slate-500">{form.email}</p>
          <p className="m-0 text-xs text-slate-400">{saved?.updated_at ? `Modifié le ${new Date(saved.updated_at).toLocaleString("fr-FR")}` : "Jamais modifié"}</p>
        </div>
        <button type="button" className={ghost} onClick={onLogout}>Se déconnecter</button>
      </header>
      <p aria-live="polite" className={`m-0 text-sm ${msg.bad ? "text-red-700" : "text-emerald-700"}`}>{msg.text}</p>

      <form onSubmit={save} className="grid gap-4">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(18rem,100%),1fr))] gap-4">
          <Card title="Coordonnées">
            {field("name", "Nom complet", { required: true, minLength: 2, maxLength: 80, readOnly: role === "doctor" })}
            {field("email", "E-mail (identifiant de connexion)", { readOnly: true })}
            {field("phone", "Téléphone", { type: "tel", pattern: "\\+?[0-9 .\\-]{8,20}", title: "8 à 20 chiffres" })}
          </Card>
          {role === "patient" && <Card title="Informations personnelles">
            {field("birth_date", `Date de naissance${!form.birth_date && form.birth_year ? ` (année connue : ${form.birth_year})` : ""}`, { type: "date", min: "1900-01-01", max: new Date().toISOString().slice(0, 10) })}
            {field("emergency_name", "Contact d'urgence", { maxLength: 80 })}
            {field("emergency_phone", "Téléphone du contact", { type: "tel" })}
            <button type="button" className={ghost} onClick={onLink}>Ouvrir Mon dossier</button>
          </Card>}
          {role === "doctor" && <Card title="Exercice professionnel">
            {field("specialty", "Spécialité vérifiée", { readOnly: true })}
            {field("pro_number", "Numéro d'inscription à l'Ordre", { readOnly: true })}
            {field("workplace", "Cabinet ou établissement", { maxLength: 120 })}
            <p className="m-0 text-xs text-slate-500">Les données vérifiées ne se modifient que par l'administrateur.</p>
            {onLink && <button type="button" className={ghost} onClick={onLink}>Ma signature</button>}
          </Card>}
          {role === "admin" && <Card title="Rôle et accès">
            <p className="m-0 text-sm text-slate-700">Périmètre : comptes des médecins, attribution des médecins référents et supervision.</p>
            <p className="m-0 text-sm text-slate-700">Statut du compte : <b>{form.status === "approved" ? "Actif" : form.status}</b></p>
          </Card>}
          <Card title="Notifications">
            {([["notify_email", "Messages par e-mail"], ["notify_appointments", "Rappels de rendez-vous"]] as const).map(([k, t]) => (
              <label key={k} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />{t}</label>
            ))}
            <p className="m-0 text-xs text-slate-500">Préférences enregistrées. L'envoi automatique n'est pas encore activé.</p>
          </Card>
        </div>
        <div className="flex justify-end gap-2">
          {dirty && <button type="button" className={ghost} onClick={() => setForm(saved)}>Annuler</button>}
          <button className={primary} disabled={!dirty || busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>

      <Card title="Sécurité">
        <form onSubmit={password} className="grid gap-3">
          {([["current", "Mot de passe actuel"], ["new", "Nouveau (10 caractères minimum)"], ["confirm", "Confirmer le nouveau"]] as const).map(([k, t]) => (
            <label key={k} className="grid gap-1 text-xs font-medium text-slate-500">{t}
              <input className={input} type="password" required minLength={k === "current" ? 1 : 10} autoComplete={k === "current" ? "current-password" : "new-password"} value={pw[k]} onChange={(e) => setPw({ ...pw, [k]: e.target.value })} />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={busy}>Changer le mot de passe</button>
            <button type="button" className={ghost} disabled={busy} onClick={() => run(async () => { const r = await api(`/profile/${role}/sessions/revoke`, json("POST")); say(`${r.closed} autre(s) session(s) fermée(s).`); })}>Déconnecter les autres sessions</button>
          </div>
        </form>
      </Card>
    </div>
  );
}
