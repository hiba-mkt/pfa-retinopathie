import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";

const IDEAS = {
  patient: ["Résume mon dossier", "Comment a évolué ma rétine ?", "Que veut dire mon dernier résultat ?", "Quelles questions poser à mon médecin ?"],
  doctor: ["Quels examens sont à valider en priorité ?", "Résume l'activité", "Quels patients ont un degré sévère ?", "Explique les critères du stade sévère"],
};
// Suggestions choisies selon le sujet de la dernière réponse (sans appel au modèle : instantané et sans invention)
const FOLLOW = {
  patient: [
    [/évolu|compar|chronolog|analyse/i, ["Y a-t-il de nouvelles lésions depuis mon dernier examen ?", "Quels sont les différents types de lésions ?", "Quelles questions poser à mon médecin ?"]],
    [/lésion|hémorrag|exsudat|anévrism/i, ["Comment a évolué ma rétine ?", "Que veulent dire les couleurs des cadres ?", "Faut-il consulter rapidement ?"]],
    [/degré|stade|sévère|modéré|légère|résultat/i, ["Que signifie ce degré ?", "Quel suivi est généralement conseillé ?", "Comment a évolué ma rétine ?"]],
    [/document|bilan|hba1c|tension|glyc/i, ["Résume les points importants du document", "Explique les termes médicaux utilisés", "Quelles questions poser à mon médecin ?"]],
    [/.*/, ["Résume mon dossier", "Comment a évolué ma rétine ?", "Comment prévenir les complications ?", "Quels symptômes doivent m'alerter ?"]],
  ],
  doctor: [
    [/.*/, ["Quels examens sont à valider en priorité ?", "Quels patients ont un degré sévère ?", "Résume l'activité", "Explique les critères du stade sévère", "Quels patients ont un stade modéré ?", "Quels sont les stades de la rétinopathie diabétique ?", "Quel suivi est conseillé selon le degré ?"]],
  ],
};
function suggestions(role, msgs) {
  const answer = msgs[msgs.length - 1];
  if (answer?.role !== "assistant" || !answer.content) return [];
  const question = msgs[msgs.length - 2]?.content || "";
  const asked = new Set(msgs.filter((m) => m.role === "user").map((m) => m.content));
  const rules = FOLLOW[role] || FOLLOW.patient;
  // la question passe avant la réponse pour reconnaître le sujet
  const match = rules.find(([re]) => re.test(question)) || rules[0];
  const topic = match === rules[rules.length - 1] ? rules.find(([re]) => re.test(answer.content)) : match;
  const all = [...new Set([...topic[1], ...rules[rules.length - 1][1]])];
  const fresh = all.filter((q) => !asked.has(q));
  // tout a été posé : on repropose, sauf la dernière question
  return [...fresh, ...all.filter((q) => asked.has(q) && q !== question)].slice(0, 3);
}
const rich = (t) => t.split(/(\*\*[^*]+\*\*)/).map((x, i) => (x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <b key={i}>{x.slice(2, -2)}</b> : x));

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = window.speechSynthesis;
function speak(text) {
  synth?.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*#⚠️]/g, ""));
  u.lang = "fr-FR";
  const voice = synth?.getVoices().find((v) => v.lang.startsWith("fr") && v.localService);
  if (voice) u.voice = voice;
  synth?.speak(u);
}

