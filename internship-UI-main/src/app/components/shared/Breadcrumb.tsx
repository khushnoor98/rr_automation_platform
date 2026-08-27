import { ChevronRight, Notification } from "@carbon/icons-react";
import type { BreadcrumbItem } from "../sidebar/types";
import { font } from "../../styles/tokens";

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  onNotificationsClick?: () => void;
  unreadCount?: number;
}

export function Breadcrumb({ items, onNotificationsClick, unreadCount = 0 }: BreadcrumbProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={`flex items-center justify-between px-6 py-3 border-b border-neutral-900 ${font}`}
    >
      <div className="flex items-center gap-1">
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && (
                <ChevronRight size={12} className="text-neutral-700 flex-shrink-0" />
              )}
              <span className={isLast ? "text-[12px] text-neutral-200" : "text-[12px] text-neutral-500"}>
                {item.label}
              </span>
            </span>
          );
        })}
      </div>

      <button
        onClick={onNotificationsClick}
        title="Notifications"
        className="relative p-2 rounded-lg text-neutral-500 hover:text-neutral-200 hover:bg-neutral-900 transition-colors"
      >
        <Notification size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] rounded-full bg-blue-600 text-white text-[9px] flex items-center justify-center font-semibold px-1 leading-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>
    </nav>
  );
}
