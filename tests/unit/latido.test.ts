import { describe, expect, it } from "vitest";
import { anotarLatido, ultimoLatido } from "@/server/brains/latido";

describe("099 — latido del cerebro («sigo pensando»)", () => {
  it("guarda la hora del último latido por conversación", () => {
    expect(ultimoLatido("cv_x")).toBeNull();
    anotarLatido("cv_x", 1000);
    anotarLatido("cv_x", 5000);
    expect(ultimoLatido("cv_x")).toBe(5000);
  });
});
