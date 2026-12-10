"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Camera,
  CheckCircle2,
  Compass,
  FileSearch,
  FolderSearch,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  PackageCheck,
  PlusCircle,
  Radar,
  Settings,
  Shield,
  Sparkles,
  User,
  Users,
  Video,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { UserProfile } from "@/types/domain";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  matchPrefix?: string[];
}

const USER_PRIMARY_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/report-lost", label: "Report Lost", icon: PlusCircle },
  { href: "/report-found", label: "Report Found", icon: PackageCheck },
  {
    href: "/my-lost-reports",
    label: "My Reports",
    icon: FolderSearch,
    matchPrefix: ["/my-lost-reports", "/my-found-reports"],
  },
  { href: "/matches", label: "Matches", icon: Sparkles },
  { href: "/notifications", label: "Notifications", icon: Bell },
];

const USER_BOTTOM_NAV: NavItem[] = [
  { href: "/settings", label: "Profile", icon: User },
  { href: "/recovery", label: "Settings", icon: Settings, matchPrefix: ["/recovery"] },
  { href: "/how-it-works", label: "Help", icon: HelpCircle },
];

const STAFF_PRIMARY_NAV: NavItem[] = [
  { href: "/staff", label: "Dashboard", icon: LayoutDashboard },
  { href: "/staff/cases", label: "All Cases", icon: FileSearch },
  { href: "/staff/candidates", label: "Match Review", icon: Compass },
  {
    href: "/staff/recovery",
    label: "Recovery Desk",
    icon: CheckCircle2,
    matchPrefix: ["/staff/recovery", "/staff/verification", "/staff/audit", "/staff/agents"],
  },
  {
    href: "/staff/footage",
    label: "Camera Search",
    icon: Camera,
    matchPrefix: ["/staff/footage", "/staff/cameras", "/trail-map"],
  },
];

const STAFF_BOTTOM_NAV: NavItem[] = [
  { href: "/settings", label: "Profile", icon: User },
  { href: "/staff/verification", label: "Settings", icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin/users", label: "Users & Roles", icon: Users },
  { href: "/admin/institution", label: "Institution", icon: Shield },
  { href: "/admin/camera-access", label: "Camera Access", icon: Video },
  { href: "/admin/system-health", label: "System Health", icon: Activity },
  { href: "/admin/evaluation", label: "Evaluation", icon: FolderSearch },
];

export function Sidebar({
  user,
  onNavigate,
  onSignOut,
}: {
  user: UserProfile;
  onNavigate?: () => void;
  onSignOut: () => void;
}) {
  const pathname = usePathname();
  const isStaff = user.role === "STAFF" || user.role === "ADMIN";
  const isAdmin = user.role === "ADMIN";

  const primaryNav = isStaff ? STAFF_PRIMARY_NAV : USER_PRIMARY_NAV;
  const bottomNav = isStaff ? STAFF_BOTTOM_NAV : USER_BOTTOM_NAV;

  const isActive = (item: NavItem) => {
    if (pathname === item.href) return true;
    if (item.matchPrefix?.some((p) => pathname.startsWith(p))) return true;
    if (
      item.href !== "/dashboard" &&
      item.href !== "/staff" &&
      item.href !== "/settings" &&
      pathname.startsWith(item.href)
    ) {
      return true;
    }
    return false;
  };

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item);
    return (
      <Link
        key={`${item.label}-${item.href}`}
        href={item.href}
        onClick={onNavigate}
        className={cn(
          "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200",
          active
            ? "bg-[#168B8D] text-white shadow-sm shadow-[#168B8D]/25"
            : "text-[#4A635D] hover:bg-white/65 hover:text-[#213D37]"
        )}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col justify-between px-4 py-6">
      <div className="space-y-6">
        {/* Branding */}
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578] rounded-xl"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#168B8D] text-white shadow-sm shadow-[#168B8D]/25">
            <Radar className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <span className="block font-[family-name:var(--font-display)] text-base font-bold tracking-tight text-[#213D37]">
              RETRACE
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#087578]">
              {isStaff ? `${user.role} Workspace` : "Object Recovery"}
            </span>
          </div>
        </Link>

        {/* Primary Role Navigation */}
        <nav aria-label="Primary workspace navigation" className="space-y-1.5">
          {primaryNav.map(renderItem)}
        </nav>

        {/* Separate Admin Section (strictly ADMIN only) */}
        {isAdmin && (
          <div className="space-y-1.5 border-t border-[#168B8D]/15 pt-4">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[#657C76]">
              Administration
            </p>
            <nav aria-label="Administration navigation" className="space-y-1">
              {ADMIN_NAV.map(renderItem)}
            </nav>
          </div>
        )}
      </div>

      {/* Bottom Utility Navigation */}
      <div className="space-y-1.5 border-t border-[#168B8D]/15 pt-4">
        <nav aria-label="Account navigation" className="space-y-1">
          {bottomNav.map(renderItem)}
        </nav>
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#546D67] transition-colors hover:bg-rose-50 hover:text-rose-800 cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
