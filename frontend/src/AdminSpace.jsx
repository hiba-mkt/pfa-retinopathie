import Profile from "./Profile.tsx";
import AdminTabs from "./AdminOverview.jsx";
import "./admin-overview.css";
import { useEffect, useState } from "react";
import { api } from "./shared.js";
import Admin from "./Admin.jsx";
import DoctorAuth from "./DoctorAuth.jsx";

export default function AdminSpace() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [profile, setProfile] = useState(false);
  const load = () => api("/auth/status").then((s) => { setStatus(s); setError(null); }).catch(() => setError("L'API ne répond pas."));
  useEffect(() => { load(); }, []);
  const logout = async (expired) => { if (!expired) await api("/auth/logout", { method: "POST" }).catch(() => {}); load(); };
  if (error) return <p className="error doc-msg">{error}</p>;
  if (!status) return <p className="muted doc-msg">Chargement…</p>;
  if (status.user?.role !== "admin") return <DoctorAuth admin hasAdmin={status.has_admin} onDone={load} />;
  return (
    <>
      <div className="admin-profile">
        <button type="button" className="secondary auto" onClick={() => setProfile(!profile)}>{profile ? "← Retour à l'administration" : `${status.user.name} · Mon profil`}</button>
      </div>
      {profile ? <Profile role="admin" onLogout={() => logout()} /> : <AdminTabs onLogout={logout}><Admin user={status.user} onLogout={logout} /></AdminTabs>}
    </>
  );
}
