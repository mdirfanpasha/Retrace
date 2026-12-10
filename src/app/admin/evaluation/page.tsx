import { AppShell } from "@/components/layout/app-shell";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const INTERNAL_SCORECARD = [
  {
    criterion: "1. Problem alignment",
    max: 12,
    feature: "Unified lost/found intake, multimodal signals, verification & recovery",
  },
  {
    criterion: "2. Functional completeness",
    max: 15,
    feature: "All user, staff, and admin workflows + API routes",
  },
  {
    criterion: "3. AI and agent intelligence",
    max: 12,
    feature: "6 specialised agents + deterministic matching + Gemini extraction",
  },
  {
    criterion: "4. AI & cloud services",
    max: 12,
    feature: "Gemini API, Supabase Auth/Postgres/Storage/Realtime, Cloud Run, Video Intel adapter",
  },
  {
    criterion: "5. Code quality",
    max: 10,
    feature: "Strict TypeScript, Zod/Pydantic validation, ESLint/Prettier",
  },
  {
    criterion: "6. Security and privacy",
    max: 10,
    feature: "Rules, server token/role checks, magic-byte validation, private clues isolation",
  },
  {
    criterion: "7. Reliability and testing",
    max: 8,
    feature: "Vitest, Pytest, Playwright E2E, axe-core accessibility, matching precision/recall",
  },
  {
    criterion: "8. Efficiency",
    max: 6,
    feature: "Sharp resizing/thumbs, SHA-256 embedding cache, controlled frame sampling",
  },
  {
    criterion: "9. Accessibility",
    max: 5,
    feature: "WCAG 2.2 AA focus rings, skip link, non-color status badges, map list view",
  },
  {
    criterion: "10. UI/UX",
    max: 5,
    feature: "Mint, Aqua, Teal & Lavender glassmorphism UI + animated 6-stage pipeline",
  },
  {
    criterion: "11. Explainability",
    max: 3,
    feature: "Signal breakdown, supporting evidence, contradiction penalties, agent runs",
  },
  {
    criterion: "12. Documentation & deployment",
    max: 2,
    feature: "README, ARCHITECTURE, SECURITY, PRIVACY, API, DEMO, EVALUATION, Dockerfiles",
  },
];

export default function AdminEvaluationPage() {
  return (
    <AppShell
      requiredRoles={["ADMIN"]}
      title="Evaluation & Test Reports"
      subtitle="Internal 100-point engineering quality matrix and automated verification status."
    >
      <div className="space-y-4">
        <Alert tone="info" title="Internal Development Scorecard">
          This 100-point matrix is an internal engineering checklist — not the organiser&apos;s
          confirmed official weighting. Live test execution results are documented in{" "}
          <code>TEST_RESULTS.md</code> and <code>EVALUATION.md</code>.
        </Alert>

        <Card>
          <CardHeader>
            <CardTitle>Quality Matrix Criteria</CardTitle>
            <CardDescription>
              Total internal weighting: 100 points across 12 dimensions.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#168B8D]/15 bg-[#EAF7F4] text-[#546D67]">
                <tr>
                  <th className="p-3.5 font-semibold">Criterion</th>
                  <th className="p-3.5 font-semibold">Weight</th>
                  <th className="p-3.5 font-semibold">Implemented Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#168B8D]/10">
                {INTERNAL_SCORECARD.map((row) => (
                  <tr key={row.criterion} className="hover:bg-[#D4EEEA]/35 transition-colors">
                    <td className="p-3.5 font-semibold text-[#213D37]">{row.criterion}</td>
                    <td className="p-3.5 font-mono font-semibold text-[#087578]">{row.max} pts</td>
                    <td className="p-3.5 text-[#546D67]">{row.feature}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
