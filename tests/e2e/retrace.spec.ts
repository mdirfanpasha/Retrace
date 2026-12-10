import { test, expect } from "@playwright/test";

test.describe("RETRACE End-to-End Browser Journey", () => {
  test("Landing -> Sign In -> Auth & Recovery Workflow", async ({ page }) => {
    // 1. Landing page & public navigation
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Every lost object has a trail"
    );

    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    const isSupabaseMode = await page
      .getByText(/Supabase Authentication Active/i)
      .isVisible()
      .catch(() => false);

    if (isSupabaseMode) {
      // Verify real Supabase Authentication UI (Sign In, Create Account, Forgot Password)
      await expect(page.getByRole("heading", { name: /Sign in to RETRACE/i })).toBeVisible();

      // Invalid password test against Supabase Auth
      await page.getByLabel("Email Address").fill("nonexistent-e2e@example.com");
      await page.getByLabel("Password").fill("WrongPassword123!");
      await page.getByRole("button", { name: /Sign In with Email/i }).click();
      await expect(page.getByText(/Incorrect email or password/i)).toBeVisible({ timeout: 15_000 });

      // Create Account tab & password mismatch check
      await page.getByRole("tab", { name: /Create Account/i }).click();
      await page.getByLabel("Full Name").fill("Alex Rivera");
      await page.getByLabel("Email Address").fill("alex.e2e@example.com");
      await page.getByLabel("Password", { exact: true }).fill("StrongPass123!");
      await page.getByLabel("Confirm Password").fill("Mismatch!");
      await page.getByRole("button", { name: /Create Account/i }).click();
      await expect(page.getByText(/Passwords do not match/i)).toBeVisible();

      // Forgot Password tab
      await page.getByRole("tab", { name: /Forgot Password/i }).click();
      await expect(page.getByRole("button", { name: /Send Password Reset Email/i })).toBeVisible();
      return;
    }

    // Offline evaluation mode full 12-step journey
    await page.getByRole("button", { name: /Maya Lin/i }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name: /^Dashboard$/i })).toBeVisible();

    await page.goto("/report-lost");
    await page.getByLabel("Item Name").fill("Playwright Navy Crimson Backpack");
    await page
      .getByLabel("General Description")
      .fill("Navy backpack with crimson zipper pull and silver reflective badge.");
    await page.getByRole("button", { name: /^Next$/i }).click();
    await page.getByRole("button", { name: "Main Library Entrance" }).click();
    await page.getByRole("button", { name: /^Next$/i }).click();
    await page.getByLabel(/Distinctive Public Features/i).fill("crimson zipper pull, silver badge");
    await page
      .getByLabel("Private ownership clue 1")
      .fill("Green origami crane tucked in inner pocket");
    await page.getByRole("button", { name: /^Next$/i }).click();
    await page.getByRole("button", { name: /Submit Lost Report/i }).click();

    await page.waitForURL("**/investigations/CASE-*");
    const caseId = page.url().split("/").pop()!;
    await expect(
      page.getByRole("heading", { name: "Playwright Navy Crimson Backpack" })
    ).toBeVisible();

    await page.getByRole("button", { name: /Sign out/i }).click();
    await page.goto("/sign-in");
    await page.getByRole("button", { name: /Jordan Patel/i }).click();
    await page.waitForURL("**/dashboard");

    await page.goto("/report-found");
    await page.getByLabel("Item Title").fill("Navy Crimson Backpack");
    await page
      .getByLabel("General Description")
      .fill("Found backpack with crimson zipper pull and silver reflective badge.");
    await page.getByRole("button", { name: /^Next$/i }).click();
    await page.getByRole("button", { name: "East Transit Gate" }).click();
    await page.getByRole("button", { name: /^Next$/i }).click();
    await page.getByLabel("Primary Colour").fill("black");
    await page.getByLabel("Secondary Colour").fill("red");
    await page
      .getByLabel(/Distinctive Visible Features/i)
      .fill("crimson zipper pull, silver badge");
    await page.getByRole("button", { name: /Submit Found Report/i }).click();
    await page.waitForURL("**/my-found-reports");

    await page.getByRole("button", { name: /Sign out/i }).click();
    await page.goto("/sign-in");
    await page.getByRole("button", { name: /Maya Lin/i }).click();
    await page.waitForURL("**/dashboard");

    await page.goto(`/investigations/${caseId}`);
    await page
      .getByRole("button", { name: /Start Ownership Verification/i })
      .first()
      .click();
    await expect(page.getByText(/Private Ownership Verification/i).first()).toBeVisible();
    await page
      .getByPlaceholder(/Enter your private verification answer/i)
      .first()
      .fill("Green origami crane tucked in inner pocket");
    await page.getByRole("button", { name: /Submit Ownership Answers/i }).click();
    await expect(page.getByText(/VERIFIED/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Sign out/i }).click();
    await page.goto("/sign-in");
    await page.getByRole("button", { name: /Officer Elena Vance/i }).click();
    await page.waitForURL("**/dashboard");

    await page.goto("/staff/verification");
    await page
      .getByRole("button", { name: /Approve Recovery/i })
      .first()
      .click();
    await expect(page.getByText(/Recovery authorised/i)).toBeVisible();

    await page.goto("/staff/recovery");
    await page
      .getByRole("button", { name: /Confirm Handover & Close Case/i })
      .first()
      .click();
    await expect(page.getByText(/Handover confirmed/i)).toBeVisible();
  });

  test("Leaflet + OpenStreetMap renders and survives mobile viewport", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    const hasMaya = await page
      .getByRole("button", { name: /Maya Lin/i })
      .isVisible()
      .catch(() => false);
    if (!hasMaya) {
      // Verify public pages in live Supabase mode render cleanly on desktop and mobile
      await page.goto("/how-it-works");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/privacy");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      return;
    }

    await page.getByRole("button", { name: /Maya Lin/i }).click();
    await page.waitForURL("**/dashboard");

    await page.goto("/trail-map");
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/OpenStreetMap contributors/i)).toBeVisible();
    const tileImg = page.locator("img.leaflet-tile").first();
    await expect(tileImg).toHaveAttribute("src", /tile\.openstreetmap\.org/);

    const camMarker = page.getByRole("button", { name: /Registered Camera: Camera E/i });
    await expect(camMarker).toBeVisible();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Fit map to markers" }).click();

    await camMarker.click();
    await expect(page.locator(".leaflet-popup-content")).toContainText("CAM-NOVA-E");

    await page.getByRole("button", { name: /Switch to accessible list view/i }).click();
    await expect(
      page.getByRole("region", { name: /Accessible location and sighting list/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Switch to interactive map view/i }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible();

    await page.goto("/report-lost");
    await page.getByLabel("Item Name").fill("Map Test Item");
    await page.getByLabel("General Description").fill("Testing location picker coordinates.");
    await page.getByRole("button", { name: /^Next$/i }).click();

    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "East Transit Gate" }).click();
    await expect(page.getByText("CAMPUS LANDMARK")).toBeVisible();
    await expect(page.getByText("Confirmed")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/trail-map");
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });
  });

  test("Public /demo interactive sandbox, auth boundaries, and responsive 360px-1440px layouts", async ({
    page,
    request,
  }) => {
    // 1. Unauthorized API boundary verification
    const unauthLost = await request.get("/api/v1/reports/lost");
    expect(unauthLost.status()).toBe(401);
    const unauthAdmin = await request.get("/api/v1/admin/users");
    expect(unauthAdmin.status()).toBe(401);

    // 2. Protected route enforcement when unauthenticated
    await page.goto("/sign-in");
    const isSupabaseMode = await page
      .getByText(/Supabase Authentication Active/i)
      .isVisible()
      .catch(() => false);
    if (isSupabaseMode) {
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/sign-in/);
    }

    // 3. Public AI Evaluator Demo Sandbox (/demo) across all 5 tabs
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/DEMO/i).first()).toBeVisible();

    await page.getByRole("tab", { name: "Matching & Decoys" }).click();
    await expect(page.getByText(/Rejected/i).first()).toBeVisible();

    await page.getByRole("tab", { name: "Camera Trail Map" }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible({ timeout: 20_000 });

    await page.getByRole("tab", { name: "6 Agents & Recovery" }).click();
    await expect(page.getByText(/AGENT_1_INTAKE|Intake Agent/i).first()).toBeVisible();

    await page.getByRole("tab", { name: "Evaluator Guide" }).click();
    await page.getByRole("tab", { name: "Dashboard & Sandbox" }).click();
    await page.getByRole("button", { name: /Reset Demo Sandbox/i }).click();

    // 4. Responsive horizontal-overflow checks across 360px, 390px, 768px, 1024px, 1440px
    const viewports = [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of ["/", "/sign-in", "/demo", "/how-it-works"]) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `Horizontal overflow on ${route} at ${vp.width}px`).toBeLessThanOrEqual(2);
      }
    }
  });
});
