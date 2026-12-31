// Compte rendu d'un examen : une page HTML autonome (images incluses), utilisée pour l'aperçu, le téléchargement et l'impression
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { GRADES, pct } from "./shared.js";
import { dFr, dtFr } from "./Doctor.jsx";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function dataUrl(path) {
  try {
    const r = await fetch(path);
    if (!r.ok) return null;
    const blob = await r.blob();
    return await new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = ko; f.readAsDataURL(blob); });
  } catch { return null; }
}

// Conduite à tenir indicative, formulée à partir de la conclusion du médecin (et non du score de l'IA)
function recommendation(detected, g) {
  if (!detected) return "Poursuivre le dépistage régulier selon les recommandations médicales.";
  if (g === 1) return "Un avis ophtalmologique et un suivi rapproché sont à envisager.";
  if (g === 3) return "Une consultation spécialisée rapide est recommandée.";
  if (g === 4) return "Une consultation spécialisée urgente est recommandée.";
  return "Une consultation ophtalmologique est recommandée.";
}

const CSS = `
*{box-sizing:border-box}
body{font:13px/1.55 "Segoe UI",system-ui,Arial,sans-serif;color:#1c2733;background:#fff;max-width:794px;margin:0 auto;padding:28px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:3px solid #14466b;padding-bottom:12px}
h1{font-size:21px;line-height:1.25;margin:0;color:#14466b}header p{margin:4px 0 0;color:#5b6b7a}
.ref{text-align:right;font-size:12px;color:#5b6b7a;white-space:nowrap}.ref b{color:#1c2733}
h2{font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;color:#14466b;border-bottom:1px solid #cfd8e1;padding-bottom:4px;margin:20px 0 9px;break-after:avoid}
dl{display:grid;grid-template-columns:repeat(3,1fr);gap:9px 18px;margin:0}dt{font-size:11px;color:#5b6b7a}dd{margin:0;font-weight:600}
.conclusion{border:1px solid #cfd8e1;border-left:6px solid var(--c);border-radius:4px;background:#f6f8fa;padding:12px 16px;break-inside:avoid}
.verdict{font-size:18px;font-weight:700;margin:0}.conclusion p+p{margin:4px 0 0}
table{width:100%;border-collapse:collapse;break-inside:avoid}th,td{border-bottom:1px solid #dde4ea;padding:6px 8px;text-align:left;vertical-align:top}th{width:32%;color:#5b6b7a;font-weight:500}
.imgs{display:flex;gap:14px;justify-content:center;break-inside:avoid}figure{margin:0;flex:1;max-width:350px;text-align:center}img{width:100%;border:1px solid #cfd8e1;border-radius:4px}figcaption{font-size:11.5px;color:#5b6b7a;margin-top:4px}
.note{margin:0 0 9px;break-inside:avoid}.note span{display:block;font-size:11px;color:#5b6b7a}.note p{margin:0;white-space:pre-line}
.sign{display:flex;justify-content:space-between;gap:24px;margin-top:26px;break-inside:avoid}.sign p{margin:0}
.box{width:240px;height:84px;border:1px dashed #9aa9b8;border-radius:4px;padding:6px 10px;font-size:11px;color:#5b6b7a}
footer{margin-top:22px;border-top:1px solid #cfd8e1;padding-top:8px;font-size:11px;color:#5b6b7a;break-inside:avoid}
.valid{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:16px;padding-top:10px;border-top:1px solid #cfd8e1;break-inside:avoid}.valid small,.valid span{display:block;color:#5b6b7a}.valid b{font-size:1.1em;color:#14466b}.valid .marks{display:flex;gap:18px;align-items:flex-end}.valid figure{flex:none;margin:0;text-align:center}.valid img{display:block;width:auto;height:auto;margin:0 auto;border:0;border-radius:0}.valid .sg img{max-width:190px;max-height:70px}.valid .st img{max-width:120px;max-height:90px}
@page{size:A4;margin:14mm}.pdf{width:794px;font-size:12px;line-height:1.4}.pdf h1{font-size:19px}.pdf h2{margin:12px 0 6px}.pdf table{font-size:12px}.pdf dl{gap:5px 18px}.pdf .verdict{font-size:16px}.pdf .conclusion{padding:8px 14px}.pdf th,.pdf td{padding:3px 8px}.pdf figure{max-width:230px}.pdf .sign{margin-top:12px}.pdf .box{height:64px}.pdf footer{margin-top:10px}
@media print{body{padding:0;max-width:none;font-size:11.5px;line-height:1.4}h1{font-size:18px}h2{margin:11px 0 6px}dl{gap:5px 18px}.verdict{font-size:15px}.conclusion{padding:8px 14px}th,td{padding:3px 8px}figure{max-width:210px}.sign{margin-top:12px}.box{height:64px}footer{margin-top:10px}}`;

