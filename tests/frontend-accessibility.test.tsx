import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import LandingPage from "@/app/page";
import SignInPage from "@/app/sign-in/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { QueryProvider } from "@/components/providers/query-provider";
import { AuthProvider } from "@/components/providers/auth-provider";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("Frontend Rendering & WCAG 2.2 Accessibility", () => {
  it("renders landing page with hero copy, working CTAs, and 6-stage pipeline", async () => {
    const { container } = render(
      <QueryProvider>
        <AuthProvider>
          <LandingPage />
        </AuthProvider>
      </QueryProvider>
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /Every lost object has a trail/i })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Report a Lost Item/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /I Found Something/i }).length).toBeGreaterThan(0);
    expect(screen.getByText(/How RETRACE Helps You Recover/i)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: {
        // jsdom does not compute color contrast layouts, verify structural WCAG rules
        "color-contrast": { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });

  it("communicates status with explicit text labels (never color alone)", () => {
    const statuses = [
      "PENDING",
      "POTENTIAL_MATCH",
      "VERIFICATION_REQUIRED",
      "VERIFIED",
      "REJECTED",
      "RECOVERED",
      "CLOSED",
    ] as const;

    render(
      <div>
        {statuses.map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
      </div>
    );

    expect(screen.getByText("Searching")).toBeInTheDocument();
    expect(screen.getByText("Possible Match")).toBeInTheDocument();
    expect(screen.getByText("Verification Required")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
    expect(screen.getByText("Recovered")).toBeInTheDocument();
    expect(screen.getByText("Closed")).toBeInTheDocument();
  });

  it("renders sign-in page with zero axe-core structural WCAG violations", async () => {
    const { container } = render(
      <QueryProvider>
        <AuthProvider>
          <SignInPage />
        </AuthProvider>
      </QueryProvider>
    );
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
