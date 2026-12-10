import Link from "next/link";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  EyeOff,
  Fingerprint,
  Lock,
  MapPin,
  Radar,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { PipelineAnimation } from "@/components/landing/pipeline-animation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />

      <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="retrace-glass-shell mx-auto max-w-7xl rounded-[28px] p-6 sm:p-10 space-y-12">
          {/* Hero */}
          <section className="grid items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <Badge variant="cyan">
                <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>AI-Powered Lost &amp; Found Recovery</span>
              </Badge>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#087578]">
                  RETRACE — MATCH · VERIFY · RECOVER
                </p>
                <h1 className="text-4xl font-bold tracking-tight text-[#213D37] sm:text-5xl lg:text-6xl">
                  Every lost object has a trail. <span className="text-[#168B8D]">Find it.</span>
                </h1>
              </div>

              <p className="max-w-2xl text-base leading-relaxed text-[#546D67] sm:text-lg">
                An effortless recovery network that connects missing belongings with visual clues,
                smart matching, and verified ownership — keeping powerful AI working quietly behind
                a calm, simple experience.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link href="/report-lost">
                  <Button size="lg">
                    Report a Lost Item
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
                <Link href="/report-found">
                  <Button variant="secondary" size="lg">
                    I Found Something
                  </Button>
                </Link>
                <Link href="/demo">
                  <Button variant="outline" size="lg">
                    Explore Live Demo
                  </Button>
                </Link>
              </div>
            </div>

            {/* Clean Visual Match Preview Card */}
            <div className="lg:col-span-5">
              <Card className="p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#168B8D]/10 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#D4EEEA] text-[#087578]">
                      <Fingerprint className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#213D37]">
                      Smart Visual Matching
                    </span>
                  </div>
                  <Badge variant="emerald">Privacy Protected</Badge>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="rounded-2xl border border-white bg-[#EAF7F4]/90 p-4 space-y-2">
                    <p className="font-semibold text-[#213D37]">
                      Black Backpack with Red Side Pocket
                    </p>
                    <p className="text-[#546D67]">
                      Detected clues: white star patch, red side pocket, near North Library at 11:05
                      AM.
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Badge variant="cyan">Similar colour</Badge>
                      <Badge variant="emerald">Compatible location</Badge>
                      <Badge variant="amber">Star patch matched</Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-2xl border border-white bg-white/85 p-3">
                      <p className="text-[11px] font-medium text-[#546D67]">1. Report</p>
                      <p className="mt-0.5 text-xs font-bold text-[#087578]">4 Quick Steps</p>
                    </div>
                    <div className="rounded-2xl border border-white bg-white/85 p-3">
                      <p className="text-[11px] font-medium text-[#546D67]">2. Match</p>
                      <p className="mt-0.5 text-xs font-bold text-[#087578]">Smart Clues</p>
                    </div>
                    <div className="rounded-2xl border border-white bg-white/85 p-3">
                      <p className="text-[11px] font-medium text-[#546D67]">3. Recover</p>
                      <p className="mt-0.5 text-xs font-bold text-emerald-700">Verified Safe</p>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </section>

          <PipelineAnimation />

          {/* Three Pillars */}
          <section className="space-y-6">
            <h2 className="text-2xl font-bold text-[#213D37]">How RETRACE Helps You Recover</h2>
            <div className="grid gap-5 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <Badge variant="cyan" className="w-fit mb-2">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    1. Match
                  </Badge>
                  <CardTitle>Smart Visual &amp; Location Matching</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-[#546D67] leading-relaxed">
                  Unifies lost and found reports automatically — comparing photographs, visual
                  attributes, map coordinates, and timing while clearly highlighting differences.
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <Badge variant="amber" className="w-fit mb-2">
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    2. Investigate
                  </Badge>
                  <CardTitle>Authorised Camera Trail Support</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-[#546D67] leading-relaxed">
                  Authorised campus staff can inspect prerecorded camera sightings on an interactive
                  OpenStreetMap trail without any facial recognition.
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <Badge variant="emerald" className="w-fit mb-2">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    3. Recover
                  </Badge>
                  <CardTitle>Private Ownership Verification</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-[#546D67] leading-relaxed">
                  Private ownership clues stay isolated from public listings, powering quick
                  verification challenges and safe staff-approved handovers.
                </CardContent>
              </Card>
            </div>

            {/* Trail Preview */}
            <Card className="p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-[#168B8D]/10 pb-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#087578]">
                    Interactive Trail Mapping · Synthetic Nova Campus Demo
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-[#213D37]">
                    Evidence-Supported Movement Timeline
                  </h2>
                </div>
                <Link href="/trail-map">
                  <Button variant="secondary" size="sm">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    Open Trail Map
                  </Button>
                </Link>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    cam: "Camera A · Library Entrance",
                    time: "11:04 AM",
                    status: "Possible sighting",
                  },
                  {
                    cam: "Camera B · Academic Corridor",
                    time: "11:08 AM",
                    status: "Candidate appearance",
                  },
                  { cam: "Camera C · Cafeteria", time: "11:12 AM", status: "Candidate appearance" },
                  { cam: "Camera D · East Gate", time: "11:18 AM", status: "Last known sighting" },
                ].map((node, i) => (
                  <div
                    key={node.cam}
                    className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-4"
                  >
                    <div className="flex items-center justify-between text-xs text-[#546D67]">
                      <span className="font-mono font-semibold text-[#087578]">Node 0{i + 1}</span>
                      <span>{node.time}</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[#213D37]">{node.cam}</p>
                    <p className="mt-1 text-xs font-medium text-amber-800">{node.status}</p>
                  </div>
                ))}
              </div>
            </Card>
          </section>

          {/* Supported Categories & Privacy */}
          <section className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-2xl font-bold text-[#213D37]">Supported Item Categories</h2>
              <p className="text-sm text-[#546D67]">
                Tailored categories designed for campuses, transit hubs, and public venues.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {ITEM_CATEGORIES.map((category) => (
                  <span
                    key={category}
                    className="rounded-full border border-white bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#213D37] shadow-xs"
                  >
                    {category}
                  </span>
                ))}
              </div>
            </div>

            <Card className="p-6 lg:col-span-5">
              <div className="flex items-center gap-2 text-emerald-700">
                <EyeOff className="h-5 w-5" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#213D37]">Privacy &amp; Trust by Design</h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-[#334B46]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>Private ownership clues stay isolated and are never shown publicly.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>Authorised prerecorded footage only — no facial recognition.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>Human staff approval required before any handover or case closure.</span>
                </li>
              </ul>
              <div className="mt-5">
                <Link href="/privacy">
                  <Button variant="outline" size="sm">
                    Read Privacy Architecture
                  </Button>
                </Link>
              </div>
            </Card>
          </section>

          {/* Final CTA Banner */}
          <section className="rounded-[24px] bg-gradient-to-r from-[#168B8D] via-[#1C989A] to-[#6366F1]/80 p-8 text-center text-white shadow-md">
            <h2 className="text-2xl font-bold sm:text-3xl">
              Ready to trace a missing item or log a find?
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-white/90">
              Your next recovery could be one step away. Submit a report in under a minute.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href="/report-lost">
                <Button variant="secondary" size="lg">
                  Report a Lost Item
                </Button>
              </Link>
              <Link href="/report-found">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/60 bg-white/15 text-white hover:bg-white/25"
                >
                  I Found Something
                </Button>
              </Link>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
