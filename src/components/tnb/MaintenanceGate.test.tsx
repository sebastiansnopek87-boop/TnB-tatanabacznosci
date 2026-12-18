import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./MaintenanceGate.tsx", import.meta.url), "utf8");

describe("public prelaunch gate", () => {
  it("does not render public children while settings are still loading", () => {
    expect(source).toMatch(/if \(settings\.isPending\) return <SettingsPending \/>;/);
    expect(source).toMatch(/if \(settings\.isError \|\| !s\) return <SettingsUnavailable \/>;/);
  });

  it("checks the prelaunch flag before rendering public children", () => {
    const pending = source.indexOf("if (settings.isPending)");
    const unavailable = source.indexOf("if (settings.isError || !s)");
    const prelaunch = source.indexOf("if (s.maintenance_enabled && !isAdmin)");
    const publicChildren = source.indexOf("{children}", prelaunch);
    expect(pending).toBeGreaterThan(-1);
    expect(unavailable).toBeGreaterThan(pending);
    expect(prelaunch).toBeGreaterThan(unavailable);
    expect(publicChildren).toBeGreaterThan(prelaunch);
  });

  it("keeps explicitly exempt routes reachable", () => {
    expect(source).toMatch(/if \(exempt\) return <>\{children\}<\/>;/);
  });
});
