import { describe, expect, it } from "vitest";
import { agreement, type Verdict } from "@/evals/agreement";

const v = (s: string) => s.split("").map((c) => (c === "p" ? "pass" : "fail")) as Verdict[];

describe("Cohen's kappa / agreement", () => {
  it("matches a hand-computed example", () => {
    // human: 6 pass, 4 fail; verifier agrees on 5 pass + 3 fail
    const a = agreement(v("ppppppffff"), v("pppppfffpf"));
    expect(a.confusion).toEqual({ humanPass_verifierPass: 5, humanPass_verifierFail: 1, humanFail_verifierPass: 1, humanFail_verifierFail: 3 });
    expect(a.observedAgreement).toBeCloseTo(0.8);
    // pe = 0.6*0.6 + 0.4*0.4 = 0.52 → κ = (0.8-0.52)/0.48
    expect(a.kappa).toBeCloseTo(0.5833, 3);
  });

  it("handles perfect and chance-level agreement", () => {
    expect(agreement(v("ppff"), v("ppff")).kappa).toBe(1);
    expect(agreement(v("pppp"), v("pppp")).kappa).toBeNull();
    expect(agreement(v("pfpf"), v("ppff")).kappa).toBeCloseTo(0);
  });

  it("rejects mismatched input", () => {
    expect(() => agreement(v("pp"), v("p"))).toThrow();
  });
});
