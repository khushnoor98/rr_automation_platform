import { useState } from "react";
import { CheckmarkFilled, InProgress, Pending, Warning, OverflowMenuHorizontal, ArrowRight, Time, Renew } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { useRRs, type ServerRR } from "../../../hooks/useRRs";

// ─── Types ────────────────────────────────────────────────────────────────────
type PrivacyStatus  = "Pending Review" | "Approved" | "Rejected" | "Awaiting Privacy";
type TOPSStatus     = "Pending Review" | "BCR Issued" | "Deployed"  | "Approved" | "Awaiting";
type DeployStatus   = "Not Started"   | "Ready"      | "Running"   | "Deployed" | "Failed";
type RRType         = "Normal RR"     | "Hotfix RR"  | "Emergency" | "Minor RR";
type FilterKey      = "All" | "Pending Privacy" | "Pending TOPs" | "Approved" | "Rejected" | "Deployed" | "Emergency";

interface RR {
  id: string; displayId: string; name: string; type: RRType; owner: string; rrTeamMember: string; submitted: string;
  privacy: PrivacyStatus; tops: TOPSStatus; deploy: DeployStatus; stage: number;
}

// ─── Data ─────────────────────────────────────────────────────────────────────
const DATA: RR[] = [
  { id:"RR-2024-0892", name:"Customer Churn Score Pipeline — Schema Change",  type:"Normal RR",  owner:"Advait R.",  rrTeamMember:"Sarah Chen",  submitted:"11 Jun 09:14", privacy:"Pending Review",   tops:"Awaiting",       deploy:"Not Started", stage:2 },
  { id:"RR-2024-0887", name:"Engagement Event Aggregation — New Table",       type:"Normal RR",  owner:"Meera S.",   rrTeamMember:"Marcus J.",   submitted:"09 Jun 14:32", privacy:"Approved",         tops:"Pending Review", deploy:"Not Started", stage:3 },
  { id:"RR-2024-0881", name:"Revenue Forecast Model — Hotfix Deploy",         type:"Hotfix RR",  owner:"Priya K.",   rrTeamMember:"Priya K.",    submitted:"07 Jun 11:05", privacy:"Approved",         tops:"BCR Issued",     deploy:"Not Started", stage:3 },
  { id:"RR-2024-0874", name:"Segment Scoring Refresh — Scheduled Job",        type:"Normal RR",  owner:"Kiran D.",   rrTeamMember:"David L.",    submitted:"04 Jun 08:58", privacy:"Rejected",         tops:"Awaiting",       deploy:"Not Started", stage:2 },
  { id:"RR-2024-0869", name:"Transaction Signal Lookup — New Column",         type:"Normal RR",  owner:"Rohan M.",   rrTeamMember:"Sarah Chen",  submitted:"01 Jun 16:20", privacy:"Approved",         tops:"Deployed",       deploy:"Deployed",    stage:5 },
  { id:"RR-2024-0860", name:"ML Feature Store Backfill — Partition Change",   type:"Emergency",  owner:"Ananya V.",  rrTeamMember:"Marcus J.",   submitted:"28 May 10:45", privacy:"Approved",         tops:"Approved",       deploy:"Ready",       stage:4 },
  { id:"RR-2024-0855", name:"Risk Score Recalibration — Model Update",        type:"Minor RR",   owner:"Sanjay P.",  rrTeamMember:"Priya K.",    submitted:"26 May 14:00", privacy:"Approved",         tops:"Approved",       deploy:"Running",     stage:4 },
  { id:"RR-2024-0849", name:"Attribution Pipeline — UTM Enrichment",          type:"Normal RR",  owner:"Divya M.",   rrTeamMember:"David L.",    submitted:"22 May 09:30", privacy:"Approved",         tops:"Approved",       deploy:"Deployed",    stage:5 },
].map((r) => ({ ...r, displayId: r.id })) as RR[];

