import { CalendarDays, ChartLine, FolderHeart, LogOut, MessageSquareText, ScanEye, UserRound } from "lucide-react";
import "./tw.css";

const TABS = [["analyse", "Analyse"], ["record", "Avis du médecin"], ["evolution", "Mon évolution"], ["file", "Mon dossier"], ["rdv", "Rendez-vous"], ["profile", "Mon profil"]] as const;
export type PatientTab = (typeof TABS)[number][0];
type Props = { tab: PatientTab; onTab: (t: PatientTab) => void; username: string; onLogout: () => void };

const ICONS = { analyse: ScanEye, record: MessageSquareText, evolution: ChartLine, file: FolderHeart, rdv: CalendarDays, profile: UserRound };
const Icon = ({ name }: { name: keyof typeof ICONS }) => { const I = ICONS[name]; return <I size={16} strokeWidth={1.75} aria-hidden="true" />; };
const base = "cursor-pointer rounded-lg border-0 px-3 py-2 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-indigo-600";

export default function PatientNav({ tab, onTab, username, onLogout }: Props) {
  const first = username.split("@")[0].split(/[._-]/)[0];
  const short = first.charAt(0).toUpperCase() + first.slice(1);
  return (
    <div className="screen-only mx-auto mt-3 mb-3 box-border flex w-[calc(100%-1.5rem)] max-w-6xl flex-wrap items-center justify-between gap-2 rounded-xl border border-solid border-slate-200 bg-white px-2 py-1 ">
      <nav aria-label="Espace patient" className="flex min-w-0 flex-wrap gap-1">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => onTab(key)}
            className={`${base} inline-flex items-center gap-1.5 ${tab === key ? "rounded-b-none bg-transparent text-[#142B45] shadow-[inset_0_-2px_0_#159B91]" : "bg-transparent text-slate-500 hover:text-[#142B45]"}`}>
            <Icon name={key} />{label}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={() => onTab("profile")} title={`Mon profil (${username})`} className="flex cursor-pointer items-center gap-2 rounded-full border-0 bg-transparent p-1 text-left">
          <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-700">{short[0]}</span>
          <span className="max-w-32 truncate text-sm leading-tight font-semibold text-slate-900">{short}<small className="block font-normal text-slate-500">Patient</small></span>
        </button>
        <button type="button" onClick={onLogout} className={`${base} border border-solid border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><span className="inline-flex items-center gap-1.5"><LogOut size={15} strokeWidth={1.75} aria-hidden="true" />Se déconnecter</span></button>
      </div>
    </div>
  );
}
