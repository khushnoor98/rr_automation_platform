import { TrashCan, AddLarge } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

// Developer / Lead / PDM team editor (1 to 2 people each, per RR_PROCESS_MAP fields 10-12).
// Lives on the RR Form because the release-form check requires one of each — it used to be
// editable only on the Dashboard, so a form could fail its check on a field it never showed.

function Panel({
  title, members, onUpdate, readOnly, placeholder,
}: { title: string; members: string[]; onUpdate: (m: string[]) => void; readOnly?: boolean; placeholder: string }) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className={`text-sm text-neutral-50 ${fontSemi}`}>{title}<span className="text-blue-500 ml-0.5">*</span></span>
        <span className={`text-[11px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 ${font}`}>{members.filter((m) => m.trim()).length} / 2</span>
      </div>
      <div className="flex flex-col gap-2">
        {members.map((email, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="email"
              value={email}
              readOnly={readOnly}
              placeholder={placeholder}
              onChange={readOnly ? undefined : (e) => { const next = [...members]; next[i] = e.target.value; onUpdate(next); }}
              className={`flex-1 min-w-0 bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none transition-colors ${font} ${readOnly ? "cursor-default" : "focus:border-neutral-500"}`}
            />
            {!readOnly && members.length > 1 && (
              <button type="button" onClick={() => onUpdate(members.filter((_, j) => j !== i))} className="shrink-0 text-neutral-600 hover:text-red-400 transition-colors p-1">
                <TrashCan size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!readOnly && members.length < 2 && (
        <button type="button" onClick={() => onUpdate([...members, ""])} className={`flex items-center gap-1.5 mt-2.5 text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors ${font}`}>
          <AddLarge size={11} /> Add member
        </button>
      )}
    </div>
  );
}

export function TeamMembersEditor({
  developers, leads, pdms, onChange, readOnly,
}: {
  developers: string[]; leads: string[]; pdms: string[];
  onChange: (next: { developers: string[]; leads: string[]; pdms: string[] }) => void;
  readOnly?: boolean;
}) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <Panel title="Developer Team" placeholder="developer@rrportal.demo" members={developers} readOnly={readOnly} onUpdate={(m) => onChange({ developers: m, leads, pdms })} />
      <Panel title="Lead Team" placeholder="lead@company.com" members={leads} readOnly={readOnly} onUpdate={(m) => onChange({ developers, leads: m, pdms })} />
      <Panel title="PDM Team" placeholder="pdm@rrportal.demo" members={pdms} readOnly={readOnly} onUpdate={(m) => onChange({ developers, leads, pdms: m })} />
    </div>
  );
}