const STAGES = ["RR Submitted","Privacy Review","TOPS Review","Deployment","Completed"];

// ─── Badge configs ────────────────────────────────────────────────────────────
const typeCls: Record<RRType,string> = {
  "Normal RR": "bg-blue-900/30 text-blue-400",
  "Hotfix RR": "bg-orange-900/30 text-orange-400",
  "Emergency": "bg-red-500 text-white",
  "Minor RR":  "bg-purple-900/30 text-purple-400",
};
const privacyCls: Record<PrivacyStatus,string> = {
  "Pending Review":   "bg-yellow-900/30 text-yellow-400",
  "Approved":         "bg-green-900/30 text-green-400",
  "Rejected":         "bg-red-900/30 text-red-400",
  "Awaiting Privacy": "bg-neutral-800 text-neutral-500",
};
const topsCls: Record<TOPSStatus,string> = {
  "Pending Review": "bg-yellow-900/30 text-yellow-400",
  "BCR Issued":     "bg-purple-900/30 text-purple-400",
  "Deployed":       "bg-teal-900/30 text-teal-400",
  "Approved":       "bg-green-900/30 text-green-400",
  "Awaiting":       "bg-neutral-800 text-neutral-500",
};
const deployCls: Record<DeployStatus,string> = {
  "Not Started": "bg-neutral-800 text-neutral-500",
  "Ready":       "bg-blue-900/30 text-blue-400",
  "Running":     "bg-yellow-900/30 text-yellow-400",
  "Deployed":    "bg-green-900/30 text-green-400",
  "Failed":      "bg-red-900/30 text-red-400",
};

function Chip({ label, cls }: { label: string; cls: string }) {
  return <span className={`inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${font} ${cls}`}>{label}</span>;
}

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, accent }: { label: string; value: number|string; accent?: string }) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 flex flex-col gap-1.5 min-w-0">
      <span className={`text-[11px] text-neutral-500 ${font}`}>{label}</span>
      <span className={`text-2xl font-semibold ${fontSemi} ${accent ?? "text-neutral-50"}`}>{value}</span>
    </div>
  );
}