// Explications générales par degré : elles décrivent la maladie, pas les lésions observées chez ce patient
const EXPLAIN = [
  "Aucun signe de rétinopathie diabétique n'a été retenu sur cette image. La rétine est la partie du fond de l'œil qui permet de voir : le diabète peut abîmer ses petits vaisseaux, parfois sans aucun symptôme. Un résultat normal aujourd'hui n'écarte pas ce risque à l'avenir.",
  "Forme débutante. Elle correspond généralement à de très petites dilatations des vaisseaux de la rétine (microanévrismes). La vue est le plus souvent normale à ce stade.",
  "Forme intermédiaire. Les petits vaisseaux de la rétine sont plus atteints : on peut observer de petits saignements ou des dépôts liés à des fuites. La maladie peut progresser même sans gêne visuelle.",
  "Forme avancée. De nombreux vaisseaux sont abîmés et certaines zones de la rétine sont mal irriguées. Le risque d'évolution vers la forme proliférante est élevé.",
  "Forme la plus avancée. De nouveaux vaisseaux fragiles se développent et peuvent saigner ou abîmer la rétine, avec un risque pour la vue. Une prise en charge spécialisée est nécessaire sans tarder.",
];
function explanation(detected, g) {
  if (!detected) return EXPLAIN[0];
  return EXPLAIN[g] || "Des signes de rétinopathie diabétique ont été retenus, sans précision du degré. Il s'agit d'une atteinte des petits vaisseaux de la rétine due au diabète.";
}

// Signature : affichés seulement s'ils ont été enregistrés par le médecin validateur
function validationBlock(v, e, status) {
  const mark = (src, label, cls) => (src ? `<figure class="${cls}"><img src="${src}" alt="${label}"><figcaption>${label}</figcaption></figure>` : "");
  const marks = mark(v.signature, "Signature", "sg");
  return `<div class="valid"><div><small>Médecin validateur</small><b>${esc(v.name || e.reviewed_by || "–")}</b>${v.specialty ? `<span>${esc(v.specialty)}</span>` : ""}<span>Examen ${status.toLowerCase()} le ${esc(dtFr(e.reviewed_at))}</span></div>${marks ? `<div class="marks">${marks}</div>` : ""}</div>`;
}

