import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { ApiError } from "@/lib/api";

describe("BayTwinLogo component", () => {
  it("renders SVG mark and BayTwin wordmark by default", () => {
    const { container } = render(<BayTwinLogo theme="light" size="md" />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Bay")).toBeTruthy();
    expect(screen.getByText("Twin")).toBeTruthy();
  });

  it("hides wordmark when showWordmark is false", () => {
    const { container } = render(<BayTwinLogo showWordmark={false} size="lg" />);
    expect(container.querySelector("svg")?.getAttribute("width")).toBe("40");
    expect(screen.queryByText("Twin")).toBeNull();
  });
});

describe("OnboardingWizard component", () => {
  it("renders step 1 industry selection and advances to step 2 facility details", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onComplete = vi.fn();

    render(
      <QueryClientProvider client={qc}>
        <OnboardingWizard onComplete={onComplete} />
      </QueryClientProvider>
    );

    // Step 1 renders industry options and a continue button
    const nextBtn = screen.getByRole("button", { name: /continue|devam|next/i });
    expect(nextBtn).toBeTruthy();
    fireEvent.click(nextBtn);

    // Step 2 shows facility name & code inputs
    expect(screen.getByDisplayValue("Istanbul Central Hub")).toBeTruthy();
    expect(screen.getByDisplayValue("WH-IST-01")).toBeTruthy();
  });
});

describe("ApiError", () => {
  it("extracts detail message from FastAPI error payload and preserves HTTP status", () => {
    const err = new ApiError(409, { detail: "Spatial collision detected" });
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(409);
    expect(err.message).toBe("Spatial collision detected");
  });
});
