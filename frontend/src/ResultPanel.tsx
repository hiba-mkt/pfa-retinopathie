import { GRADES, pct, triageOf, adviceFor } from "./shared.js";
import "./tw.css";

type Analysis = { thr: number; detected: boolean; probs: number[] | null; idx: number | null; discordant: boolean; conf: string | null };
type Res = { probability: number; quality: { sharpness: number; brightness: number; warnings: string[] }; agreement: { pearson: number | null; iou_top20: number } };
type Props = { audience: "patient" | "doctor"; res: Res; a: Analysis; modified?: boolean; elapsed?: number | null };

const card = "rounded-2xl border border-solid border-slate-200 bg-white p-4 min-w-0";

// ce que signifie chaque degré, en mots simples
const MEANING = [
  "Aucun signe de rétinopathie diabétique n'apparaît sur cette image. La rétine, au fond de l'œil, ne semble pas montrer de dommage lié au diabète, même si des changements très discrets peuvent passer inaperçus.",
  "Votre résultat correspond à une atteinte légère. En général, à ce stade, quelques tout petits vaisseaux de la rétine présentent de minuscules gonflements. C'est le tout premier degré, et la vue n'est souvent pas gênée.",
  "Votre résultat correspond à une atteinte modérée. En général, à ce stade, le diabète a fragilisé plusieurs petits vaisseaux de la rétine, qui peuvent laisser de petites taches de sang ou des dépôts. C'est un degré intermédiaire : plus avancé qu'une forme légère, sans être une forme sévère. La vue peut rester normale, sans que vous ressentiez quoi que ce soit.",
  "Votre résultat correspond à une atteinte sévère. En général, à ce stade, de nombreux petits vaisseaux de la rétine sont abîmés et une partie de la rétine est moins bien irriguée. Le risque d'aggravation est important, même si la vue semble encore normale.",
  "Votre résultat correspond au degré le plus avancé. En général, à ce stade, de nouveaux vaisseaux fragiles se forment sur la rétine. Ils peuvent saigner et menacer la vue.",
];