export default function Chatbot({ role = "patient" }) {
  const [open, setOpen] = useState(false);
  const [big, setBig] = useState(false);
  const [history, setHistory] = useState(false);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const abort = useRef(null);
  const [listening, setListening] = useState(false);
  const [aloud, setAloud] = useState(false);       // lecture automatique des réponses
  const rec = useRef(null);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [image, setImage] = useState(null);        // image en attente du choix de l'œil
  const picker = useRef(null);
  const aloudRef = useRef(false);
  aloudRef.current = aloud;
  const hush = () => { rec.current?.abort(); synth?.cancel(); };
  const dictate = () => {
    if (listening) return rec.current?.stop();
    synth?.cancel(); setErr(null);
    const r = (rec.current = new Recognition());
    r.lang = "fr-FR"; r.interimResults = true;
    r.onresult = (e) => setText(Array.from(e.results).map((x) => x[0].transcript).join(""));
    r.onerror = (e) => e.error !== "aborted" && setErr(e.error === "not-allowed" ? "Autorisez le micro dans le navigateur." : "La dictée vocale n'a pas fonctionné.");
    r.onend = () => setListening(false);
    r.start(); setListening(true);
  };
  const end = useRef(null);
  const base = `/api/assistant/${role}`;

  const reset = () => { setImage(null); hush(); abort.current?.abort(); setChatId(null); setMsgs([]); setErr(null); setHistory(false); };
  const list = () => api(`/assistant/${role}/chats`).then(setChats).catch(() => setChats([]));
  useEffect(() => { setName(""); if (open) api(`/assistant/${role}/me`).then((d) => setName(d.name)).catch(() => { if (role === "patient") api("/portal/status").then((d) => setName(d.user?.username.split("@")[0] || "")).catch(() => {}); }); }, [role, open]);
  // changement d'espace ou de session : rien de l'utilisateur précédent ne reste affiché
  useEffect(() => { reset(); setChats([]); if (open) list(); }, [role, open]);
  useEffect(() => {
    const clear = () => { reset(); setChats([]); setText(""); setName(""); setImage(null); setOpen(false); };
    window.addEventListener("pfa-session", clear);
    return () => window.removeEventListener("pfa-session", clear);
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);

  const load = async (id) => {
    reset();
    try { setMsgs(await api(`/assistant/${role}/chats/${id}`)); setChatId(id); } catch (e) { setErr(e.message); }
  };
  const remove = async (id) => {
    if (!window.confirm("Supprimer cette conversation ?")) return;
    try { await api(`/assistant/${role}/chats/${id}`, { method: "DELETE" }); if (id === chatId) reset(); list(); } catch (e) { setErr(e.message); }
  };
  const ask = async (question) => {
    const q = question.trim();
    if (!q || busy) return;
    hush();
    setText(""); setErr(null); setBusy(true);
    setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);
    const ctl = (abort.current = new AbortController());
    try {
      const r = await fetch(`${base}/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q, chat_id: chatId }), signal: ctl.signal });
      if (!r.ok) throw new Error(r.status === 401 ? "Connectez-vous pour utiliser l'assistant." : (await r.json().catch(() => ({}))).detail || "L'assistant ne répond pas.");
      setChatId(Number(r.headers.get("X-Chat-Id")));
      const reader = r.body.getReader(), dec = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const part = dec.decode(value, { stream: true });
        full += part;
        setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: (m[m.length - 1]?.content || "") + part }]);
      }
      if (aloudRef.current) speak(full);
      list();
    } catch (e) {
      if (e.name !== "AbortError") { setErr(e.message); setMsgs((m) => m.slice(0, -2)); setText(q); }
    } finally { setBusy(false); }
  };
  const send = async (file, eye) => {
    const body = new FormData();
    body.append("file", file);
    if (chatId) body.append("chat_id", chatId);
    if (eye) body.append("eye", eye);
    setImage(null); setErr(null); setBusy(true);
    try {
      const r = await api(`/assistant/${role}/file`, { method: "POST", body });
      setChatId(r.chat_id);
      setMsgs((m) => [...m, { role: "file", content: r.name }, { role: "assistant", content: r.reply }]);
      list();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (role === "patient" && /\.(png|jpe?g)$/i.test(file.name)) setImage(file); else send(file);
  };
  const next = busy ? [] : suggestions(role, msgs);
  const lastQuestion = [...msgs].reverse().find((m) => m.role === "user")?.content;

  const found = chats.filter((c) => c.title.toLowerCase().includes(search.toLowerCase()));
  const side = (
    <aside className="ai-side">
      <button className="ai-nav" onClick={reset}><span>✎</span>Nouvelle conversation</button>
      <input className="ai-search" placeholder="Rechercher" aria-label="Rechercher une conversation" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="ai-label">Récents</p>
      <ul>
        {found.length === 0 && <li className="ai-none">Aucune conversation</li>}
        {found.map((c) => <li key={c.id} className={c.id === chatId ? "on" : ""}><button onClick={() => load(c.id)}>{c.title}</button><button onClick={() => remove(c.id)} aria-label={`Supprimer ${c.title}`}>×</button></li>)}
      </ul>
      <p className="ai-user"><span className="ai-avatar">{(name || (role === "doctor" ? "M" : "P"))[0].toUpperCase()}</span><span>{name || "Mon compte"}<small>{role === "doctor" ? "Médecin" : "Patient"}</small></span></p>
    </aside>
  );

  return (
    <div className="chat screen-only">
      {open && (
        <div className={`chat-panel ai ${big ? "big" : ""}`} role="dialog" aria-label="Assistant IA">
          {(big || history) && side}
          <div className="ai-main">
            <div className="ai-top">
              {!big && <button className="ai-ico" onClick={() => setHistory(!history)} aria-label="Historique" title="Historique">☰</button>}
              <b>Assistant IA</b>
              <button className="ai-ico" onClick={() => { if (aloud) synth?.cancel(); setAloud(!aloud); }} aria-pressed={aloud} title={aloud ? "Lecture vocale activée" : "Lecture vocale désactivée"} aria-label="Lecture vocale des réponses">{aloud ? "🔊" : "🔇"}</button>
              <button className="ai-ico" onClick={() => { setBig(!big); setHistory(false); }} title={big ? "Réduire" : "Agrandir"} aria-label={big ? "Réduire" : "Agrandir"}>{big ? "⤡" : "⤢"}</button>
              <button className="ai-ico" onClick={() => { hush(); setOpen(false); }} aria-label="Fermer">×</button>
            </div>
            <div className="chat-log" aria-live="polite">
              {msgs.length === 0 && (
                <div className="ai-welcome"><h4>Comment puis-je vous aider ?</h4>{IDEAS[role].map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`ai-msg ${m.role}`}>
                  {m.role === "file" ? `📎 ${m.content}` : m.content ? rich(m.content) : <i>Réflexion…</i>}
                  {m.role === "assistant" && m.content && !(busy && i === msgs.length - 1) && (
                    <div className="ai-tools">
                      <button onClick={() => navigator.clipboard?.writeText(m.content)}>Copier</button>
                      <button onClick={() => speak(m.content)}>Écouter</button>
                      {i === msgs.length - 1 && <button onClick={() => ask(lastQuestion)}>Réessayer</button>}
                    </div>
                  )}
                </div>
              ))}
              {next.length > 0 && <div className="ai-next">{next.map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
              <div ref={end} />
            </div>
            {image && (
              <div className="ai-eye">📎 {image.name} : de quel œil ?
                {["Œil droit", "Œil gauche"].map((x) => <button key={x} onClick={() => send(image, x)}>{x}</button>)}
                <button onClick={() => setImage(null)}>Annuler</button>
              </div>
            )}
            {err && <p className="error ai-err" role="alert">{err}</p>}
            <form className="ai-composer" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
              <button type="button" className="ai-plus" disabled={busy} onClick={() => picker.current.click()} aria-label="Ajouter un fichier" title="Ajouter un fichier">+</button>
              <input ref={picker} type="file" hidden accept={role === "patient" ? ".pdf,.txt,.png,.jpg,.jpeg" : ".pdf,.txt"} onChange={pick} />
              <textarea rows="1" value={text} maxLength={2000} placeholder={listening ? "Je vous écoute…" : "Demander à l'assistant"} aria-label="Votre question" onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }} />
              {Recognition && <button type="button" className={`ai-mic ${listening ? "on" : ""}`} onClick={dictate} aria-pressed={listening} aria-label={listening ? "Arrêter la dictée" : "Dicter la question"}>{listening ? "■" : "🎤"}</button>}
              {busy ? <button type="button" className="ai-send" onClick={() => abort.current?.abort()} aria-label="Arrêter">■</button>
                : <button type="submit" className="ai-send" disabled={!text.trim()} aria-label="Envoyer">↑</button>}
            </form>
            <p className="ai-note">L'IA peut se tromper et ne remplace pas un avis médical.</p>
          </div>
        </div>
      )}
      <button className="chat-fab" onClick={() => { hush(); setOpen(!open); }} aria-expanded={open}>{open ? "Fermer" : "Assistant"}</button>
    </div>
  );
}
