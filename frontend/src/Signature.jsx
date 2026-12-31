import { useEffect, useRef, useState } from "react";
import { api } from "./shared.js";
import "./signature.css";

const W = 900, H = 300;

export default function Signature({ onExpired }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState({ text: "" });
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [strokes, setStrokes] = useState([]);
  const [confirm, setConfirm] = useState(null);      // { title, text, label, action }
  const canvas = useRef(null), drawing = useRef(null), dialog = useRef(null);
  const fail = (e) => (e.status === 401 ? onExpired() : setMsg({ bad: true, text: e.message }));
  const load = () => api("/signature").then(setData).catch(fail);
  useEffect(() => { load(); }, []);
  useEffect(() => { if (confirm) dialog.current.showModal(); }, [confirm]);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const paint = (list) => {
    const g = canvas.current.getContext("2d");
    g.clearRect(0, 0, W, H);
    g.lineWidth = 4; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#10204a";
    list.forEach((s) => { g.beginPath(); g.moveTo(...s[0]); s.forEach((p) => g.lineTo(...p)); g.stroke(); });
  };
  useEffect(() => { if (canvas.current) paint(strokes); }, [strokes, data]);
  const point = (e) => { const r = canvas.current.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  const down = (e) => { if (e.button !== 0) return; canvas.current.setPointerCapture(e.pointerId); drawing.current = [point(e)]; setMsg({ text: "" }); };
  const move = (e) => { if (drawing.current) { drawing.current.push(point(e)); paint([...strokes, drawing.current]); } };
  const up = () => { const s = drawing.current; drawing.current = null; if (s && s.length > 1) setStrokes((l) => [...l, s]); };

  const choose = (f) => {
    if (!f) return;
    if (!["image/png", "image/jpeg"].includes(f.type) || f.size > 2_000_000) return setMsg({ bad: true, text: "Choisissez une image PNG ou JPG de 2 Mo au maximum." });
    setMsg({ text: "Aperçu prêt. Enregistrez pour remplacer votre signature." }); setFile(f);
  };
  const run = async (work, done) => {
    setBusy(true); setMsg({ text: "Traitement en cours…" });
    try { await work(); await load(); setMsg({ text: done }); } catch (e) { fail(e); }
    setBusy(false);
  };
  const upload = (blob, reset) => {
    const action = () => run(async () => {
      const body = new FormData();
      body.append("file", blob, blob.name || "signature.png");
      await api("/signature/signature", { method: "PUT", body });
      reset();
    }, "Signature enregistrée.");
    if (data.signature) setConfirm({ title: "Remplacer votre signature ?", text: "La nouvelle signature sera utilisée dès le prochain compte rendu généré.", label: "Remplacer", action });
    else action();
  };
  const remove = () => setConfirm({ title: "Supprimer votre signature ?", text: "Les prochains comptes rendus générés n'auront plus de signature.", label: "Supprimer",
    action: () => run(() => api("/signature/signature", { method: "DELETE" }), "Signature supprimée.") });

  if (!data) return <p className={msg.bad ? "error" : "muted"} aria-live="polite">{msg.text || "Chargement de la signature…"}</p>;
  return (
    <div className="sig">
      <p className="sig-info">La signature enregistrée apparaît sur les comptes rendus des examens que vous avez validés, y compris lorsqu'ils sont générés à nouveau. N'enregistrez que <b>votre propre signature</b> : elle engage votre responsabilité médicale. Cette image n'est pas une signature électronique certifiée.</p>
      <section>
        <header><h3>Ma signature</h3><span className={data.signature ? "sig-badge ok" : "sig-badge"}>{data.signature ? "Enregistrée" : "Non renseignée"}</span>
          {data.updated_at && <small>Mise à jour le {new Date(data.updated_at).toLocaleDateString("fr-FR")}</small>}</header>
        {data.signature && <figure><img src={data.signature} alt="Signature active" /><figcaption>Signature active</figcaption></figure>}
        {data.signature && <div className="sig-actions"><button className="danger" disabled={busy} onClick={remove}>Supprimer</button><small>Pour la remplacer, importez ou dessinez une nouvelle signature.</small></div>}
      </section>
      <section>
        <h4>Option 1 : importer une image</h4>
        <small>PNG (fond transparent conseillé) ou JPG, 2 Mo maximum.</small>
        <label className="file">Choisir une image<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={(e) => { choose(e.target.files[0]); e.target.value = ""; }} /></label>
        {preview && <><figure><img src={preview} alt="Aperçu de l'image choisie" /><figcaption>{file.name}</figcaption></figure>
          <div className="sig-actions"><button onClick={() => { setFile(null); setMsg({ text: "" }); }}>Retirer</button><button className="main" disabled={busy} onClick={() => upload(file, () => setFile(null))}>Enregistrer l'image</button></div></>}
      </section>
      <section>
        <h4>Option 2 : dessiner</h4>
        <canvas ref={canvas} width={W} height={H} aria-label="Zone de dessin de la signature (souris, stylet ou doigt)" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <div className="sig-actions">
          <button disabled={!strokes.length} onClick={() => setStrokes([])}>Effacer</button>
          <button disabled={!strokes.length} onClick={() => setStrokes(strokes.slice(0, -1))}>Annuler le dernier trait</button>
          <button className="main" disabled={!strokes.length || busy} onClick={() => canvas.current.toBlob((b) => upload(b, () => setStrokes([])))}>Enregistrer la signature</button>
        </div>
      </section>
      <p className={msg.bad ? "sig-status bad" : "sig-status"} aria-live="polite">{msg.text}</p>
      {confirm && (
        <dialog ref={dialog} onClose={() => setConfirm(null)} aria-labelledby="sig-confirm">
          <h3 id="sig-confirm">{confirm.title}</h3><p>{confirm.text}</p>
          <div className="sig-actions"><button autoFocus onClick={() => dialog.current.close()}>Conserver</button>
            <button className="main" onClick={() => { confirm.action(); dialog.current.close(); }}>{confirm.label}</button></div>
        </dialog>
      )}
    </div>
  );
}
