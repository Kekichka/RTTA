/**
 * Manually prepared benchmark for evaluating generated output.
 * Each expected scenario is matched (case-insensitive regex) against the text of the generated test cases;
 * each expected analysis topic is matched against the analysis (issues, questions, assumptions).
 * This keyword matching is a coarse, transparent proxy — results still need human review.
 */
export interface BenchmarkItem {
  code: string;
  /**
   * Held-out items cover domains for which the demo provider has NO dedicated rules.
   * B-01…B-03 were also used as examples when the demo rules were written, so demo scores on them
   * are not evidence of quality; held-out items keep the comparison fair.
   */
  heldOut?: boolean;
  title: string;
  description: string;
  expectedScenarios: { name: string; pattern: RegExp }[];
  expectedAnalysisTopics: { name: string; pattern: RegExp }[];
}

export const BENCHMARK: BenchmarkItem[] = [
  {
    code: "B-01",
    title: "Password reset via email",
    description:
      "As a registered user, I want to reset my password using my email address so that I can regain access to my account.",
    expectedScenarios: [
      { name: "Reset with a registered email", pattern: /registered (email|address|user)|valid email/i },
      { name: "Unregistered / unknown email", pattern: /unregistered|not registered|unknown|non-?existent|does not exist/i },
      { name: "Invalid email format", pattern: /invalid (email )?format|malformed|invalid email/i },
      { name: "Expired reset link", pattern: /expir/i },
      { name: "Reset link reused", pattern: /reus|already used|used (twice|again|more than once)|second time/i },
      { name: "New password policy", pattern: /weak|password (policy|requirements|strength|rules)|complexity|minimum length/i },
    ],
    expectedAnalysisTopics: [
      { name: "Link / token lifetime", pattern: /expir|lifetime|valid for|validity/i },
      { name: "Password rules", pattern: /password (policy|requirements|rules|strength|complexity)/i },
      { name: "Abuse / rate limiting / enumeration", pattern: /rate|attempt|throttl|enumerat|brute/i },
    ],
  },
  {
    code: "B-02",
    title: "Order cancellation window",
    description:
      "As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.",
    expectedScenarios: [
      { name: "Cancel inside the window", pattern: /within|inside|before (the )?(30|deadline)|eligible/i },
      { name: "Boundary at 30 minutes", pattern: /exactly|29|30:00|29:59|boundary|at the limit/i },
      { name: "Cancel after the window", pattern: /after (the )?30|31|expired|outside|elapsed|too late/i },
      { name: "Order already shipped / cancelled", pattern: /already (been )?(cancel|ship|fulfil)|in fulfil|dispatched/i },
      { name: "Another customer's order", pattern: /another (user|customer)|other (user|customer)|not (their|own)|unauthori[sz]ed|someone else/i },
      { name: "Not logged in", pattern: /not logged|logged[- ]out|unauthenticated|anonymous|guest/i },
    ],
    expectedAnalysisTopics: [
      { name: "Refund / payment handling", pattern: /refund|payment|charge/i },
      { name: "What 'fulfillment' means / start of window", pattern: /fulfil|start|time ?zone|server time|placed/i },
      { name: "Partial cancellation", pattern: /partial|some items|individual item/i },
    ],
  },
  {
    code: "B-03",
    title: "Profile picture upload",
    description:
      "As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.",
    expectedScenarios: [
      { name: "Valid JPG/PNG upload", pattern: /valid (jpe?g|png|image|file)|upload (a )?(jpe?g|png)/i },
      { name: "Unsupported format", pattern: /gif|bmp|pdf|unsupported|invalid (file )?(type|format)|other format/i },
      { name: "Size boundary (5 MB)", pattern: /exactly 5|5(\.0)? ?mb|boundary|4\.9|5\.1|limit/i },
      { name: "File larger than 5 MB", pattern: /larger|exceed|over 5|more than 5|too large|6 ?mb/i },
      { name: "Empty or corrupted file", pattern: /corrupt|empty|0 ?(bytes|kb)|zero[- ]byte|damaged/i },
      { name: "Disguised file type", pattern: /extension|renamed|mime|disguis|spoof/i },
    ],
    expectedAnalysisTopics: [
      { name: "Image dimensions / cropping", pattern: /dimension|resolution|crop|resize|pixel/i },
      { name: "Replacing / deleting the picture", pattern: /replace|delete|remove|previous|existing/i },
      { name: "Visibility / privacy", pattern: /visib|privacy|who can see|public/i },
    ],
  },
  {
    code: "B-04",
    heldOut: true,
    title: "SMS login code",
    description:
      "As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.",
    expectedScenarios: [
      { name: "Correct code accepted", pattern: /(correct|valid) (one-time )?code|enter(s|ing)? the (received|correct) code/i },
      { name: "Wrong code rejected", pattern: /wrong|incorrect|invalid code|mismatch/i },
      { name: "Expired code", pattern: /expir/i },
      { name: "Code reused", pattern: /reus|already used|used (twice|again)|second time/i },
      { name: "Too many attempts / lockout", pattern: /too many|attempt|lock|brute/i },
      { name: "Code format boundary (5/7 digits, letters)", pattern: /5[- ]digit|7[- ]digit|fewer|more than 6|letters|non-?numeric|format/i },
    ],
    expectedAnalysisTopics: [
      { name: "Code validity period", pattern: /expir|valid for|validity|lifetime/i },
      { name: "Attempt limit / lockout", pattern: /attempt|lock|brute|rate/i },
      { name: "SMS delivery problems / fallback", pattern: /deliver|not received|resend|fallback|alternative|phone number/i },
    ],
  },
  {
    code: "B-05",
    heldOut: true,
    title: "Cart item quantity",
    description: "As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.",
    expectedScenarios: [
      { name: "Increase / decrease quantity", pattern: /increase|decrease|change (the )?quantity|update (the )?quantity/i },
      { name: "Quantity zero / remove item", pattern: /\bzero\b|\b0\b|remov/i },
      { name: "Negative or non-numeric quantity", pattern: /negative|-1|non-?numeric|letters|decimal|invalid quantity/i },
      { name: "More than available stock", pattern: /stock|inventory|availab/i },
      { name: "Maximum quantity limit", pattern: /max(imum)?|upper limit|limit per|large quantity/i },
      { name: "Totals recalculated", pattern: /total|subtotal|price/i },
    ],
    expectedAnalysisTopics: [
      { name: "Stock availability", pattern: /stock|inventory|availab/i },
      { name: "Allowed range / maximum", pattern: /max(imum)?|minimum|range|limit/i },
      { name: "Price / total recalculation", pattern: /price|total|discount/i },
    ],
  },
];
