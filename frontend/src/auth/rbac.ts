export type UserRole = "patient" | "doctor" | "admin";
export type Section = "patient" | "doctor" | "admin";
export type Session = { role: UserRole | null; name: string };

export const SECTIONS: Record<Section, { label: string; hash: string }> = {
  patient: { label: "Espace patient", hash: "#patient" },
  doctor: { label: "Espace médecin", hash: "#medecin" },
  admin: { label: "Administration", hash: "#administration" },
};
export const DEFAULT_SECTION: Record<UserRole, Section> = { patient: "patient", doctor: "doctor", admin: "admin" };
export const ROLE_LABEL: Record<UserRole, string> = { patient: "Patient", doctor: "Médecin", admin: "Administrateur" };

// Refus par défaut. Un visiteur non connecté ne voit que les écrans de connexion de chaque espace.
const PERMISSIONS: Record<UserRole, readonly Section[]> = { patient: ["patient"], doctor: ["doctor"], admin: ["admin"] };
export const canAccess = (role: UserRole | null, section: Section): boolean => role === null || PERMISSIONS[role].includes(section);
export const sectionFromHash = (hash: string): Section | undefined => (Object.keys(SECTIONS) as Section[]).find((s) => SECTIONS[s].hash === hash);
