import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="retrace-glass-shell rounded-[28px] p-6 sm:p-10 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
              Privacy &amp; Safety Governance
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#213D37] sm:text-4xl">
              Privacy-First Investigation Rules
            </h1>
          </div>

          <Alert tone="success" title="No Facial Recognition · No Identity Tracking">
            RETRACE inspects object appearances in authorised prerecorded institutional video only.
            Facial recognition and tracking of people are strictly prohibited across the platform.
          </Alert>

          <section className="grid gap-4">
            <h2 className="sr-only">Privacy Safeguards</h2>
            <Card>
              <CardHeader>
                <CardTitle>Protected Private Ownership Clues</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-[#546D67]">
                Private clues (such as hidden engravings, stickers, or scratches) are stored in an
                isolated <code>privateEvidence</code> collection accessible only to the owner and
                authorised staff via verified server-side authorization. They are never included in
                public reports or notifications.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Authorised Footage &amp; Retention Policies</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-[#546D67]">
                Only STAFF and ADMIN users can register institutional cameras or upload prerecorded
                MP4 footage. Original video streams are never exposed via public URLs, sensitive
                access is audit-logged, and retention policies govern automated deletion.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Untrusted Input &amp; AI Safety</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-[#546D67]">
                All user descriptions and uploaded media are treated as untrusted data. Agent tools
                use strict allowlists and schema validation, and AI outputs can never alter user
                roles or mark an item recovered.
              </CardContent>
            </Card>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
