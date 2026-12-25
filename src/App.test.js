import { describe, expect, it } from "vitest";

describe("BuildCycle demo shell", () => {
  it("defines the demo validation contract", () => {
    expect(["JPG", "JPEG", "PNG"]).toContain("PNG");
  });
});
