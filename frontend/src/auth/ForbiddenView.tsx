import { ROLE_LABEL, SECTIONS, type Section, type UserRole } from "./rbac";

export default function ForbiddenView({ role, section, onBack }: { role: UserRole; section: Section; onBack: () => void }) {
  return (
    <main className="forbidden" role="alert">
      <span>403</span>
      <h2>Accès refusé</h2>
      <p>Votre rôle actuel est <b>{ROLE_LABEL[role]}</b>. Vous avez demandé <b>{SECTIONS[section].label}</b>.</p>
      <p>Pour changer de compte, déconnectez-vous d'abord depuis votre espace.</p>
      <button autoFocus onClick={onBack}>Retour à mon espace</button>
    </main>
  );
}
