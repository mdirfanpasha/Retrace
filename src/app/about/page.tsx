import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="retrace-glass-shell rounded-[28px] p-6 sm:p-10 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#087578]">
              About RETRACE
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#213D37] sm:text-4xl">
              Built to Return Belongings, Not Just Match Photos
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#546D67]">
              Educational institutions, public spaces, and large venues handle thousands of lost and
              misplaced belongings every term — often across disconnected spreadsheets and desks.
              RETRACE unifies lost reports, found reports, multimodal visual intelligence,
              authorised camera investigation, and verified staff handover in one calm platform.
            </p>
          </div>

          <section className="space-y-4">
            <h2 className="sr-only">Core Architecture Principles</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Supabase &amp; Gemini AI Native</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-[#546D67] space-y-2">
                  <p>
                    Powered by Gemini multimodal understanding, Supabase Authentication, PostgreSQL
                    with Row Level Security, private Supabase Storage &amp; Realtime, Leaflet +
                    OpenStreetMap spatial mapping, and Cloud Run.
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Deterministic Accountability</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-[#546D67] space-y-2">
                  <p>
                    AI never invents numerical match scores or approves ownership claims.
                    Deterministic rules compute rankings, detect contradictions, and enforce staff
                    approval.
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
