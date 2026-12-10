"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { Radar, Shield, X } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { Button } from "@/components/ui/button";
import type { UserRole } from "@/types/domain";

export function AppShell({
  children,
  requiredRoles,
  title,
  subtitle,
  welcomeHeading = false,
}: {
  children: React.ReactNode;
  requiredRoles?: UserRole[];
  title: string;
  subtitle?: string;
  welcomeHeading?: boolean;
}) {
  const pathname = usePathname();
  const { user, loading, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="retrace-glass-card flex flex-col items-center gap-3 rounded-[24px] px-8 py-7">
          <Radar className="h-8 w-8 animate-spin text-[#168B8D]" aria-hidden="true" />
          <p className="text-sm font-medium text-[#334B46]">Verifying your session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <div className="retrace-glass-card max-w-md rounded-[28px] p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#168B8D] text-white">
            <Radar className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[#213D37]">Sign in to Continue</h1>
          <p className="mt-2 text-sm text-[#546D67]">
            Sign in with Google or a campus test account to report items, view matches, and track
            recovery.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`}>
              <Button>Go to Sign In</Button>
            </Link>
            <Link href="/">
              <Button variant="secondary">Return Home</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (requiredRoles && !requiredRoles.includes(user.role)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <div className="retrace-glass-card max-w-md rounded-[28px] p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <Shield className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[#213D37]">Restricted Area</h1>
          <p className="mt-2 text-sm text-[#546D67]">
            Your account role (<span className="font-mono font-semibold">{user.role}</span>) cannot
            access this section.
          </p>
          <div className="mt-6">
            <Link href="/dashboard">
              <Button>Back to Dashboard</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen sm:p-4 lg:p-6">
      <div className="retrace-glass-shell mx-auto flex min-h-screen sm:min-h-[calc(100vh-2rem)] lg:min-h-[calc(100vh-3rem)] max-w-[1440px] overflow-hidden sm:rounded-[28px] lg:rounded-[32px]">
        {/* Fixed Left Sidebar */}
        <aside
          aria-label="Workspace navigation"
          className="retrace-sidebar-surface hidden lg:block lg:w-64 lg:shrink-0 border-r border-white/75"
        >
          <Sidebar user={user} onSignOut={() => void signOut()} />
        </aside>

        {/* Main Workspace Panel */}
        <div className="flex flex-1 flex-col min-w-0">
          <Topbar
            user={user}
            title={title}
            subtitle={subtitle}
            welcomeHeading={welcomeHeading}
            onOpenMobileMenu={() => setMobileOpen(true)}
          />

          <main id="main-content" className="flex-1 px-5 pb-8 pt-1 sm:px-8">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#213D37]/25 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="retrace-sidebar-surface relative z-10 flex w-72 flex-col border-r border-white/80 bg-[#DDEFEA]/95 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation sidebar"
              className="absolute right-3 top-4 rounded-xl p-1.5 text-[#4A635D] hover:bg-white/70"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar
              user={user}
              onNavigate={() => setMobileOpen(false)}
              onSignOut={() => void signOut()}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
