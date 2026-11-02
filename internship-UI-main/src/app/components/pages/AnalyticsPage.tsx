import { AnalyticsDashboards } from "../shared/AnalyticsDashboards";
import { fontSemi } from "../../styles/tokens";

// Analytics for the RR Manager: the dashboard built for that role (see server/routes/analytics.ts).
export function AnalyticsPage() {
  return (
    <div className="flex-1 overflow-y-auto bg-[#000000] px-8 py-8">
      <h1 className={`text-neutral-50 text-2xl mb-6 ${fontSemi}`}>Analytics</h1>
      <AnalyticsDashboards />
    </div>
  );
}
