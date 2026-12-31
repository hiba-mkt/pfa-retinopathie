import { useEffect, useState } from "react";
import { GRADES } from "./shared.js";
import { dFr } from "./Doctor.jsx";
import "./report-page.css";
import { buildPdf, loadImage } from "./reportPdf.js";

const EXPLAIN = [
  "Aucun signe de rétinopathie diabétique n'a été retenu sur cette image.",
  "Ce stade correspond généralement à de petites dilatations des vaisseaux de la rétine (micro-anévrismes).",
  "Ce stade correspond généralement à des lésions plus étendues : micro-anévrismes, petites hémorragies ou dépôts.",
  "Ce stade correspond généralement à de nombreuses hémorragies et à des anomalies des vaisseaux, qui exposent à un risque d'aggravation.",
  "Ce stade correspond généralement à l'apparition de nouveaux vaisseaux fragiles, qui peuvent saigner. Il demande une prise en charge spécialisée rapide.",
];
const dt = (s) => (s ? new Date(s).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "Non précisé");

const Card = ({ title, children, wide }) => <section className={wide ? "rp-card wide" : "rp-card"}><h2>{title}</h2>{children}</section>;
const Facts = ({ rows }) => <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export default function ReportPage({ exam: e, patient: p, onBack }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { window.scrollTo(0, 0); }, [e.id]);
  const g = e.final_grade;
  const conclusion = e.final_detected ? "Signes de rétinopathie diabétique" : "Pas de signe de rétinopathie diabétique";
  const advice = g === 0 || (g == null && !e.final_detected) ? "Poursuivez le dépistage régulier selon le calendrier fixé par votre médecin."
    : g != null ? GRADES[g].advice : "Un avis ophtalmologique est recommandé.";
  const explanation = g != null ? EXPLAIN[g] : e.final_detected ? "Des signes ont été retenus, sans degré précisé." : EXPLAIN[0];
  const caution = "Repères généraux liés au degré : suivez en priorité les consignes de votre médecin. En cas de baisse brutale de la vue, consultez en urgence.";
  // le même document A4 sert au téléchargement et à l'impression
  const pdf = async (print) => {
    const win = print ? window.open("", "_blank") : null;   // ouverte dès le clic, sinon le navigateur la bloque
    setBusy(true); setErr(null);
    try {
      const [{ jsPDF }, image] = await Promise.all([import("jspdf"), loadImage(`/api/portal/exams/${e.id}/image`)]);
      const out = buildPdf(jsPDF, {
        ref: `Réf. RD-${String(e.id).padStart(5, "0")}`, printed: new Date().toLocaleDateString("fr-FR"),
        doctor: e.reviewed_by || "Non précisé", validated: `${e.status === "validated" ? "Validé" : "Corrigé"} le ${dt(e.reviewed_at)}`,
        subtitle: `Examen n° ${e.id} du ${dFr(e.exam_date)} · ${e.eye}`,
        patient: [["Nom", p.name || "Non renseigné"], ["Identifiant", p.code], ["Naissance", p.birth_year || "Non renseignée"], ["Diabète", p.diabetes || "Non précisé"]],
        exam: [["Date", dFr(e.exam_date)], ["Œil", e.eye], [e.status === "validated" ? "Validé par" : "Corrigé par", e.reviewed_by || "Non précisé"], ["Le", dt(e.reviewed_at)]],
        conclusion, grade: g, color: g != null ? GRADES[g].color : null, gradeLabel: g == null ? "Degré non précisé" : `${g} / 4 : ${GRADES[g].name}`,
        explanation, advice, caution, notes: e.messages.map((m) => ({ text: m.text, by: `${m.doctor}, le ${dt(m.created_at)}` })),
      }, image);
      if (win) { out.autoPrint(); win.location.href = out.output("bloburl"); }
      else out.save(`compte-rendu_${e.exam_date}_${e.id}.pdf`);
    } catch { win?.close(); setErr("Le PDF n'a pas pu être créé. Réessayez."); }
    finally { setBusy(false); }
  };
  return (
    <div className="rp">
      <nav className="rp-bar" aria-label="Compte rendu">
        <button className="rp-back" onClick={onBack}>← Retour à mes analyses</button>
        <span>
          <button className="rp-main" disabled={busy} onClick={() => pdf(false)}>{busy ? "Préparation…" : "⤓ Télécharger en PDF"}</button>
          <button className="rp-alt" disabled={busy} onClick={() => pdf(true)}>⎙ Imprimer</button>
        </span>
      </nav>
      {err && <p className="error" role="alert">{err}</p>}
      <article className="rp-doc">
        <header>
          <p>Dépistage de la rétinopathie diabétique</p>
          <h1>Compte rendu d'examen du fond d'œil</h1>
          <p>Examen n° {e.id} du {dFr(e.exam_date)} · {e.eye}</p>
        </header>
        <div className="rp-grid">
          <Card title="Informations du patient"><Facts rows={[["Nom", p.name || "Non renseigné"], ["Identifiant", p.code], ["Année de naissance", p.birth_year || "Non renseignée"], ["Diabète", p.diabetes || "Non précisé"]]} /></Card>
          <Card title="Informations de l'examen"><Facts rows={[["Date", dFr(e.exam_date)], ["Œil", e.eye], [e.status === "validated" ? "Validé par" : "Corrigé par", e.reviewed_by || "Non précisé"], ["Le", dt(e.reviewed_at)]]} /></Card>
          <Card title="Image originale du fond d'œil" wide><img src={`/api/portal/exams/${e.id}/image`} alt={`Fond d'œil, examen du ${dFr(e.exam_date)}`} /></Card>
          <Card title="Conclusion de l'analyse"><p className="rp-verdict">{conclusion}</p><p className="rp-small">Conclusion vérifiée par le médecin.</p></Card>
          <Card title="Degré de sévérité (0 à 4)">
            <ol className="rp-scale">{GRADES.map((x, i) => <li key={i} className={i === g ? "on" : ""} style={i === g ? { background: x.color, borderColor: x.color } : null}>{i}</li>)}</ol>
            <p><b>{g == null ? "Degré non précisé" : `${g} / 4 : ${GRADES[g].name}`}</b></p>
          </Card>
          <Card title="Explication des résultats" wide><p>{explanation}</p></Card>
          <Card title="Observations et commentaires du médecin" wide>
            {e.messages.length ? e.messages.map((m, i) => <blockquote key={i}><p>{m.text}</p><footer>{m.doctor}, le {dt(m.created_at)}</footer></blockquote>) : <p className="rp-small">Aucun commentaire pour cet examen.</p>}
          </Card>
          <Card title="Recommandations et conduite à tenir" wide><p>{advice}</p><p className="rp-small">{caution}</p></Card>
        </div>
        <div className="rp-sign"><span>Médecin</span><b>{e.reviewed_by || "Non précisé"}</b><span>{e.status === "validated" ? "Validé" : "Corrigé"} le {dt(e.reviewed_at)}</span></div>
        <p className="rp-foot">Prototype académique d'aide au dépistage, non certifié.</p>
      </article>
    </div>
  );
}
