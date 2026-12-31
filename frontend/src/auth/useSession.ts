import { useCallback, useEffect, useState } from "react";
import type { Session } from "./rbac";

const get = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
const post = (url: string) => fetch(url, { method: "POST" }).catch(() => {});

async function readSession(): Promise<Session> {
  const [staff, patient] = await Promise.all([get("/api/auth/status"), get("/api/portal/status")]);
  if (staff.user && patient.user) {      // deux sessions dans le même navigateur : on ferme les deux
    await Promise.all([post("/api/auth/logout"), post("/api/portal/logout")]);
    return { role: null, name: "" };
  }
  if (staff.user) return { role: staff.user.role === "admin" ? "admin" : "doctor", name: staff.user.name };
  if (patient.user) return { role: "patient", name: patient.user.name || patient.user.username };
  return { role: null, name: "" };
}

/** Rôle lu sur le serveur, relu après connexion, déconnexion, session expirée ou retour sur l'onglet. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(() => readSession().then((s) => { setSession(s); setError(false); }).catch(() => setError(true)), []);
  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const response = await original(...args);
      const url = String(args[0] instanceof Request ? args[0].url : args[0]);
      const changes = /\/(login|logout|register|setup|password)\b/.test(url) && response.ok;
      if (changes || (response.status === 401 && !url.endsWith("/status"))) setTimeout(refresh, 0);
      return response;
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { window.fetch = original; window.removeEventListener("focus", refresh); };
  }, [refresh]);
  return { session, error, refresh };
}