export async function buildReport(e, forPatient = false) {
  const [orig, cam] = forPatient ? [await dataUrl(`/api/portal/exams/${e.id}/image`), null]
    : await Promise.all(["original", "gradcam"].map((k) => dataUrl(`/api/exams/${e.id}/image/${k}`)));
  const p = e.patient;
  const grade = (g) => (g == null ? "Non précisé" : `${g} / 4 · ${GRADES[g].name}`);
  const item = (k, v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
  const row = (k, v) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`;
  const fig = (src, label) => (src ? `<figure><img src="${src}" alt="${label}"><figcaption>${label}</figcaption></figure>` : "");
  const notes = [...e.reviews.filter((r) => r.comment).map((r) => ({ d: r.doctor, t: r.created_at, x: r.comment })),
    ...e.comments.map((c) => ({ d: c.doctor, t: c.created_at, x: c.text }))].sort((a, b) => a.t.localeCompare(b.t));
  const ref = `CR-${String(e.exam_date).replace(/-/g, "")}-${String(e.id).padStart(4, "0")}`;
  const status = e.status === "validated" ? "Validé" : "Corrigé";
  const color = !e.final_detected ? GRADES[0].color : e.final_grade == null ? GRADES[2].color : GRADES[e.final_grade].color;
  let n = 0;
  const h2 = (t) => `<h2>${++n}. ${t}</h2>`;

  const validator = await fetch(`/api${forPatient ? "/portal" : ""}/exams/${e.id}/validator`)
    .then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Compte rendu ${esc(p.code)} ${esc(e.exam_date)}</title><style>${CSS}</style></head><body>
<header>
<div><h1>Compte rendu de dépistage<br>de la rétinopathie diabétique</h1><p>Analyse d'une image du fond d'œil</p></div>
<div class="ref">Réf. <b>${esc(ref)}</b><br>Édité le ${esc(new Date().toLocaleDateString("fr-FR"))}<br>Statut : <b>${status}</b></div>
</header>
${h2("Identification")}<dl>
${item("Nom du patient", p.name || "Non renseigné")}${item("Identifiant", p.code)}${item("Année de naissance", p.birth_year || "Non renseignée")}
${item("Diabète", p.diabetes || "Non précisé")}${item("Date de l'examen", dFr(e.exam_date))}${item("Œil examiné", e.eye)}
</dl>
${h2("Conclusion médicale")}<div class="conclusion" style="--c:${color}">
<p class="verdict">${e.final_detected ? "Rétinopathie diabétique présente" : "Pas de signe de rétinopathie diabétique"}</p>
<p>Degré de sévérité : <b>${esc(grade(e.final_grade))}</b></p>
</div>
${h2("Explication du résultat")}<p>${explanation(e.final_detected, e.final_grade)}</p><p>Pour protéger vos yeux : équilibrez votre glycémie et votre tension avec votre médecin, faites les contrôles prévus et consultez sans attendre si votre vue baisse brusquement ou si des taches apparaissent.</p>
${h2("Conduite à tenir (indicative)")}<p>${recommendation(e.final_detected, e.final_grade)}</p>
${notes.length ? `${h2(forPatient ? "Message du médecin" : "Observations médicales")}${notes.map((x) => `<div class="note"><span>${esc(x.d)}, ${esc(dtFr(x.t))}</span><p>${esc(x.x)}</p></div>`).join("")}` : ""}
${forPatient ? "" : `${h2("Analyse assistée par IA (à titre informatif)")}<table>
${row("Détection", `${e.ai_detected ? "Détectée" : "Non détectée"} (score ${pct(e.ai_probability)}, seuil ${pct(e.ai.threshold, 0)})`)}
${row("Degré proposé", e.ai_discordant ? "Non déterminé (modèles discordants)" : grade(e.ai_grade))}</table>`}
${orig || cam ? `${h2(cam ? "Images" : "Image examinée")}<div class="imgs">${fig(orig, "Image du fond d'œil")}${fig(cam, "Carte Grad-CAM (zones influençant le modèle)")}</div>` : ""}
${validationBlock(validator, e, status)}
<footer><b>Document confidentiel.</b> Prototype académique d'aide au dépistage, non certifié. ${forPatient ? "Pour toute question, parlez-en à votre médecin. En cas de baisse soudaine de la vue ou de douleur, consultez sans attendre." : "La carte Grad-CAM montre ce qui influence le modèle et ne constitue pas une preuve de lésion."}</footer>
</body></html>`;
}

// Télécharge le compte rendu en PDF (A4) : la page est dessinée hors écran, puis placée dans le document
export async function downloadReport(html, name) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0";
  try {
    await new Promise((ok) => { frame.onload = ok; frame.srcdoc = html; document.body.appendChild(frame); });
    const body = frame.contentDocument.body;
    body.classList.add("pdf");
    await Promise.all([...body.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    const canvas = await html2canvas(body, { scale: 2, backgroundColor: "#ffffff", windowWidth: 794 });

    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const M = 8, W = 210 - 2 * M, H = 297 - 2 * M;
    const height = (canvas.height * W) / canvas.width;
    const img = canvas.toDataURL("image/jpeg", 0.95);
    if (height <= H * 1.2) {
      // tient sur une page, au besoin légèrement réduit
      const k = Math.min(1, H / height);
      pdf.addImage(img, "JPEG", M + (W * (1 - k)) / 2, M, W * k, height * k);
    } else {
      // long compte rendu : découpage en plusieurs pages
      const slice = Math.floor((canvas.width * H) / W);
      for (let y = 0; y < canvas.height; y += slice) {
        const part = document.createElement("canvas");
        part.width = canvas.width; part.height = Math.min(slice, canvas.height - y);
        part.getContext("2d").drawImage(canvas, 0, -y);
        if (y) pdf.addPage();
        pdf.addImage(part.toDataURL("image/jpeg", 0.95), "JPEG", M, M, W, (part.height * W) / part.width);
      }
    }
    pdf.save(name.replace(/\.html$/, "") + ".pdf");
  } catch (err) {
    console.error(err);
    window.alert("Le PDF n'a pas pu être créé. Utilisez « Imprimer ou enregistrer en PDF ».");
  } finally { frame.remove(); }
}