export default function ResultPanel({ audience, res, a, modified, elapsed }: Props) {
  const doctor = audience === "doctor";
  const t = triageOf(a);
  const grade = a.probs && !a.discordant ? a.idx : null;
  const severe = grade != null && grade >= 3;
  const alert = a.detected || a.discordant || (grade ?? 0) > 0;
  const warnings = res.quality.warnings;
  const title = a.discordant ? "Résultat incertain" : a.detected ? "Des signes possibles ont été repérés" : "Aucun signe repéré par l'IA";
  const agreement = res.agreement.pearson;

  return (
    <div className="grid gap-3">
      <section className="scroll-mt-24 rounded-2xl border-0 border-l-4 border-solid bg-slate-50 p-4" style={{ borderColor: t.color }}>
        <p className="m-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">Classification proposée par l'IA</p>
        <p className="m-0 mt-1 text-lg font-bold text-slate-900">{title}</p>
        {grade != null && <p className="m-0 mt-1 text-sm text-slate-700">Degré estimé : <b>{grade} sur 4</b> ({GRADES[grade].name})</p>}
        {a.discordant && <p className="m-0 mt-1 text-sm text-slate-700">Les deux analyses de l'IA ne sont pas d'accord. Seul un spécialiste peut trancher.</p>}
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <section className={card}>
          <p className="m-0 text-xs text-slate-500">Degré estimé (0 à 4)</p>
          <div className="my-2 flex gap-1" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-2 flex-1 rounded-full" style={{ background: i === grade ? t.color : "#e2e8f0" }} />)}</div>
          <p className="m-0 text-lg font-bold text-slate-900">{grade == null ? "Non précisé" : `${grade} / 4`}</p>
        </section>
        <section className={card}>
          <p className="m-0 text-xs text-slate-500">Score du modèle</p>
          <p className="m-0 mt-1 text-lg font-bold text-slate-900">{pct(res.probability)}</p>
          <p className="m-0 text-xs text-slate-500">Ce n'est pas une probabilité certaine d'être malade.</p>
        </section>
      </div>
      <p className="m-0 box-border min-w-0 rounded-2xl border border-solid border-indigo-200 bg-white p-5 text-sm leading-relaxed break-words text-slate-700">
        {grade != null ? MEANING[grade]
          : a.discordant ? "Le résultat n'est pas clair : les éléments de cette image ne permettent pas de dire avec assurance si la rétine est touchée, ni à quel degré."
          : a.detected ? "Cette image présente des signes qui peuvent correspondre à une atteinte de la rétine liée au diabète, sans que son degré soit précisé."
          : MEANING[0]}
      </p>
      <p className="m-0 px-1 text-xs text-slate-500">Baisse brutale de la vue, voile ou taches soudaines : consultez en urgence.</p>

      <section className={card}>
        <h3 className="m-0 mb-1 text-sm font-semibold text-slate-900">Recommandations générales</h3>
        <p className="m-0 text-sm text-slate-700">{severe ? "Consultez rapidement un ophtalmologue." : alert ? "Faites contrôler vos yeux par un ophtalmologue." : "Poursuivez vos contrôles réguliers."} Les zones importantes sont visibles dans l'image à côté.</p>
        <p className="m-0 mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Ce résultat de l'IA doit être validé par un médecin.</p>
      </section>

      <section className={card}>
        <h3 className="m-0 mb-1 text-sm font-semibold text-slate-900">Zones d'intérêt</h3>
        <p className="m-0 text-sm text-slate-700">Les onglets Grad-CAM et Occlusion montrent les régions qui ont influencé l'IA. L'onglet « Détection des lésions » lance leur localisation. Ces zones ne constituent pas une preuve de lésion.</p>
      </section>

      <details className={card} open={doctor}>
        <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Détails techniques (médecin)</summary>
        <div className="mt-3 grid gap-3 text-sm text-slate-700">
          {a.probs ? (
            <div>
              <p className="m-0 mb-2 font-semibold">Probabilités par stade</p>
              {GRADES.map((g: { name: string; color: string }, i: number) => {
                const p = a.probs![i];
                return (
                  <div key={g.name} aria-current={i === a.idx || undefined} className={`grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 py-1 ${i === a.idx ? "font-bold" : ""}`}>
                    <span>{i} · {g.name}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full" style={{ width: `${(p ?? 0) * 100}%`, background: g.color }} /></span>
                    <span className="text-right">{p == null ? "–" : `${Math.round(p * 100)} %`}</span>
                  </div>
                );
              })}
              <p className="m-0 mt-1 text-xs text-slate-500">
                {a.probs.length !== 5 ? `Incohérence : ${a.probs.length} stades reçus au lieu de 5.` : a.discordant ? "Détection et stade discordants." : `Cohérent : le degré affiché (${a.idx}) est le stade le plus probable.`} Fiabilité du stade : {a.conf}.
              </p>
            </div>
          ) : <p className="m-0">Probabilités par stade non disponibles.</p>}
          <p className="m-0">Score de détection : <b>{pct(res.probability)}</b> ; seuil de décision : <b>{pct(a.thr, 0)}</b>{modified ? " (modifié, non validé)" : ""}. Score non calibré.</p>
          <p className="m-0">Accord des cartes : {agreement == null ? "non calculable" : `corrélation ${agreement.toFixed(2)}, recouvrement ${pct(res.agreement.iou_top20, 0)}`}. Il ne prouve pas que l'explication est juste.</p>
          <p className="m-0">Netteté {res.quality.sharpness} ; luminosité {res.quality.brightness}{elapsed != null ? ` ; analyse en ${elapsed.toFixed(1)} s` : ""}.</p>
          {warnings.map((w) => <p key={w} className="m-0 text-amber-700">{w}</p>)}
          <p className="m-0 text-xs text-slate-500">Orientation du modèle : {adviceFor(a)}</p>
        </div>
      </details>
    </div>
  );
}