// ─── Workflow bar ─────────────────────────────────────────────────────────────
function WorkflowBar({ data }: { data: RR[] }) {
  const counts = [0,1,2,3,4,5].map(i => data.filter(r => r.stage === i).length);
  // map stages: 0=submitted,1=verification,2=privacy,3=tops,4=deployment,5=completed
  const stageCounts = [counts[0]+counts[1], counts[2], counts[3], counts[4], counts[5]];
  const max = Math.max(...stageCounts);

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4">
      <div className="flex items-center justify-between mb-3">
        <p className={`text-sm font-semibold text-neutral-50 ${fontSemi}`}>Release Workflow</p>
        <span className={`text-[11px] text-neutral-500 ${font}`}>avg · 2.4 days per stage</span>
      </div>
      <div className="flex items-stretch gap-0">
        {STAGES.map((stage, i) => {
          const count = stageCounts[i];
          const isBottleneck = count === max && count > 0;
          const isEmpty = count === 0;
          return (
            <div key={stage} className="flex items-center flex-1 min-w-0">
              <div className={`flex-1 rounded-lg px-3 py-2.5 text-center border transition-colors ${
                isBottleneck ? "bg-yellow-900/20 border-yellow-800" :
                !isEmpty     ? "bg-blue-900/10 border-blue-900/30" :
                               "bg-neutral-900 border-neutral-800"
              }`}>
                <p className={`text-[10px] truncate mb-1 ${font} ${isBottleneck ? "text-yellow-500" : isEmpty ? "text-neutral-600" : "text-neutral-400"}`}>{stage}</p>
                <p className={`text-lg font-semibold ${fontSemi} ${isBottleneck ? "text-yellow-400" : isEmpty ? "text-neutral-700" : "text-blue-400"}`}>{count}</p>
                {isBottleneck && <p className={`text-[9px] text-yellow-600 mt-0.5 ${font}`}>bottleneck</p>}
              </div>
              {i < STAGES.length - 1 && (
                <div className="w-6 flex items-center justify-center shrink-0 text-neutral-700">
                  <ArrowRight size={12} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Detail panel ─────────────────────────────────────────────────────────────
function DetailPanel({ rr, onClose }: { rr: RR; onClose: () => void }) {
  const timeline = [
    { label:"Submitted",     done: true,        time: rr.submitted,           actor: rr.owner },
    { label:"Privacy Review", done: rr.stage>=2, time: rr.stage>=2?"+1 day":"—", actor:"Privacy Team" },
    { label:"TOPS Review",   done: rr.stage>=3,  time: rr.stage>=3?"+2 days":"—", actor:"TOPS Team" },
    { label:"Deployment",    done: rr.stage>=4,  time: rr.stage>=4?"+3 days":"—", actor:"DevOps" },
    { label:"Completed",     done: rr.stage===5, time: rr.stage===5?"+3 days":"—", actor:"System" },
  ];

  return (
    <div className="w-64 shrink-0 border-l border-neutral-800 bg-neutral-900/50 flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-800 flex items-start justify-between">
        <div className="min-w-0 pr-2">
          <p className={`text-[11px] text-blue-400 ${font}`}>{rr.displayId}</p>
          <p className={`text-[12px] font-semibold text-neutral-50 mt-0.5 leading-snug ${fontSemi}`}>{rr.name}</p>
        </div>
        <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300 transition-colors shrink-0 mt-0.5">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {/* Meta grid */}
        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <div><p className={`text-neutral-600 mb-0.5 ${font}`}>Owner</p><p className={`text-neutral-300 ${font}`}>{rr.owner}</p></div>
          <div><p className={`text-neutral-600 mb-0.5 ${font}`}>Type</p><Chip label={rr.type} cls={typeCls[rr.type]} /></div>
          <div><p className={`text-neutral-600 mb-0.5 ${font}`}>RR Team Member</p><p className={`text-neutral-400 ${font}`}>{rr.rrTeamMember}</p></div>
          <div><p className={`text-neutral-600 mb-0.5 ${font}`}>Submitted</p><p className={`text-neutral-400 ${font}`}>{rr.submitted}</p></div>
        </div>

        {/* Approvals */}
        <div>
          <p className={`text-[10px] uppercase tracking-widest text-neutral-600 mb-2 ${font}`}>Approvals</p>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between"><span className={`text-[11px] text-neutral-500 ${font}`}>Privacy Gate</span><Chip label={rr.privacy} cls={privacyCls[rr.privacy]} /></div>
            <div className="flex items-center justify-between"><span className={`text-[11px] text-neutral-500 ${font}`}>TOPS</span><Chip label={rr.tops} cls={topsCls[rr.tops]} /></div>
            <div className="flex items-center justify-between"><span className={`text-[11px] text-neutral-500 ${font}`}>Deployment</span><Chip label={rr.deploy} cls={deployCls[rr.deploy]} /></div>
          </div>
        </div>

        {/* Timeline */}
        <div>
          <p className={`text-[10px] uppercase tracking-widest text-neutral-600 mb-2 ${font}`}>Timeline</p>
          {timeline.map((step, i) => (
            <div key={step.label} className="flex gap-2.5">
              <div className="flex flex-col items-center">
                <div className={`w-2.5 h-2.5 rounded-full mt-0.5 shrink-0 border ${step.done?"bg-blue-600 border-blue-600":"bg-neutral-900 border-neutral-700"}`} />
                {i < timeline.length-1 && <div className={`w-px flex-1 min-h-[16px] my-0.5 ${step.done?"bg-blue-900":"bg-neutral-800"}`} />}
              </div>
              <div className="pb-3 flex-1">
                <p className={`text-[11px] font-medium ${step.done?"text-neutral-200":"text-neutral-600"} ${font}`}>{step.label}</p>
                <p className={`text-[10px] text-neutral-600 ${font}`}>{step.time} · {step.actor}</p>
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
function serverToRR(r: ServerRR): RR {
  const stageMap = Object.fromEntries(r.stages.map((s) => [s.stage_id, s.status]));
  const privacyApproved = stageMap["privacy"] === "approved";
  const topsApproved    = stageMap["tops"]    === "approved";
  const privacy: PrivacyStatus  = privacyApproved ? "Approved" : stageMap["privacy"] === "revise" ? "Rejected" : "Pending Review";
  const tops: TOPSStatus        = topsApproved    ? "Approved" : stageMap["tops"]    === "revise" ? "Awaiting" : "Pending Review";
  const deploy: DeployStatus    = r.status === "Completed" ? "Deployed" : "Not Started";
  const stage = privacyApproved && topsApproved && deploy === "Deployed" ? 5
    : privacyApproved && topsApproved ? 4
    : privacyApproved ? 3 : 2;
  return {
    id: r.id,
    displayId: r.display_id ?? r.id,
    name: r.title,
    type: (r.type as RRType) || "Normal RR",
    owner: r.created_by_name ?? r.created_by ?? "",
    rrTeamMember: r.rr_team_member ?? "",
    submitted: r.created_date,
    privacy, tops, deploy, stage,
  };
}

export function ReleasePipelinePage({ onRRClick }: { onRRClick?: (id: string) => void }) {
  const [filter, setFilter]     = useState<FilterKey>("All");
  const [selected, setSelected] = useState<RR|null>(null);
  const [page, setPage]         = useState(1);
  const PER = 6;
  const { data: serverRRs } = useRRs();
  const allData: RR[] = serverRRs ? serverRRs.map(serverToRR) : DATA;

  const FILTERS: FilterKey[] = ["All","Pending Privacy","Pending TOPs","Approved","Rejected","Deployed","Emergency"];

  const filtered = allData.filter(r => {
    if (filter==="All")             return true;
    if (filter==="Pending Privacy") return r.privacy==="Pending Review";
    if (filter==="Pending TOPs")    return r.tops==="Pending Review";
    if (filter==="Approved")        return r.privacy==="Approved" && r.tops==="Approved";
    if (filter==="Rejected")        return r.privacy==="Rejected";
    if (filter==="Deployed")        return r.deploy==="Deployed";
    if (filter==="Emergency")       return r.type==="Emergency";
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length/PER));
  const rows = filtered.slice((page-1)*PER, page*PER);

  const stats = {
    total:   DATA.length,
    pending: DATA.filter(r=>r.privacy==="Pending Review"||r.tops==="Pending Review").length,
    inProg:  DATA.filter(r=>r.stage>0 && r.stage<5).length,
    deployed:DATA.filter(r=>r.deploy==="Deployed").length,
    ready:   DATA.filter(r=>r.deploy==="Ready").length,
  };

  return (
    <div className="flex-1 flex h-full overflow-hidden bg-[#000000]">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-8 py-8">

          {/* Header */}
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>Release Pipeline Queue</h1>
              <p className={`text-neutral-500 text-sm ${font}`}>Monitor approvals · track stages · manage deployments</p>
            </div>
            <button className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 ${font}`}>
              <Renew size={14}/> Refresh
            </button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-5 gap-3 mb-5">
            <StatCard label="Total Releases"    value={stats.total} />
            <StatCard label="Pending Review"    value={stats.pending}  accent="text-yellow-400" />
            <StatCard label="In Progress"       value={stats.inProg}   accent="text-blue-400" />
            <StatCard label="Ready to Deploy"   value={stats.ready}    accent="text-green-400" />
            <StatCard label="Deployed"          value={stats.deployed} accent="text-teal-400" />
          </div>

          {/* Workflow bar */}
          <div className="mb-5"><WorkflowBar data={DATA} /></div>

          {/* Filters */}
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            {FILTERS.map(f=>(
              <button
                key={f}
                onClick={()=>{setFilter(f);setPage(1);setSelected(null);}}
                className={`px-3 py-1.5 rounded-full text-[12px] border transition-colors ${font} ${
                  filter===f
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600 hover:text-neutral-200"
                }`}
              >
                {f}{f==="All"?` (${DATA.length})`:""}
              </button>
            ))}
          </div>

          {/* Table */}
          <div className="border border-neutral-800 rounded-xl overflow-hidden">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-900">
                  {["RR Number / Name","Type","Owner","RR Team Member","Submitted","Privacy","TOPS","Deploy"].map(h=>(
                    <th key={h} className={`px-3 py-3 text-left text-[11px] text-neutral-500 font-medium whitespace-nowrap ${font}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r=>{
                  const sel = selected?.id===r.id;
                  return (
                    <tr
                      key={r.id}
                      onClick={()=>setSelected(sel?null:r)}
                      className={`border-b border-neutral-800 last:border-0 cursor-pointer transition-colors ${
                        sel ? "bg-blue-900/20 border-blue-900/40" : "hover:bg-neutral-900/60"
                      }`}
                    >
                      <td className="px-3 py-3">
                        <button
                          onClick={(e) => { e.stopPropagation(); onRRClick?.(r.id); }}
                          className={`text-blue-400 font-medium hover:underline ${font}`}
                        >{r.displayId}</button>
                        <p className={`text-neutral-400 text-[11px] mt-0.5 max-w-[180px] truncate ${font}`}>{r.name}</p>
                      </td>
                      <td className="px-3 py-3"><Chip label={r.type} cls={typeCls[r.type]} /></td>
                      <td className={`px-3 py-3 text-neutral-400 whitespace-nowrap ${font}`}>{r.owner}</td>
                      <td className={`px-3 py-3 text-neutral-400 whitespace-nowrap ${font}`}>{r.rrTeamMember}</td>
                      <td className={`px-3 py-3 text-neutral-500 whitespace-nowrap ${font}`}>{r.submitted}</td>
                      <td className="px-3 py-3"><Chip label={r.privacy} cls={privacyCls[r.privacy]} /></td>
                      <td className="px-3 py-3"><Chip label={r.tops}    cls={topsCls[r.tops]} /></td>
                      <td className="px-3 py-3"><Chip label={r.deploy}  cls={deployCls[r.deploy]} /></td>
                    </tr>
                  );
                })}
                {rows.length===0 && (
                  <tr><td colSpan={8} className={`px-4 py-10 text-center text-neutral-600 ${font}`}>No items match this filter.</td></tr>
                )}
              </tbody>
            </table>

            {/* Pagination */}
            <div className="px-4 py-2.5 border-t border-neutral-800 bg-neutral-900/40 flex items-center justify-between">
              <span className={`text-[11px] text-neutral-600 ${font}`}>
                Showing {Math.min((page-1)*PER+1,filtered.length)}–{Math.min(page*PER,filtered.length)} of {filtered.length} tasks
              </span>
              <div className="flex items-center gap-2">
                <button disabled={page===1} onClick={()=>setPage(p=>p-1)}
                  className={`px-2.5 py-1 rounded-lg border border-neutral-800 text-[11px] text-neutral-500 hover:text-neutral-200 hover:border-neutral-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${font}`}>
                  ← Prev
                </button>
                <span className={`text-[11px] text-neutral-500 px-1 ${font}`}>{page} / {totalPages}</span>
                <button disabled={page===totalPages} onClick={()=>setPage(p=>p+1)}
                  className={`px-2.5 py-1 rounded-lg border border-neutral-800 text-[11px] text-neutral-500 hover:text-neutral-200 hover:border-neutral-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${font}`}>
                  Next →
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Detail panel */}
      {selected && <DetailPanel rr={selected} onClose={()=>setSelected(null)} />}
    </div>
  );
}
