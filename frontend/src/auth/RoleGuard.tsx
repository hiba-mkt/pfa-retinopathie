import { Fragment, type ReactNode } from "react";
import ForbiddenView from "./ForbiddenView";
import { canAccess, type Section, type UserRole } from "./rbac";

/** La vue interdite n'est jamais montée ; changer de rôle remonte tout l'arbre et vide son état. */
export default function RoleGuard({ role, section, onBack, children }: { role: UserRole | null; section: Section; onBack: () => void; children: ReactNode }) {
  if (role && !canAccess(role, section)) return <ForbiddenView role={role} section={section} onBack={onBack} />;
  return <Fragment key={role ?? "visiteur"}>{children}</Fragment>;
}
