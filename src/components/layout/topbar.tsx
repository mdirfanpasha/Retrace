"use client";

import Link from "next/link";
import { Bell, Menu, Search } from "lucide-react";
import type { UserProfile } from "@/types/domain";

export function Topbar({
  user,
  title,
  subtitle,
  welcomeHeading = false,
  onOpenMobileMenu,
}: {
  user: UserProfile;
  title: string;
  subtitle?: string;
  welcomeHeading?: boolean;
  onOpenMobileMenu: () => void;
}) {
  const initials = user.displayName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation sidebar"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/80 text-[#213D37] shadow-xs hover:bg-white lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          {welcomeHeading ? (
            <p className="text-xs font-medium text-[#546D67]">
              Welcome back, {user.displayName} 👋
            </p>
          ) : (
            subtitle && <p className="truncate text-xs font-medium text-[#087578]">{subtitle}</p>
          )}
          <h1 className="truncate text-2xl font-bold tracking-tight text-[#213D37] sm:text-[28px]">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <Link
          href="/matches"
          aria-label="Search matches"
          title="Search matches"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/80 text-[#334B46] shadow-xs transition-colors hover:bg-white hover:text-[#087578]"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </Link>

        <Link
          href="/notifications"
          aria-label="View notifications"
          title="Notifications"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/80 text-[#334B46] shadow-xs transition-colors hover:bg-white hover:text-[#087578]"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </Link>

        <Link
          href="/settings"
          className="flex items-center gap-2.5 rounded-full bg-white/80 py-1.5 pl-1.5 pr-3.5 shadow-xs transition-colors hover:bg-white"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#168B8D] text-xs font-bold text-white">
            {initials || "U"}
          </span>
          <span className="hidden sm:inline text-xs font-semibold text-[#213D37]">
            {user.displayName}
          </span>
        </Link>
      </div>
    </header>
  );
}
