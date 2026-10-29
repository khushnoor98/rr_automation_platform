import { font, inputClass } from "../../styles/tokens";

// Single-choice buttons (Yes / No, cluster sizes). The value is the chosen option's text.
export function ChoiceButtons({
  options, value, onChange, readOnly,
}: { options: readonly string[]; value?: string; onChange?: (v: string) => void; readOnly?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          disabled={readOnly}
          onClick={() => onChange?.(opt)}
          className={`px-4 py-1.5 rounded-lg text-xs border transition-colors ${font} ${
            value === opt
              ? "bg-blue-600 border-blue-600 text-white"
              : "bg-neutral-900 border-neutral-800 text-neutral-400 hover:border-neutral-600"
          } ${readOnly ? "cursor-default" : ""}`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

// One-line text input; reads its starting value once (like TextArea), the form remounts it with saved data.
export function ShortInput({
  placeholder, defaultValue, readOnly, onChange,
}: { placeholder?: string; defaultValue?: string; readOnly?: boolean; onChange?: (v: string) => void }) {
  return (
    <input
      type="text"
      className={`${inputClass} ${font}`}
      placeholder={placeholder}
      defaultValue={defaultValue ?? ""}
      readOnly={readOnly}
      onChange={(e) => onChange?.(e.target.value)}
    />
  );
}
