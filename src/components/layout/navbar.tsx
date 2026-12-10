"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Radar, X } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { cn } from "@/lib/utils";

const PUBLIC_LINKS = [
  { href: "/demo", label: "Explore Demo" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/about", label: "About RETRACE" },
  { href: "/privacy", label: "Privacy & Safety" },
];

export function Navbar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/70 bg-white/60 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[#213D37] font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578] rounded-xl px-1"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#168B8D] text-white shadow-xs">
            <Radar className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-[family-name:var(--font-display)] text-lg tracking-tight">
            RETRACE
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "text-sm font-medium transition-colors hover:text-[#087578]",
                pathname === link.href ? "text-[#087578] font-semibold" : "text-[#4D655F]"
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          {user ? (
            <Link href="/dashboard">
              <Button size="sm">Open Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link href="/sign-in">
                <Button variant="ghost" size="sm">
                  Sign In
                </Button>
              </Link>
              <Link href="/report-lost">
                <Button size="sm">Report Lost Item</Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="md:hidden rounded-xl p-2 text-[#4D655F] hover:bg-white/80 hover:text-[#213D37]"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Toggle navigation menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/75 bg-white/90 px-4 py-4 md:hidden backdrop-blur-md">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
            {PUBLIC_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium text-[#213D37] hover:bg-[#D4EEEA]"
              >
                {link.label}
              </Link>
            ))}
            <div className="pt-2 flex flex-col gap-2 border-t border-[#168B8D]/15">
              {user ? (
                <Link href="/dashboard" onClick={() => setOpen(false)}>
                  <Button className="w-full">Open Dashboard</Button>
                </Link>
              ) : (
                <>
                  <Link href="/sign-in" onClick={() => setOpen(false)}>
                    <Button variant="secondary" className="w-full">
                      Sign In
                    </Button>
                  </Link>
                  <Link href="/report-lost" onClick={() => setOpen(false)}>
                    <Button className="w-full">Report Lost Item</Button>
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
