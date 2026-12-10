import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { PipelineAnimation } from "@/components/landing/pipeline-animation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [
  {
    title: "1. Unified Lost & Found Intake",
    body: "Owners file a lost report with GPS or map-selected last-known location, timestamp, photo, and private ownership clues. Finders file a separate found report without ever learning the owner's identity.",
  },
  {
    title: "2. Visual Fingerprint Extraction",
    body: "Gemini multimodal understanding extracts structured visual details (colours, category, visible marks, uncertain fields) while preserving privacy.",
  },
  {
    title: "3. Deterministic Multimodal Ranking",
    body: "Matching scores combine image similarity (35%), visual & description agreement (25%), Haversine location compatibility (20%), timestamp compatibility (10%), and distinctive features (10%), minus contradiction penalties.",
  },
  {
    title: "4. Authorised Camera Investigation",
    body: "When enabled by institutional staff, prerecorded authorised MP4 footage is sampled for candidate appearances and mapped along plausible spatial-temporal trails.",
  },
  {
    title: "5. Private Ownership Verification & Handover",
    body: "Targeted ownership questions validate protected clues. Campus staff review verification evidence and confirm safe handover.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="retrace-glass-shell rounded-[28px] p-6 sm:p-10 space-y-8">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#087578]">
              How RETRACE Works
            </p>
            <h1 className="text-3xl font-bold text-[#213D37] sm:text-4xl">
              Effortless on the Surface, Intelligent Underneath
            </h1>
            <p className="text-sm text-[#546D67]">
              From lost report to verified recovery — every step is deterministic, auditable, and
              privacy-preserving.
            </p>
          </div>

          <PipelineAnimation />

          <section className="space-y-4">
            <h2 className="text-xl font-bold text-[#213D37]">Step-by-Step Recovery Flow</h2>
            {STEPS.map((step) => (
              <Card key={step.title}>
                <CardHeader>
                  <CardTitle>{step.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-[#546D67]">
                  {step.body}
                </CardContent>
              </Card>
            ))}
          </section>

          <div className="flex flex-wrap gap-3">
            <Link href="/report-lost">
              <Button>Report a Lost Item</Button>
            </Link>
            <Link href="/dashboard">
              <Button variant="secondary">Open Dashboard</Button>
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
