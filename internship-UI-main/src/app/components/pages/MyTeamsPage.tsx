import { useState, useRef, useEffect } from "react";
import { AddLarge, TrashCan, UserMultiple, Close, Share, CheckmarkFilled } from "@carbon/icons-react";
import type { SavedTeam } from "./RRDashboardPage";
import { font, fontSemi } from "../../styles/tokens";

// ── Types ──────────────────────────────────────────────────────────────────────

interface ARBTeam {
  id: string;
  name: string;
  attendees: string[];
}

type Tab = "rr" | "arb";

// ── Constants ──────────────────────────────────────────────────────────────────

const PRESET_ATTENDEES = [
  "r.chua@company.com",
  "s.mehta@company.com",
  "j.tan@company.com",
  "architecture-review@company.com",
  "k.patel@company.com",
  "l.zhao@company.com",
  "p.sharma@company.com",
  "j.lee@company.com",
  "m.torres@company.com",
  "r.singh@company.com",
  "s.kumar@company.com",
  "m.chen@company.com",
];

// ── Helpers ────────────────────────────────────────────────────────────────────

function getUserId(): string {
  try {
    const token = localStorage.getItem("rr_token");
    if (!token) return "anon";
    return JSON.parse(atob(token.split(".")[1])).userId ?? "anon";
  } catch { return "anon"; }
}

// ── EmailList (RR teams) ───────────────────────────────────────────────────────

