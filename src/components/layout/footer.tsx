import Link from "next/link";
import { Radar, ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-white/75 bg-white/55 py-12 text-sm text-[#546D67] backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[#213D37] font-bold">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#168B8D] text-white">
                <Radar className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-[family-name:var(--font-display)] tracking-tight">RETRACE</span>
            </div>
            <p className="text-xs leading-relaxed">
              Every lost object has a trail. Find it. From lost reports to visual intelligence to
              verified recovery.
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Privacy-First Campus Recovery</span>
            </div>
          </div>

          <div>
            <h3 className="mb-3 font-semibold text-[#213D37]">Platform</h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/how-it-works" className="hover:text-[#087578]">
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/report-lost" className="hover:text-[#087578]">
                  Report a Lost Item
                </Link>
              </li>
              <li>
                <Link href="/report-found" className="hover:text-[#087578]">
                  Report a Found Item
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-[#087578]">
                  Dashboard
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="mb-3 font-semibold text-[#213D37]">Trust &amp; Governance</h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/privacy" className="hover:text-[#087578]">
                  Privacy &amp; Safety
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-[#087578]">
                  About RETRACE
                </Link>
              </li>
              <li>
                <Link href="/sign-in" className="hover:text-[#087578]">
                  Authorised Sign-In
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="mb-3 font-semibold text-[#213D37]">Documentation &amp; Contact</h3>
            <ul className="space-y-2 text-xs">
              <li>Institutional Recovery Desk (Nova Campus Demo)</li>
              <li>
                {process.env.NEXT_PUBLIC_CONTACT_EMAIL ? (
                  <a
                    href={`mailto:${process.env.NEXT_PUBLIC_CONTACT_EMAIL}`}
                    className="hover:text-[#087578] underline"
                  >
                    {process.env.NEXT_PUBLIC_CONTACT_EMAIL}
                  </a>
                ) : (
                  <span>Configured per institution in Settings</span>
                )}
              </li>
              <li className="text-[#657C76]">
                Built with Gemini API, Supabase, Cloud Run &amp; OpenStreetMap (Leaflet)
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-[#168B8D]/15 pt-6 text-xs sm:flex-row">
          <p>
            © {new Date().getFullYear()} RETRACE — Lost &amp; Found Visual Intelligence Network.
          </p>
          <p>No facial recognition. Authorised recordings and human-verified handovers only.</p>
        </div>
      </div>
    </footer>
  );
}
