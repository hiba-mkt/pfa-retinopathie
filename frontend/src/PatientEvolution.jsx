import { useEffect, useState } from "react";
import { api } from "./shared.js";
import { evolution, finalOf, dFr } from "./Doctor.jsx";

const AI_WARNING = "Estimation de l'IA non vérifiée par un médecin : consultez un ophtalmologue, même si le résultat semble rassurant.";
const EYES = ["Œil droit", "Œil gauche", "Non précisé"];
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const describe = (e) => {
  const f = finalOf(e);
  return `${f.detected ? "Signes de rétinopathie" : "Pas de signe détecté"}${f.grade != null ? `, degré ${f.grade} / 4` : ""}${f.reviewed ? " (validé)" : " (IA)"}`;
};

export const CSS = `.add-img{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px}
.add-img label{display:flex;flex-direction:column;gap:4px;font-size:.8rem;color:var(--muted)}
.add-img input,.add-img select{padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:#fff;color:var(--ink)}
.my-imgs{list-style:none;padding:0;margin:0;background:#fff;border:1px solid var(--line);border-radius:10px}
.my-imgs li{display:flex;justify-content:space-between;gap:12px;padding:9px 14px;border-bottom:1px solid var(--line);font-size:.88rem}`;

export function AddImage({ onAdded, label = "Ajouter à mon suivi" }) {
  const [file, setFile] = useState(null);
  const [eye, setEye] = useState(EYES[0]);
  const [date, setDate] = useState(localToday);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const submit = async (ev) => {
    ev.preventDefault();
    const form = ev.target, body = new FormData();
    body.append("file", file); body.append("eye", eye); body.append("exam_date", date);
    setBusy(true); setErr(null);
    try { await api("/portal/timeline", { method: "POST", body }); setFile(null); form.reset(); onAdded(eye); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="add-img" onSubmit={submit}>
      <label>Image de fond d'œil<input type="file" accept="image/png,image/jpeg" required onChange={(e) => setFile(e.target.files[0])} /></label>
      <label>Œil<select value={eye} onChange={(e) => setEye(e.target.value)}>{EYES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label>Date de la photo<input type="date" required max={localToday()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <button className="primary auto" disabled={!file || busy}>{busy ? "Analyse en cours…" : label}</button>
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

const MESSAGES = { worse: "Parlez-en rapidement à votre médecin.", better: "Poursuivez le suivi prévu avec votre médecin.",
  same: "Poursuivez le suivi prévu avec votre médecin.", unknown: "Demandez l'avis de votre médecin." };

function Compare({ exams }) {   // exams : du plus ancien au plus récent, même œil
  const [ia, setIa] = useState(exams[exams.length - 2].id);
  const [ib, setIb] = useState(exams[exams.length - 1].id);
  const pos = (id) => exams.findIndex((e) => e.id === id);
  const [old, recent] = [ia, ib].sort((x, y) => pos(x) - pos(y)).map((id) => exams[pos(id)]);
  const ev = evolution(old, recent);
  const picker = (label, value, set) => (
    <label>{label}<select value={value} onChange={(e) => set(Number(e.target.value))}>
      {exams.map((e) => <option key={e.id} value={e.id}>{dFr(e.exam_date)}</option>)}
    </select></label>
  );
  return (
    <div className="compare">
      <div className="cmp-pick">{picker("Premier examen", ia, setIa)}{picker("Second examen", ib, setIb)}</div>
      <p className={`evo-banner ${ia === ib ? "" : ev.tone}`}>{ia === ib ? "Choisissez deux examens différents." : `${ev.text}. ${finalOf(old).reviewed && finalOf(recent).reviewed ? MESSAGES[ev.tone] : AI_WARNING}`}</p>
      <div className="cmp-grid">
        {[old, recent].map((e, i) => (
          <figure key={i}>
            <img src={`/api/portal/timeline/${e.id}/image`} alt={`Examen du ${dFr(e.exam_date)}`} />
            <figcaption><b>{dFr(e.exam_date)}</b><br />{describe(e)}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

const EYE_COLOR = { "Œil droit": "#533afd", "Œil gauche": "#d9480f", "Non précisé": "#64748d" };

// Une colonne par image (ordre chronologique) ; une courbe par œil pour ne pas mélanger les yeux
function Timeline({ exams }) {
  const W = Math.max(640, 120 + exams.length * 90), H = 250;
  const x = (i) => (exams.length === 1 ? (W + 100) / 2 : 130 + (i * (W - 170)) / (exams.length - 1));
  const y = (g) => (g == null ? 200 : 170 - g * 36);
  const rows = [["4 · Proliférante", 4], ["3 · Sévère", 3], ["2 · Modérée", 2], ["1 · Légère", 1], ["0 · Aucune", 0], ["Indéterminé", null]];
  const eyes = [...new Set(exams.map((e) => e.eye))];
  return (
    <div className="evo" style={{ overflowX: "auto", padding: 12 }}>
      <svg width={W} height={H} style={{ width: W, height: H, maxWidth: "none", display: "block", margin: "0 auto" }} role="img" aria-label="Degré estimé pour chaque image">
        {rows.map(([label, g]) => (
          <g key={label}><text x="4" y={y(g) + 4} fontSize="11" fill="#64748d">{label}</text><line x1="100" x2={W - 10} y1={y(g)} y2={y(g)} stroke="#e3e8ee" strokeDasharray="4 4" /></g>
        ))}
        {eyes.map((eye) => (
          <polyline key={eye} fill="none" stroke={EYE_COLOR[eye] || "#64748d"} strokeWidth="2"
            points={exams.map((e, i) => (e.eye === eye && finalOf(e).grade != null ? `${x(i)},${y(finalOf(e).grade)}` : "")).filter(Boolean).join(" ")} />
        ))}
        {exams.map((e, i) => {
          const f = finalOf(e), color = EYE_COLOR[e.eye] || "#64748d";
          return (
            <g key={e.id}>
              <circle cx={x(i)} cy={y(f.grade)} r="6" fill={f.reviewed ? color : "#fff"} stroke={color} strokeWidth="2.5"><title>{`Image ${i + 1}, ${dFr(e.exam_date)}, ${e.eye} : ${describe(e)}`}</title></circle>
              <text x={x(i)} y="224" fontSize="11" textAnchor="middle" fill="#0d253d">Image {i + 1}</text>
              <text x={x(i)} y="240" fontSize="10" textAnchor="middle" fill="#64748d">{dFr(e.exam_date)}</text>
            </g>
          );
        })}
      </svg>
      <p className="muted small">{eyes.map((eye) => <span key={eye} style={{ color: EYE_COLOR[eye], marginRight: 14 }}>● {eye}</span>)}Point plein : validé par le médecin ; point creux : estimation de l'IA.</p>
    </div>
  );
}

export default function PatientEvolution({ onLogout }) {
  const [exams, setExams] = useState(null);
  const [eye, setEye] = useState(null);
  const [err, setErr] = useState(null);
  const fail = (e) => (e.status === 401 ? onLogout() : setErr(e.message));
  const load = () => api("/portal/timeline").then((x) => { setExams(x); setErr(null); }).catch(fail);
  useEffect(() => { load(); }, []);
  const remove = async (id) => {
    if (!window.confirm("Supprimer cette image de votre suivi ?")) return;
    try { await api(`/portal/timeline/${id}`, { method: "DELETE" }); load(); } catch (e) { fail(e); }
  };
  if (!exams) return <p className="muted doc-msg">{err || "Chargement…"}</p>;
  const eyes = [...new Set(exams.map((e) => e.eye))];
  const current = eyes.includes(eye) ? eye : exams[exams.length - 1]?.eye;
  const list = exams.filter((e) => e.eye === current);   // on ne compare jamais un œil avec l'autre
  return (
    <div className="portal">
      <style>{CSS}</style>
      <h2 className="sec">Suivi de l'évolution</h2>
      <p className="muted">Chaque image envoyée dans « Analyse » apparaît ici automatiquement.</p>
      {err && <p className="error" role="alert">{err}</p>}
      {!exams.length ? <p className="empty-state">Analysez une première image pour commencer votre suivi.</p> : (
        <>
          <Timeline exams={exams} />
          <h3 className="sec">Comparer deux dates</h3>
          {eyes.length > 1 && <div className="tabs-l">{eyes.map((x) => <button key={x} className={x === current ? "active" : ""} onClick={() => setEye(x)}>{x}</button>)}</div>}
          {list.length < 2 ? <p className="empty-state">Analysez une deuxième image du même œil pour comparer.</p> : <Compare key={`${current}-${list.length}`} exams={list} />}
          <h3 className="sec">Mes images</h3>
          <ul className="my-imgs">
            {exams.map((e, i) => <li key={e.id}><span>Image {i + 1}, {dFr(e.exam_date)}, {e.eye} : {describe(e)}</span>{e.mine && e.status === "pending" && <button className="link danger" onClick={() => remove(e.id)}>Supprimer</button>}</li>)}
          </ul>
          <p className="muted small">L'IA peut se tromper et les images peuvent différer par l'appareil ou l'éclairage. Ce suivi n'est pas un diagnostic.</p>
        </>
      )}
    </div>
  );
}
