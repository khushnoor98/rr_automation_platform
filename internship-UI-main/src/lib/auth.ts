import { useState, useEffect } from "react";
import { apiFetch } from "./api";

export interface AuthUser {
  userId: string;
  username: string;
  role: string;
  name: string;
}

export function useAuth() {
  // undefined = still checking token; null = not logged in; AuthUser = logged in
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);

  useEffect(() => {
    const token = localStorage.getItem("rr_token");
    if (!token) { setUser(null); return; }
    apiFetch<AuthUser>("/auth/me")
      .then(setUser)
      .catch(() => { localStorage.removeItem("rr_token"); setUser(null); });
  }, []);

  async function login(username: string, password: string) {
    let data: { token: string; role: string; name: string; username: string };
    // ponytail: retry through cold-start "Server initializing" 503s instead of making the user re-click Sign in.
    for (let attempt = 0; ; attempt++) {
      try {
        data = await apiFetch("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
        break;
      } catch (e) {
        if (attempt >= 3 || !(e instanceof Error) || !e.message.includes("initializing")) throw e;
        await new Promise(r => setTimeout(r, 2000));
      }
    }
    localStorage.setItem("rr_token", data.token);
    // Decode the token payload for userId; /auth/me would also work but this avoids a round-trip
    const payload = JSON.parse(atob(data.token.split(".")[1]));
    setUser({ userId: payload.userId, username: data.username, role: data.role, name: data.name });
  }

  function logout() {
    localStorage.removeItem("rr_token");
    setUser(null);
  }

  return { user, isLoading: user === undefined, login, logout };
}
