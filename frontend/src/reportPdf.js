// Mise en page A4 du compte rendu (texte vectoriel), indépendante des styles de l'écran
const NAVY = [28, 30, 84], TEAL = [20, 184, 176], GREY = [100, 116, 139], INK = [22, 33, 62], LINE = [218, 226, 238], PALE = [244, 247, 251];
const M = 14, W = 182, BOTTOM = 283, LH = 4.4;

export function buildPdf(JsPDF, r, image) {
  const d = new JsPDF({ unit: "mm", format: "a4" });
  let y = M;
  const txt = (s, x, yy, { size = 9.5, color = INK, bold = false, ...o } = {}) => {
    d.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(...color); d.text(s, x, yy, o);
  };
  const wrap = (s, w, size = 9.5, bold = false) => d.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).splitTextToSize(String(s ?? "").replace(/\u202f/g, " "), w);
  const room = (h) => { if (y + h > BOTTOM) { d.addPage(); y = M + 2; } };
  const rule = (yy, color = LINE, width = 0.2) => d.setDrawColor(...color).setLineWidth(width).line(M, yy, M + W, yy);
  const title = (t) => {
    d.setFillColor(...PALE).rect(M, y, W, 6.5, "F"); d.setFillColor(...NAVY).rect(M, y, 1.5, 6.5, "F");
    txt(t.toUpperCase(), M + 4, y + 4.5, { size: 8.5, bold: true, color: NAVY }); y += 10.5;
  };

  // en-tête
  txt("DÉPISTAGE DE LA RÉTINOPATHIE DIABÉTIQUE", M, y + 3, { size: 8.5, bold: true, color: TEAL });
  txt("Compte rendu d'examen du fond d'œil", M, y + 11, { size: 16, bold: true, color: NAVY });
  txt(r.ref, M + W, y + 3, { bold: true, color: NAVY, align: "right" });
  txt(`Édité le ${r.printed}`, M + W, y + 8, { size: 8, color: GREY, align: "right" });
  y += 15; rule(y, NAVY, 0.8); rule(y + 1.3, TEAL, 0.3); y += 5;

  // identification : tableau à deux colonnes
  const half = W / 2;
  txt("PATIENT", M + 2, y + 2, { size: 8, bold: true, color: GREY }); txt("EXAMEN", M + half + 2, y + 2, { size: 8, bold: true, color: GREY });
  y += 4;
  for (let i = 0; i < Math.max(r.patient.length, r.exam.length); i++) {
    const cells = [r.patient[i], r.exam[i]].map((c) => c && [c[0], wrap(c[1], half - 31, 9, true)]);
    const h = Math.max(...cells.map((c) => (c ? c[1].length : 1))) * 4.2 + 2.6;
    cells.forEach((c, k) => {
      const x = M + k * half;
      d.setFillColor(...PALE).rect(x, y, 26, h, "F"); d.setDrawColor(...LINE).setLineWidth(0.2).rect(x, y, half, h);
      if (c) { txt(c[0], x + 2, y + 4.6, { size: 8.5, color: GREY }); txt(c[1], x + 28, y + 4.6, { size: 9, bold: true }); }
    });
    y += h;
  }
  y += 5;

  // résultat : image à gauche, conclusion et sévérité à droite
  title("Image du fond d'œil et conclusion");
  const k = image ? Math.min(70 / image.w, 52 / image.h) : 0;
  const x = M + 78, verdict = wrap(r.conclusion, W - 78, 12.5, true);
  if (image) d.addImage(image.data, "JPEG", M + (72 - image.w * k) / 2, y, image.w * k, image.h * k);
  else { d.setDrawColor(...LINE).rect(M, y, 72, 40); txt("Image non disponible", M + 36, y + 21, { color: GREY, align: "center" }); }
  txt("Conclusion", x, y + 4, { size: 8.5, color: GREY });
  verdict.forEach((l, i) => txt(l, x, y + 10.5 + i * 5.2, { size: 12.5, bold: true, color: NAVY }));
  let yy = y + 14 + verdict.length * 5.2;
  txt("Degré de sévérité (0 à 4)", x, yy, { size: 8.5, color: GREY });
  for (let i = 0; i < 5; i++) {
    const bx = x + i * 20.8, on = i === r.grade;
    d.setFillColor(...PALE); if (on) d.setFillColor(r.color);
    d.rect(bx, yy + 3, 20, 7, "F"); txt(String(i), bx + 10, yy + 7.9, { align: "center", bold: on, color: on ? [255, 255, 255] : GREY });
  }
  txt(r.gradeLabel, x, yy + 16.5, { size: 10.5, bold: true });
  y += Math.max(image ? image.h * k : 40, yy + 18 - y) + 5;

  // sections de texte, poursuivies sur la page suivante si nécessaire
  const section = (name, blocks) => {
    const lines = blocks.flatMap(([s, o = {}]) => [...wrap(s, W - 6, o.size || 9.5, o.bold).map((l) => [l, o]), ["", { gap: true }]]).slice(0, -1);
    const h = 11 + lines.reduce((t, [, o]) => t + (o.gap ? 1.8 : LH), 0);
    room(h <= BOTTOM - M - 2 ? h : 30);
    title(name);
    lines.forEach(([l, o]) => {
      if (y > BOTTOM) { d.addPage(); y = M + 2; title(`${name} (suite)`); }
      if (!o.gap) txt(l, M + 4, y, o);
      y += o.gap ? 1.8 : LH;
    });
    y += 2;
  };
  section("Explication des résultats", [[r.explanation]]);
  section("Observations du médecin", r.notes.length
    ? r.notes.flatMap((n) => [[n.text], [n.by, { size: 8, color: GREY }]]) : [["Aucun commentaire pour cet examen.", { color: GREY }]]);
  section("Recommandations et conduite à tenir", [[r.advice, { bold: true }], [r.caution, { size: 8, color: GREY }]]);

  // signature et cachet du médecin validateur
  room(21); rule(y); txt("Médecin", M, y + 5, { size: 8, color: GREY }); txt(r.doctor, M, y + 11, { size: 11, bold: true, color: NAVY });
  txt(r.validated, M, y + 16, { size: 8, color: GREY });
  txt("Signature et cachet", M + 118, y + 5, { size: 8, color: GREY });
  // images enregistrées par le médecin validateur ; cadre vide s'il n'y en a pas
  const marks = [image?.marks?.signature, image?.marks?.stamp].filter(Boolean);
  if (!marks.length) d.setDrawColor(...LINE).rect(M + 118, y + 7, 64, 13);
  marks.forEach((m, i) => {
    const w = 64 / marks.length - 2, f = Math.min(w / m.w, 13 / m.h);
    d.addImage(m.data, "PNG", M + 118 + i * (w + 2), y + 6.5, m.w * f, m.h * f);
  });

  const pages = d.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    d.setPage(i); rule(286);
    txt("Document médical confidentiel. Prototype académique d'aide au dépistage, non certifié.", M, 290.5, { size: 7.5, color: GREY });
    txt(`${r.ref} · page ${i} / ${pages}`, M + W, 290.5, { size: 7.5, color: GREY, align: "right" });
  }
  return d;
}

// image d'origine convertie en JPEG, avec ses dimensions réelles
export async function loadImage(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.92), w: c.width, h: c.height, marks: await loadMarks(url) };
  } catch { return null; }
}

// signature et cachet du médecin qui a validé CET examen (même droits d'accès que l'image)
async function loadMarks(url) {
  try {
    const res = await fetch(url.replace(/\/image(\/\w+)?$/, "/validator"));
    if (!res.ok) return {};
    const v = await res.json(), out = {};
    for (const k of ["signature", "stamp"]) {
      if (!v[k]) continue;
      const img = new Image();
      img.src = v[k];
      await img.decode();
      out[k] = { data: v[k], w: img.naturalWidth, h: img.naturalHeight };
    }
    return out;
  } catch { return {}; }
}
