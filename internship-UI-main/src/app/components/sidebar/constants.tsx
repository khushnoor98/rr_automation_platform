import React from "react";
import { Code, UserAdmin, Terminal, Locked, Building, Flag, IbmSecurity, DataBase } from "@carbon/icons-react";
import type { UserRole } from "./types";

export const SOFT_SPRING_EASING = "cubic-bezier(0.25, 1.1, 0.4, 1)";

export const ROLE_OPTIONS: {
  value: UserRole;
  label: string;
  sub: string;
  icon: React.ReactNode;
}[] = [
  { value: "developer",  label: "Developer",          sub: "Dev tasks, user story, source approvals",    icon: <Code size={14} /> },
  { value: "pdm",        label: "PDM",               sub: "Business, policy, retention approvals",      icon: <Flag size={14} /> },
  { value: "rr-manager", label: "RR Manager",        sub: "Team manager + Release pipeline", icon: <UserAdmin size={14} /> },
  { value: "rr-team",    label: "RR Team",           sub: "RR form, document & data entry",  icon: <Terminal size={14} /> },
  { value: "privacy",    label: "Privacy Team",      sub: "RR document review & privacy sign-off", icon: <Locked size={14} /> },
  { value: "tops",       label: "TOPs Team",         sub: "RR document review & TOPs sign-off",   icon: <Building size={14} /> },
  { value: "data-engineer", label: "Data Engineer",   sub: "Post-deployment entity linking",             icon: <DataBase size={14} /> },
  { value: "admin",     label: "Super Admin",       sub: "System-wide oversight & approval overrides", icon: <IbmSecurity size={14} /> },
];
