import { useState, useRef, useEffect } from "react";
import { User, Checkmark, Logout } from "@carbon/icons-react";
import { ROLE_OPTIONS, SOFT_SPRING_EASING } from "./constants";
import type { UserRole } from "./types";

interface RolePickerProps {
  role: UserRole;
  onSelect: (r: UserRole) => void;
  /** Signs out and goes back to the login page. */
  onSignOut?: () => void;
}

export function RolePicker({ role, onSelect, onSignOut }: RolePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const current = ROLE_OPTIONS.find((o) => o.value === role);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title={current ? current.label : "Select role"}
        className={`relative size-8 rounded-full flex items-center justify-center transition-colors duration-300 ${
          role ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
        }`}
        style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
      >
        {current ? current.icon : <User size={14} />}
        {!role && (
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-yellow-400" />
        )}
      </button>

      {open && (
        <div
          className="absolute bottom-0 left-12 w-64 bg-neutral-950 border border-neutral-800 rounded-xl shadow-2xl overflow-hidden z-50"
          style={{ minWidth: 240 }}
        >
          <div className="px-4 py-3 border-b border-neutral-800">
            <p className="text-neutral-50 text-sm font-['Lexend:SemiBold',_sans-serif] font-semibold">Your role</p>
            <p className="text-neutral-600 text-[11px] font-['Lexend:Regular',_sans-serif] mt-0.5">
              Select to personalise your view
            </p>
          </div>
          <div className="flex flex-col py-1.5">
            {ROLE_OPTIONS.map((opt) => {
              const isComingSoon = false;
              const isSelected = role === opt.value;
              return (
                <button
                  key={opt.value!}
                  disabled={isComingSoon}
                  onClick={() => {
                    if (!isComingSoon) {
                      onSelect(opt.value);
                      setOpen(false);
                    }
                  }}
                  className={`flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                    isComingSoon
                      ? "opacity-40 cursor-not-allowed"
                      : isSelected
                      ? "bg-blue-950/40"
                      : "hover:bg-neutral-800/60 cursor-pointer"
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400"
                    }`}
                  >
                    {opt.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-neutral-100 text-[13px] font-['Lexend:Regular',_sans-serif] leading-tight">
                      {opt.label}
                    </p>
                    <p className="text-neutral-600 text-[11px] font-['Lexend:Regular',_sans-serif] mt-0.5">
                      {opt.sub}
                    </p>
                  </div>
                  {isSelected && <Checkmark size={14} className="text-blue-400 shrink-0" />}
                </button>
              );
            })}
          </div>
          {onSignOut && (
            <button
              onClick={() => { setOpen(false); onSignOut(); }}
              className="w-full flex items-center gap-3 px-4 py-3 border-t border-neutral-800 text-left text-neutral-300 hover:bg-neutral-800/60 hover:text-red-300 transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-neutral-800 text-neutral-400"><Logout size={14} /></div>
              <p className="text-[13px] font-['Lexend:Regular',_sans-serif] leading-tight">Sign out</p>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
