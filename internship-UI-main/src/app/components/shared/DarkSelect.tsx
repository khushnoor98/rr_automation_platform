import { useState, useRef, useEffect } from "react";
import { ChevronDown, Checkmark } from "@carbon/icons-react";
import { font } from "../../styles/tokens";

export interface SelectOption { value: string; label: string; }

export function DarkSelect({
  value,
  onChange,
  options,
  placeholder,
  readOnly,
}: {
  value: string;
  onChange: (val: string) => void;
  options: SelectOption[];
  placeholder?: string;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative w-full ${readOnly ? "pointer-events-none opacity-70" : ""}`}>
      <button
        type="button"
        onClick={() => !readOnly && setOpen((v) => !v)}
        className={`w-full flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm ${font} transition-colors ${readOnly ? "" : "hover:border-neutral-600 focus:outline-none focus:border-neutral-600"}`}
      >
        <span className={selected ? "text-neutral-50" : "text-neutral-600"}>
          {selected ? selected.label : (placeholder ?? "Select...")}
        </span>
        <ChevronDown size={14} className={`text-neutral-400 transition-transform duration-200 shrink-0 ml-2 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-neutral-900 border border-neutral-800 rounded-lg shadow-xl overflow-hidden">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => { onChange(opt.value); setOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm ${font} text-neutral-200 hover:bg-neutral-800 transition-colors text-left`}
            >
              <span>{opt.label}</span>
              {value === opt.value && <Checkmark size={14} className="text-blue-400 shrink-0 ml-2" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
