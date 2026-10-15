import { useState } from "react";
import { CheckmarkFilled, Edit } from "@carbon/icons-react";
import { inputClass } from "../../styles/tokens";
import type { DraftCard as DraftCardType, DraftField, RRSection } from "../../../lib/agentTypes";

interface DraftCardProps {
  card: DraftCardType;
  index: number;
  onAccept: (section: RRSection) => void;
  onEdit: (section: RRSection, key: string, value: string) => void;
}

export function DraftCard({ card, index, onAccept, onEdit }: DraftCardProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});

  function commitEdit(field: DraftField) {
    const val = editValues[field.key] ?? field.value;
    onEdit(card.section, field.key, val);
    setEditingKey(null);
  }

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 mb-3">
      {/* Header */}
      <div className="flex items-center gap-2.5 mb-3">
        <span className="w-6 h-6 rounded-full bg-neutral-800 text-neutral-400 text-[11px] flex items-center justify-center shrink-0 font-['Lexend:SemiBold',_sans-serif]">
          {String(index).padStart(2, "0")}
        </span>
        <span className="text-neutral-200 text-sm font-['Lexend:SemiBold',_sans-serif] flex-1">
          {card.title}
        </span>
        {card.confidence === "high" ? (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-900/40 text-green-400 border border-green-800/40">
            High
          </span>
        ) : (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-400 border border-amber-800/40">
            Check
          </span>
        )}
      </div>

      {/* Fields */}
      <div className="space-y-2 mb-4">
        {card.fields.map(field => (
          <div key={field.key} className="flex items-start gap-3">
            <span className="text-neutral-500 text-xs w-36 shrink-0 pt-0.5 font-['Lexend:Regular',_sans-serif]">
              {field.label}
            </span>
            {editingKey === field.key ? (
              <input
                className={`${inputClass} flex-1 py-1 text-xs`}
                value={editValues[field.key] ?? field.value}
                autoFocus
                onChange={e => setEditValues(v => ({ ...v, [field.key]: e.target.value }))}
                onBlur={() => commitEdit(field)}
                onKeyDown={e => e.key === "Enter" && commitEdit(field)}
              />
            ) : (
              <button
                className="group text-neutral-200 text-xs flex-1 flex items-center gap-1.5 text-left hover:text-neutral-100 transition-colors font-['Lexend:Regular',_sans-serif] disabled:cursor-default"
                onClick={() => !card.accepted && setEditingKey(field.key)}
                disabled={card.accepted}
                title={card.accepted ? undefined : "Click to edit"}
              >
                <span className="flex-1">{editValues[field.key] ?? field.value}</span>
                {!card.accepted && (
                  <Edit
                    size={14}
                    className="shrink-0 text-neutral-600 group-hover:text-neutral-300 transition-colors"
                  />
                )}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="flex justify-end">
        {card.accepted ? (
          <span className="flex items-center gap-1.5 text-xs text-green-400/80 font-['Lexend:Regular',_sans-serif]">
            <CheckmarkFilled size={14} />
            Accepted
          </span>
        ) : (
          <button
            onClick={() => onAccept(card.section)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-blue-600 hover:bg-blue-500 text-white transition-colors font-['Lexend:Regular',_sans-serif]"
          >
            <CheckmarkFilled size={12} />
            Accept
          </button>
        )}
      </div>
    </div>
  );
}
