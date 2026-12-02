/** Agreement statistics between human labels and verifier verdicts (binary: "pass" / "fail"). */
export type Verdict = "pass" | "fail";

export interface Agreement {
  n: number;
  /** Rows = human, columns = verifier. */
  confusion: { humanPass_verifierPass: number; humanPass_verifierFail: number; humanFail_verifierPass: number; humanFail_verifierFail: number };
  observedAgreement: number;
  /** Cohen's κ; null when undefined (both raters constant and identical → expected agreement 1). */
  kappa: number | null;
}

export function agreement(human: Verdict[], verifier: Verdict[]): Agreement {
  if (human.length !== verifier.length || human.length === 0) throw new Error("Label lists must be non-empty and of equal length");
  const n = human.length;
  const c = { humanPass_verifierPass: 0, humanPass_verifierFail: 0, humanFail_verifierPass: 0, humanFail_verifierFail: 0 };
  human.forEach((h, i) => {
    const v = verifier[i];
    if (h === "pass" && v === "pass") c.humanPass_verifierPass++;
    else if (h === "pass") c.humanPass_verifierFail++;
    else if (v === "pass") c.humanFail_verifierPass++;
    else c.humanFail_verifierFail++;
  });
  const po = (c.humanPass_verifierPass + c.humanFail_verifierFail) / n;
  const hPass = (c.humanPass_verifierPass + c.humanPass_verifierFail) / n;
  const vPass = (c.humanPass_verifierPass + c.humanFail_verifierPass) / n;
  const pe = hPass * vPass + (1 - hPass) * (1 - vPass);
  return { n, confusion: c, observedAgreement: po, kappa: pe === 1 ? null : (po - pe) / (1 - pe) };
}