function EmailList({ label, values, onChange }: { label: string; values: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={`text-[11px] text-neutral-500 ${font}`}>{label}</span>
      {values.map((v, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="email"
            value={v}
            placeholder="member@company.com"
            onChange={(e) => {
              const next = [...values];
              next[i] = e.target.value;
              onChange(next);
            }}
            className={`flex-1 min-w-0 bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
          />
          {values.length > 1 && (
            <button onClick={() => onChange(values.filter((_, j) => j !== i))} className="text-neutral-600 hover:text-red-400 p-1">
              <TrashCan size={12} />
            </button>
          )}
        </div>
      ))}
      {values.length < 2 && (
        <button
          onClick={() => onChange([...values, ""])}
          className={`flex items-center gap-1 text-[11px] text-neutral-600 hover:text-neutral-400 transition-colors ${font}`}
        >
          <AddLarge size={10} /> Add
        </button>
      )}
    </div>
  );
}

// ── AttendeeInput (ARB teams — combo: select from preset or type custom) ───────

function AttendeeInput({ attendees, onChange }: { attendees: string[]; onChange: (v: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  const filtered = PRESET_ATTENDEES.filter(
    (e) => !attendees.includes(e) && e.toLowerCase().includes(query.toLowerCase())
  );
  const canAddCustom =
    query.trim() !== "" &&
    !attendees.includes(query.trim()) &&
    !PRESET_ATTENDEES.includes(query.trim());

  function add(email: string) {
    const trimmed = email.trim();
    if (!trimmed || attendees.includes(trimmed)) return;
    onChange([...attendees, trimmed]);
    setQuery("");
    setOpen(false);
    inputRef.current?.focus();
  }

  return (
    <div>
      {attendees.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {attendees.map((email) => (
            <span key={email} className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-300 ${font}`}>
              {email}
              <button
                type="button"
                onClick={() => onChange(attendees.filter((e) => e !== email))}
                className="text-neutral-500 hover:text-red-400 transition-colors ml-0.5"
              >
                <Close size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative" ref={ref}>
        <input
          ref={inputRef}
          type="text"
          placeholder="Search pre-existing or type email…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && query.trim()) add(query.trim());
            if (e.key === "Escape") setOpen(false);
          }}
          className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
        />
        {open && (filtered.length > 0 || canAddCustom) && (
          <div className="absolute z-50 mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-xl overflow-hidden shadow-2xl shadow-black/60 max-h-52 overflow-y-auto">
            {filtered.length > 0 && (
              <div className={`px-3 pt-2 pb-1 text-[10px] text-neutral-600 uppercase tracking-wide ${font}`}>
                Pre-existing
              </div>
            )}
            {filtered.map((email) => (
              <button
                key={email}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); add(email); }}
                className={`w-full px-3 py-2.5 text-sm text-left text-neutral-400 hover:bg-neutral-800 hover:text-neutral-50 transition-colors ${font}`}
              >
                {email}
              </button>
            ))}
            {canAddCustom && (
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); add(query.trim()); }}
                className={`w-full px-3 py-2.5 text-sm text-left text-blue-400 hover:bg-neutral-800 transition-colors ${filtered.length > 0 ? "border-t border-neutral-800" : ""} ${font}`}
              >
                Add "{query.trim()}"
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── ARBTeamCard ────────────────────────────────────────────────────────────────

function ARBTeamCard({ team, onDelete }: { team: ARBTeam; onDelete: () => void }) {
  const [shared, setShared] = useState(false);

  function handleShare() {
    setShared(true);
    setTimeout(() => setShared(false), 2000);
  }

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-purple-900/30 border border-purple-800/30 flex items-center justify-center shrink-0">
            <UserMultiple size={13} className="text-purple-400" />
          </div>
          <span className={`text-sm text-neutral-50 truncate ${fontSemi}`}>{team.name}</span>
        </div>
        <button
          onClick={onDelete}
          className="text-neutral-700 hover:text-red-400 transition-colors p-0.5 shrink-0 ml-2"
        >
          <TrashCan size={13} />
        </button>
      </div>

      <div className={`flex-1 text-[11px] space-y-0.5 mb-3 ${font}`}>
        {team.attendees.length === 0 ? (
          <span className="text-neutral-600">No attendees</span>
        ) : (
          <>
            {team.attendees.slice(0, 3).map((a) => (
              <div key={a} className="text-neutral-400 truncate">{a}</div>
            ))}
            {team.attendees.length > 3 && (
              <div className="text-neutral-600">+{team.attendees.length - 3} more</div>
            )}
          </>
        )}
      </div>

      <button
        onClick={handleShare}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all w-fit ${font} ${
          shared
            ? "bg-green-900/30 border border-green-800/30 text-green-400"
            : "bg-neutral-800 border border-neutral-700 text-neutral-400 hover:text-neutral-200 hover:border-neutral-600"
        }`}
      >
        {shared ? <CheckmarkFilled size={11} /> : <Share size={11} />}
        {shared ? "Invites Sent" : "Share Access"}
      </button>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export function MyTeamsPage({
  savedTeams,
  isLoading,
  onSave,
  onDelete,
}: {
  savedTeams: SavedTeam[];
  isLoading?: boolean;
  onSave: (team: Omit<SavedTeam, "id">) => void;
  onDelete: (id: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("rr");

  // RR Teams form state
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDevs, setNewDevs] = useState([""]);
  const [newLeads, setNewLeads] = useState([""]);
  const [newPdms, setNewPdms] = useState([""]);

  // ARB Teams state — localStorage-persisted per user
  const arbKey = `rr-arb-teams-${getUserId()}`;
  const [arbTeams, setArbTeams] = useState<ARBTeam[]>(() => {
    try { return JSON.parse(localStorage.getItem(arbKey) ?? "[]"); } catch { return []; }
  });
  const [creatingArb, setCreatingArb] = useState(false);
  const [newArbName, setNewArbName] = useState("");
  const [newArbAttendees, setNewArbAttendees] = useState<string[]>([]);

  useEffect(() => {
    localStorage.setItem(arbKey, JSON.stringify(arbTeams));
  }, [arbTeams, arbKey]);

  function handleSaveRR() {
    if (!newName.trim()) return;
    onSave({
      name: newName.trim(),
      developers: newDevs.filter(Boolean),
      leads: newLeads.filter(Boolean),
      pdms: newPdms.filter(Boolean),
    });
    setCreating(false);
    setNewName(""); setNewDevs([""]); setNewLeads([""]); setNewPdms([""]);
  }

  function handleSaveARB() {
    if (!newArbName.trim()) return;
    setArbTeams((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: newArbName.trim(), attendees: newArbAttendees },
    ]);
    setCreatingArb(false);
    setNewArbName(""); setNewArbAttendees([]);
  }

  function switchTab(t: Tab) {
    setTab(t);
    setCreating(false);
    setCreatingArb(false);
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>My Teams</h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              Save team templates to quickly assign members to any RR
            </p>
          </div>
          {tab === "rr" && !creating && (
            <button
              onClick={() => setCreating(true)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white ${font} bg-blue-600`}
            >
              <AddLarge size={14} /> New Team
            </button>
          )}
          {tab === "arb" && !creatingArb && (
            <button
              onClick={() => setCreatingArb(true)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white ${font} bg-blue-600`}
            >
              <AddLarge size={14} /> New ARB Team
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-neutral-900 rounded-xl p-1 w-fit">
          {([ ["rr", "RR Teams"], ["arb", "ARB Teams"] ] as [Tab, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => switchTab(key)}
              className={`px-5 py-2 rounded-lg text-sm transition-colors ${
                tab === key ? `bg-neutral-700 text-neutral-50 ${fontSemi}` : `text-neutral-500 hover:text-neutral-300 ${font}`
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── RR Teams ────────────────────────────────────────────────── */}
        {tab === "rr" && (
          <>
            {creating && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 mb-5">
                <div className="flex items-center justify-between mb-4">
                  <span className={`text-sm text-neutral-50 ${fontSemi}`}>New Team</span>
                  <button onClick={() => setCreating(false)} className="text-neutral-600 hover:text-neutral-300 p-0.5">
                    <Close size={14} />
                  </button>
                </div>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <span className={`text-[11px] text-neutral-500 ${font}`}>Team Name</span>
                    <input
                      type="text"
                      value={newName}
                      placeholder="e.g. Frontend Squad"
                      onChange={(e) => setNewName(e.target.value)}
                      className={`max-w-xs bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <EmailList label="Developers" values={newDevs} onChange={setNewDevs} />
                    <EmailList label="Leads" values={newLeads} onChange={setNewLeads} />
                    <EmailList label="PDMs" values={newPdms} onChange={setNewPdms} />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={handleSaveRR}
                      disabled={!newName.trim()}
                      className={`px-4 py-2 text-[13px] text-white rounded-lg transition-colors ${font} ${
                        newName.trim() ? "bg-blue-600 hover:bg-blue-500" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
                      }`}
                    >
                      Save Team
                    </button>
                    <button
                      onClick={() => setCreating(false)}
                      className={`px-4 py-2 text-[13px] text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 rounded-lg transition-colors ${font}`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isLoading && savedTeams.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <p className={`text-neutral-500 text-sm ${font}`}>Loading teams…</p>
              </div>
            ) : savedTeams.length > 0 ? (
              <div className="grid grid-cols-3 xl:grid-cols-4 gap-4">
                {savedTeams.map((t) => (
                  <div key={t.id} className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-900/30 border border-blue-800/30 flex items-center justify-center shrink-0">
                          <UserMultiple size={13} className="text-blue-400" />
                        </div>
                        <span className={`text-sm text-neutral-50 truncate ${fontSemi}`}>{t.name}</span>
                      </div>
                      <button
                        onClick={() => onDelete(t.id)}
                        className="text-neutral-700 hover:text-red-400 transition-colors p-0.5 shrink-0 ml-2"
                      >
                        <TrashCan size={13} />
                      </button>
                    </div>
                    <div className={`text-[11px] text-neutral-500 space-y-1 ${font}`}>
                      {t.developers.length > 0 && (
                        <div className="flex gap-1.5">
                          <span className="text-neutral-600 shrink-0">Dev</span>
                          <span className="text-neutral-400 truncate">{t.developers.join(", ")}</span>
                        </div>
                      )}
                      {t.leads.length > 0 && (
                        <div className="flex gap-1.5">
                          <span className="text-neutral-600 shrink-0">Lead</span>
                          <span className="text-neutral-400 truncate">{t.leads.join(", ")}</span>
                        </div>
                      )}
                      {t.pdms.length > 0 && (
                        <div className="flex gap-1.5">
                          <span className="text-neutral-600 shrink-0">PDM</span>
                          <span className="text-neutral-400 truncate">{t.pdms.join(", ")}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              !creating && (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-3">
                    <UserMultiple size={20} className="text-neutral-600" />
                  </div>
                  <p className={`text-neutral-400 text-sm mb-1 ${fontSemi}`}>No saved teams yet</p>
                  <p className={`text-neutral-600 text-[12px] ${font}`}>
                    Create a team template to quickly assign members to any RR
                  </p>
                </div>
              )
            )}
          </>
        )}

        {/* ── ARB Teams ───────────────────────────────────────────────── */}
        {tab === "arb" && (
          <>
            {creatingArb && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 mb-5">
                <div className="flex items-center justify-between mb-4">
                  <span className={`text-sm text-neutral-50 ${fontSemi}`}>New ARB Team</span>
                  <button onClick={() => setCreatingArb(false)} className="text-neutral-600 hover:text-neutral-300 p-0.5">
                    <Close size={14} />
                  </button>
                </div>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <span className={`text-[11px] text-neutral-500 ${font}`}>Team Name</span>
                    <input
                      type="text"
                      value={newArbName}
                      placeholder="e.g. Architecture Review Panel"
                      onChange={(e) => setNewArbName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleSaveARB()}
                      className={`max-w-xs bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className={`text-[11px] text-neutral-500 ${font}`}>
                      Attendees
                      <span className={`ml-2 text-neutral-600 normal-case ${font}`}>— select from pre-existing or add by email</span>
                    </span>
                    <AttendeeInput attendees={newArbAttendees} onChange={setNewArbAttendees} />
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={handleSaveARB}
                      disabled={!newArbName.trim()}
                      className={`px-4 py-2 text-[13px] text-white rounded-lg transition-colors ${font} ${
                        newArbName.trim() ? "bg-blue-600 hover:bg-blue-500" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
                      }`}
                    >
                      Save ARB Team
                    </button>
                    <button
                      onClick={() => setCreatingArb(false)}
                      className={`px-4 py-2 text-[13px] text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 rounded-lg transition-colors ${font}`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {arbTeams.length > 0 ? (
              <div className="grid grid-cols-3 xl:grid-cols-4 gap-4">
                {arbTeams.map((t) => (
                  <ARBTeamCard
                    key={t.id}
                    team={t}
                    onDelete={() => setArbTeams((prev) => prev.filter((a) => a.id !== t.id))}
                  />
                ))}
              </div>
            ) : (
              !creatingArb && (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-3">
                    <UserMultiple size={20} className="text-neutral-600" />
                  </div>
                  <p className={`text-neutral-400 text-sm mb-1 ${fontSemi}`}>No ARB teams yet</p>
                  <p className={`text-neutral-600 text-[12px] ${font}`}>
                    Create an ARB team to quickly assign attendees to Architecture Review Board meetings
                  </p>
                </div>
              )
            )}
          </>
        )}

      </div>
    </div>
  );
}
