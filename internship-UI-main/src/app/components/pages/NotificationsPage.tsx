import { useState } from "react";
import type { ReactNode } from "react";
import {
  CheckmarkOutline,
  UserMultiple,
  Renew,
  Calendar,
  DocumentAdd,
  InProgress,
  IbmSecurity,
  Close,
} from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { useNotifications, useDismissNotif, useClearAllNotifs, type Notif } from "../../../hooks/useNotifications";

// ── Type display config ───────────────────────────────────────────────────────

type NotifType = "approval" | "assignment" | "stage" | "arb" | "submission" | "deployment" | "system";

const TYPE_CONFIG: Record<string, { icon: ReactNode; color: string; label: string }> = {
  approval:   { icon: <CheckmarkOutline size={14} />, color: "text-green-400",   label: "Approval"      },
  assignment: { icon: <UserMultiple     size={14} />, color: "text-blue-400",    label: "Assignment"    },
  stage:      { icon: <Renew            size={14} />, color: "text-yellow-400",  label: "Status Update" },
  arb:        { icon: <Calendar         size={14} />, color: "text-blue-400",    label: "ARB"           },
  submission: { icon: <DocumentAdd      size={14} />, color: "text-blue-400",    label: "Submission"    },
  deployment: { icon: <InProgress       size={14} />, color: "text-green-400",   label: "Deployment"    },
  system:     { icon: <IbmSecurity      size={14} />, color: "text-neutral-400", label: "System"        },
};

const DEFAULT_CFG = TYPE_CONFIG.system;

// ── Timestamp formatting ──────────────────────────────────────────────────────

function formatTimestamp(ts: number): string {
  const d = new Date(ts * 1000);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1)  return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24)   return `Today, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  if (diffH < 48)   return `Yesterday, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// ── Filters ───────────────────────────────────────────────────────────────────

type FilterKey = "all" | "unread" | "approvals" | "assignments" | "updates";

const FILTER_FN: Record<FilterKey, (n: Notif) => boolean> = {
  all:         ()  => true,
  unread:      (n) => !n.read,
  approvals:   (n) => n.type === "approval" || n.type === "submission" || n.type === "arb",
  assignments: (n) => n.type === "assignment",
  updates:     (n) => n.type === "stage" || n.type === "deployment" || n.type === "system",
};

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all",         label: "All"            },
  { key: "unread",      label: "Unread"         },
  { key: "approvals",   label: "Approvals"      },
  { key: "assignments", label: "Assignments"    },
  { key: "updates",     label: "Status Updates" },
];

// ── Page ──────────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const { data: notifs = [] } = useNotifications();
  const dismiss  = useDismissNotif();
  const clearAll = useClearAllNotifs();

  const [filter, setFilter] = useState<FilterKey>("all");

  const unread   = notifs.filter(n => !n.read).length;
  const filtered = notifs.filter(FILTER_FN[filter]);

  return (
    <div className="flex-1 h-full overflow-y-auto p-8 bg-[#000000]">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>Notifications</h1>
          <p className={`text-neutral-400 text-sm mt-1 ${font}`}>
            {unread > 0 ? `${unread} unread notification${unread !== 1 ? "s" : ""}` : "You're all caught up"}
          </p>
        </div>
        {notifs.length > 0 && (
          <button
            onClick={() => clearAll.mutate()}
            disabled={clearAll.isPending}
            className={`px-4 py-2 rounded-lg text-sm text-neutral-300 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 hover:text-neutral-100 transition-colors disabled:opacity-50 ${font}`}
          >
            Clear all
          </button>
        )}
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 mb-6 bg-neutral-900 p-1 rounded-xl w-fit">
        {FILTERS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${font} flex items-center gap-1.5 ${
              filter === f.key
                ? "bg-neutral-700 text-neutral-50"
                : "text-neutral-500 hover:text-neutral-300"
            }`}
          >
            {f.label}
            {f.key === "unread" && unread > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-blue-600 text-white leading-none">
                {unread}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Notification list */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-3">
            <CheckmarkOutline size={22} className="text-neutral-600" />
          </div>
          <p className={`text-neutral-400 text-sm ${font}`}>No notifications in this category</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map(n => {
            const cfg = TYPE_CONFIG[n.type] ?? DEFAULT_CFG;
            return (
              <div
                key={n.id}
                className={`flex items-start gap-3 p-4 rounded-xl border transition-colors ${
                  n.read
                    ? "bg-neutral-950 border-neutral-800/50"
                    : "bg-neutral-900 border-neutral-700"
                }`}
              >
                {/* Unread dot */}
                <div className="flex-shrink-0 pt-2.5 w-2">
                  {!n.read && <div className="w-2 h-2 rounded-full bg-blue-500" />}
                </div>

                {/* Type icon */}
                <div className={`flex-shrink-0 w-8 h-8 rounded-lg bg-neutral-800 flex items-center justify-center ${cfg.color}`}>
                  {cfg.icon}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-4 mb-1">
                    <p className={`text-sm ${n.read ? `text-neutral-400 ${font}` : `text-neutral-50 ${fontSemi}`}`}>
                      {n.title}
                    </p>
                    <span className={`text-[11px] text-neutral-600 whitespace-nowrap flex-shrink-0 ${font}`}>
                      {formatTimestamp(n.created_at)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mb-1.5">
                    {n.rr_id && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>
                        {n.rr_id}
                      </span>
                    )}
                    <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 ${cfg.color} ${font}`}>
                      {cfg.label}
                    </span>
                  </div>
                  <p className={`text-xs text-neutral-500 leading-relaxed ${font}`}>{n.description}</p>
                </div>

                {/* Dismiss */}
                <button
                  onClick={() => dismiss.mutate(n.id)}
                  title="Dismiss"
                  className="flex-shrink-0 p-1.5 rounded-lg text-neutral-600 hover:text-red-400 hover:bg-neutral-800 transition-colors"
                >
                  <Close size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
