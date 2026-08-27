import { useState } from "react";
import { ChevronLeft, InProgress } from "@carbon/icons-react";
import { SOFT_SPRING_EASING } from "./constants";
import { MenuSectionGroup } from "./MenuItems";
import { getSidebarContent } from "./sidebarConfig";
import type { UserRole, RRType, PageKey } from "./types";

// ── Search bar ────────────────────────────────────────────────────────────────

function SearchContainer({ isCollapsed = false }: { isCollapsed?: boolean }) {
  const [searchValue, setSearchValue] = useState("");

  return (
    <div
      className={`relative shrink-0 transition-all duration-500 ${
        isCollapsed ? "w-full flex justify-center" : "w-full"
      }`}
      style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
    >
      <div
        className={`bg-[#000000] h-10 relative rounded-lg flex items-center transition-all duration-500 ${
          isCollapsed ? "w-10 min-w-10 justify-center" : "w-full"
        }`}
        style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
      >
        <div
          className={`flex items-center justify-center shrink-0 transition-all duration-500 ${
            isCollapsed ? "p-1" : "px-1"
          }`}
          style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
        >
          <div className="size-8 flex items-center justify-center">
            {/* Search icon imported inline to keep this file self-contained */}
            <svg viewBox="0 0 16 16" className="size-4 text-neutral-50" fill="currentColor">
              <path d="M15.5 14.5l-4.3-4.3A6 6 0 1 0 10 11.2l4.3 4.3 1.2-1zm-9.5 0A4.5 4.5 0 1 1 10.5 6 4.5 4.5 0 0 1 6 14.5z" />
            </svg>
          </div>
        </div>
        <div
          className={`flex-1 min-h-px min-w-px relative transition-opacity duration-500 overflow-hidden ${
            isCollapsed ? "opacity-0 w-0" : "opacity-100"
          }`}
          style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
        >
          <div className="flex flex-col justify-center relative size-full">
            <div className="box-border flex flex-col gap-2 items-start justify-center pl-0 pr-2 py-1 relative w-full">
              <input
                type="text"
                placeholder="Search tasks, projects..."
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                className="w-full bg-transparent border-none outline-none font-['Lexend:Regular',_sans-serif] font-normal text-[14px] text-neutral-50 placeholder:text-neutral-400 leading-[20px]"
                tabIndex={isCollapsed ? -1 : 0}
              />
            </div>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="absolute border border-neutral-800 border-solid inset-0 pointer-events-none rounded-lg"
        />
      </div>
    </div>
  );
}

// ── Collapse toggle title bar ─────────────────────────────────────────────────

function SectionTitle({
  title,
  onToggleCollapse,
  isCollapsed,
}: {
  title: string;
  onToggleCollapse: () => void;
  isCollapsed: boolean;
}) {
  if (isCollapsed) {
    return (
      <div className="relative shrink-0 w-full flex justify-center transition-all duration-500" style={{ transitionTimingFunction: SOFT_SPRING_EASING }}>
        <button
          onClick={onToggleCollapse}
          className="flex flex-row items-center justify-center rounded-lg shrink-0 cursor-pointer transition-all duration-500 hover:bg-neutral-900 text-neutral-400 hover:text-neutral-300 size-10 min-w-10"
          style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
        >
          <ChevronLeft
            size={16}
            className="transition-transform duration-500"
            style={{ transitionTimingFunction: SOFT_SPRING_EASING, transform: "rotate(180deg)" }}
          />
        </button>
      </div>
    );
  }

  return (
    <div className="relative shrink-0 w-full overflow-hidden transition-all duration-500" style={{ transitionTimingFunction: SOFT_SPRING_EASING }}>
      <div className="flex flex-row items-center justify-between relative size-full">
        <div className="box-border flex flex-row items-center justify-start relative h-10 overflow-hidden transition-opacity opacity-100 duration-500" style={{ transitionTimingFunction: SOFT_SPRING_EASING }}>
          <div className="box-border flex flex-col gap-2 items-start justify-center px-2 py-1 relative shrink-0">
            <div className="font-['Lexend:SemiBold',_sans-serif] font-semibold leading-[0] relative shrink-0 text-[18px] text-left text-neutral-50 text-nowrap">
              <p className="block leading-[27px] whitespace-pre">{title}</p>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-center pr-1">
          <button
            onClick={onToggleCollapse}
            className="flex flex-row items-center justify-center rounded-lg shrink-0 cursor-pointer transition-all duration-500 hover:bg-neutral-900 text-neutral-400 hover:text-neutral-300 size-10 min-w-10"
            style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
          >
            <ChevronLeft size={16} className="transition-transform duration-500" style={{ transitionTimingFunction: SOFT_SPRING_EASING }} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

interface DetailSidebarProps {
  activeSection: string;
  onNavigate?: (page: PageKey) => void;
  role: UserRole;
  rrType: RRType;
}

export function DetailSidebar({ activeSection, onNavigate, role, rrType }: DetailSidebarProps) {
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState(false);
  const content = getSidebarContent(activeSection, role, rrType);

  const toggleExpanded = (itemKey: string) => {
    const next = new Set(expandedItems);
    if (next.has(itemKey)) next.delete(itemKey);
    else next.add(itemKey);
    setExpandedItems(next);
  };

  return (
    <div
      className={`bg-[#000000] box-border flex flex-col gap-4 h-full items-start justify-start overflow-visible p-4 relative shrink-0 transition-all duration-500 border-r border-neutral-800 ${
        isCollapsed ? "w-16 min-w-16 !px-0 justify-center" : "w-80"
      }`}
      style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
      data-name="Detail Sidebar"
    >
      <SectionTitle
        title={content.title}
        onToggleCollapse={() => setIsCollapsed((v) => !v)}
        isCollapsed={isCollapsed}
      />

      {activeSection !== "tasks" ? (
        <SearchContainer isCollapsed={isCollapsed} />
      ) : role !== "developer" && role !== "pdm" && role !== "rr-team" && role !== "rr-manager" && role !== "privacy" && role !== "tops" ? (
        <div className={`shrink-0 transition-all duration-500 ${isCollapsed ? "flex justify-center w-full" : "w-full"}`}>
          {isCollapsed ? (
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#fef08a" }}>
              <InProgress size={14} style={{ color: "#854d0e" }} />
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium" style={{ backgroundColor: "#fef9c3", color: "#854d0e" }}>
              <InProgress size={14} />
              In Progress
            </div>
          )}
        </div>
      ) : null}

      <div
        className={`basis-0 box-border flex flex-col grow min-h-px min-w-10 p-0 relative shrink-0 w-full overflow-y-auto transition-all duration-500 ${
          isCollapsed ? "gap-2 items-center justify-start" : "gap-4 items-start justify-start"
        }`}
        style={{ transitionTimingFunction: SOFT_SPRING_EASING }}
      >
        {content.sections.map((section, index) => (
          <div key={`${activeSection}-${index}`} className="w-full flex flex-col gap-4">
            <MenuSectionGroup
              section={section}
              expandedItems={expandedItems}
              onToggleExpanded={toggleExpanded}
              isCollapsed={isCollapsed}
              onNavigate={onNavigate}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
