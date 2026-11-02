import { useState } from "react";
import { font, fontSemi, inputClass } from "../../styles/tokens";

export const CREDENTIALS = [
  { username: "developer",  password: "dev123",  role: "Developer" },
  { username: "pdm",        password: "pdm123",  role: "PDM" },
  { username: "rr-manager", password: "mgr123",  role: "RR Manager" },
  { username: "rr-team",    password: "team123", role: "RR Team" },
  { username: "privacy",    password: "priv123", role: "Privacy" },
  { username: "tops",       password: "tops123", role: "TOPs" },
  { username: "data-engineer", password: "data123", role: "Data Engineer" },
  { username: "admin",      password: "admin123", role: "Super Admin" },
];

interface LoginScreenProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await onLogin(username.trim(), password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid username or password.");
    } finally {
      setLoading(false);
    }
  }

  function quickLogin(u: string, p: string) {
    setUsername(u);
    setPassword(p);
  }

  return (
    <div className={`flex-1 flex items-center justify-center bg-[#000000] ${font}`}>
      <div className="w-full max-w-sm px-6">

        {/* Logo / title */}
        <div className="mb-8 text-center">
          <p className={`text-neutral-50 text-2xl mb-1 ${fontSemi}`}>RR Portal</p>
          <p className={`text-neutral-500 text-sm ${font}`}>Sign in to continue</p>
        </div>

        {/* Login form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-neutral-400">Username</label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. developer"
              className={inputClass}
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-neutral-400">Password</label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className={inputClass}
              required
            />
          </div>

          {error && (
            <p className="text-red-400 text-xs text-center bg-blue-600">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`w-full py-2.5 rounded-lg text-sm text-white font-medium transition-colors ${fontSemi} ${
              loading ? "opacity-50 cursor-not-allowed" : "hover:opacity-90"
            }`}
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {/* Quick-fill credential hints */}
        <div className="mt-8">
          <p className="text-[11px] text-neutral-600 text-center mb-3">Demo credentials — click to fill</p>
          <div className="grid grid-cols-4 gap-2">
            {CREDENTIALS.map((c) => (
              <button
                key={c.username}
                type="button"
                onClick={() => quickLogin(c.username, c.password)}
                className={`px-2 py-2 rounded-lg border border-neutral-800 bg-neutral-900 hover:border-neutral-600 hover:bg-neutral-800 transition-colors text-center ${font}`}
              >
                <p className="text-neutral-200 text-[11px]">{c.role}</p>
                <p className="text-neutral-600 text-[10px] mt-0.5">{c.username}</p>
              </button>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
