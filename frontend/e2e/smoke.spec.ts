// Playwright E2E Smoke Suite: Demo Login -> Dashboard -> Digital Twin (3D & 2D) -> AI Assistant
// Execute: pnpm dlx @playwright/test test

// @ts-expect-error playwright types are loaded when running via playwright CLI
import { test, expect } from "@playwright/test";

const DEMO_EMAIL = "demo@warehousetwin.ai";
const DEMO_PASSWORD = "DemoPassword123!";

test.describe("WAREHOUSE TWIN AI E2E", () => {
  test("login with demo account, inspect dashboard, digital twin, and AI assistant", async ({ page, request }) => {
    await request.post("http://127.0.0.1:8000/api/v1/demo/seed");

    await page.goto("/login");
    await page.getByPlaceholder("you@company.com").fill(DEMO_EMAIL);
    await page.getByPlaceholder("••••••••").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("DEMO")).toBeVisible();

    await page.getByRole("link", { name: "Digital Twin" }).click();
    await expect(page.getByRole("heading", { name: "Digital Twin" })).toBeVisible();
    await page.getByRole("button", { name: "2D" }).click();
    await expect(page.getByRole("img", { name: "2D Warehouse Floor Map" })).toBeVisible();

    await page.getByRole("link", { name: "AI Assistant" }).click();
    await page.getByRole("button", { name: "Which products are below minimum stock?" }).click();
    await expect(page.getByText("Data as of")).toBeVisible();
  });
});
