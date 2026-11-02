// AnalyticsDashboards.tsx
// The analytics dashboard(s) the signed-in role may see, embedded from Databricks. Which dashboard that is is
// decided by the server (GET /analytics/dashboards): the Super Admin gets the full one, the RR Manager gets a
// separate one with only the pages that role needs, so nothing is hidden by the browser.

import { ChartLineData, Launch } from "@carbon/icons-react";
import { useDashboards } from "../../../hooks/useDashboards";
import { font, fontSemi } from "../../styles/tokens";

export function AnalyticsDashboards() {
  const { data: dashboards = [], isError, isLoading } = useDashboards();

  if (isError) return <p className={`text-[12px] text-red-400 ${font}`}>Could not load the dashboard links.</p>;
  if (isLoading) return <p className={`text-[12px] text-neutral-500 ${font}`}>Loading…</p>;
  if (dashboards.length === 0) return <p className={`text-[12px] text-neutral-500 ${font}`}>No analytics dashboard is set up for your role.</p>;

  return (
    <div className="flex flex-col gap-3">
      {dashboards.map((d) => (
        <div key={d.key} className="rounded-xl border border-neutral-800 bg-neutral-950 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-neutral-800">
            <div className="flex items-center gap-3 min-w-0">
              <ChartLineData size={16} className="text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className={`text-sm text-neutral-50 ${fontSemi}`}>{d.name}</p>
                <p className="text-[12px] text-neutral-500 truncate">{d.description}</p>
              </div>
            </div>
            {d.url && (
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-[12px] text-blue-400 hover:text-blue-300 flex items-center gap-1">
                Open in Databricks <Launch size={12} />
              </a>
            )}
          </div>
          {d.embedUrl ? (
            <>
              <iframe title={d.name} src={d.embedUrl} className="w-full h-[760px] bg-white" />
              <p className="px-4 py-2 text-[11px] text-neutral-600 border-t border-neutral-800">
                Blank, or asking you to sign in? The workspace has to allow this site to embed dashboards, and you need to be signed in to Databricks in this browser. "Open in Databricks" always works.
              </p>
            </>
          ) : (
            <p className="px-4 py-6 text-[12px] text-neutral-500">Workspace host not configured.</p>
          )}
        </div>
      ))}
    </div>
  );
}
