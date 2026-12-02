import type { AnalysisIssue, AnalysisResult, GeneratedTestCase } from "../../domain";
import type { RequirementInput } from "../prompts";
import type { AIProvider } from "../types";

/**
 * DEMO MODE — deterministic, rule-based generator used when no AI provider is configured.
 * It is NOT an AI model: it parses the user-story template and applies keyword-triggered rules
 * for a few common domains (password reset, time windows, order cancellation, file upload,
 * signed-in actors, search) plus generic checks. Everything it produces is labelled "demo" in the
 * UI, in the database (source = 'demo') and in exports. Requirements outside these rules get
 * generic output.
 */

// ---------- story parsing ----------

interface Story {
  actor: string;
  /** Goal clause in third person, e.g. "reset their password using their email address". */
  goal: string | null;
  benefit: string | null;
  text: string;
  lower: string;
}

const STORY_EN = /\bas an? ([^,.]+?),?\s+i (?:want|need|would like|should be able)(?: to)?\s+(.+?)(?:,?\s+so that\s+(.+?))?\s*(?:\.|$)/i;
const STORY_UK = /\bяк ([^,.]+?),?\s+я хочу\s+(.+?)(?:,?\s+щоб\s+(.+?))?\s*(?:\.|$)/i;

const thirdPerson = (s: string) =>
  s
    .replace(/\bmy\b/gi, "their")
    .replace(/\bmyself\b/gi, "themselves")
    .replace(/\bme\b/gi, "them")
    .replace(/\bI am\b/g, "they are")
    .replace(/\bI\b/g, "they")
    .trim();

function parseStory(req: RequirementInput): Story {
  const text = `${req.title}\n${req.description}`;
  const m = req.description.match(STORY_EN) ?? req.description.match(STORY_UK);
  return {
    actor: m ? m[1].trim() : "user",
    goal: m ? thirdPerson(m[2]) : null,
    benefit: m?.[3] ? thirdPerson(m[3]) : null,
    text,
    lower: text.toLowerCase(),
  };
}

// ---------- vague wording ----------

/** Vague term → what must be clarified. Longer phrases are matched first. */
const VAGUE: Record<string, string> = {
  "some time": "exact duration",
  "a while": "exact duration",
  "as soon as possible": "maximum time",
  "user-friendly": "measurable usability criterion",
  "as needed": "conditions",
  "if possible": "whether this is required",
  "etc": "complete list",
  fast: "maximum response time",
  quickly: "maximum time",
  quick: "maximum time",
  soon: "deadline",
  easy: "measurable usability criterion",
  easily: "measurable usability criterion",
  simple: "measurable criterion",
  intuitive: "measurable usability criterion",
  appropriate: "which exactly",
  adequate: "measurable criterion",
  reasonable: "exact value",
  efficient: "measurable performance target",
  secure: "concrete security requirements",
  securely: "concrete security requirements",
  robust: "failure conditions to handle",
  flexible: "which variations",
  several: "exact number",
  many: "exact number",
  few: "exact number",
  some: "which / how many",
  normally: "exceptions",
  usually: "exceptions",
  large: "size limit",
  small: "size limit",
  швидко: "максимальний час",
  зручно: "вимірюваний критерій",
  зручний: "вимірюваний критерій",
  просто: "вимірюваний критерій",
  інтуїтивно: "вимірюваний критерій",
  відповідний: "який саме",
  безпечно: "конкретні вимоги безпеки",
  декілька: "точна кількість",
  кілька: "точна кількість",
  деякі: "які саме",
  тощо: "повний перелік",
  "за потреби": "умови",
  "якщо можливо": "чи це обов'язково",
  зазвичай: "винятки",
};
const VAGUE_TERMS = Object.keys(VAGUE).sort((a, b) => b.length - a.length);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const VAGUE_RE = new RegExp(`(?<![\\p{L}-])(${VAGUE_TERMS.map(escapeRe).join("|")})(?![\\p{L}-])`, "giu");

function findVagueTerms(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(VAGUE_RE)) found.add(m[1].toLowerCase());
  return [...found];
}

/** Inserts "[TBD: …]" right after the first occurrence of every vague term. */
function annotateVague(text: string): string {
  const seen = new Set<string>();
  return text.replace(VAGUE_RE, (match: string) => {
    const key = match.toLowerCase();
    if (seen.has(key)) return match;
    seen.add(key);
    return `${match} [TBD: ${VAGUE[key]}]`;
  });
}

// ---------- domain rules ----------

interface Rule {
  topic: string;
  issues: AnalysisIssue[];
  questions: string[];
  assumptions: string[];
  /** Lines appended to the improved wording under "To be clarified". */
  clarify: string[];
  criteria: string[];
  cases: GeneratedTestCase[];
}

type Ctx = Story & { subject: string };

const tc = (c: Omit<GeneratedTestCase, "testData" | "basedOnAssumption"> & Partial<GeneratedTestCase>): GeneratedTestCase => ({
  testData: "",
  basedOnAssumption: false,
  ...c,
});

function passwordReset(x: Ctx): Rule | null {
  if (!/(reset|forgot|forgotten|recover|change)\W+(?:\w+\W+){0,3}password|password\W+(?:\w+\W+){0,2}(reset|recovery)/i.test(x.text)) return null;
  const pre = [`An account of the ${x.actor} exists with a verified email address`, "The email inbox of that account is accessible"];
  return {
    topic: "password reset",
    issues: [
      { category: "missing_information", severity: "high", excerpt: "", description: "The validity period of the reset link is not specified." },
      { category: "unclear_business_rule", severity: "high", excerpt: "", description: "It is not stated whether a reset link is single-use or whether a new request invalidates earlier links." },
      { category: "missing_information", severity: "medium", excerpt: "", description: "Password rules (length, complexity, reuse of old passwords) for the new password are not defined." },
      { category: "edge_case", severity: "medium", excerpt: "", description: "The response for an email address that is not registered is not described (risk of account enumeration)." },
      { category: "missing_information", severity: "low", excerpt: "", description: "No limit on repeated reset requests (rate limiting) is mentioned." },
    ],
    questions: [
      "How long is the reset link valid?",
      "Is the link single-use, and does a new request invalidate older links?",
      "Which password policy applies to the new password?",
      "What is shown when the email address is not registered?",
      "How many reset requests are allowed per hour?",
      "Should other active sessions be signed out after the reset?",
    ],
    assumptions: ["The reset link is sent to the email address stored for the account.", "A reset link expires after a limited time and can be used only once."],
    clarify: [
      "Reset link validity: [TBD: duration]",
      "Link reuse / older links after a new request: [TBD]",
      "Password policy for the new password: [TBD]",
      "Message for an unregistered email address: [TBD]",
      "Limit on reset requests: [TBD]",
    ],
    criteria: [
      `Given a registered email address, when the ${x.actor} requests a password reset, then a reset link is sent to that address.`,
      "Given a valid, unused reset link, when a new password that meets the password policy is set, then the password is changed and the user can sign in with it while the old password no longer works.",
      "Given an expired or already used reset link, when it is opened, then the reset is refused and a new link can be requested. (Assumption: links expire and are single-use.)",
      "Given an email address that is not registered, when a reset is requested, then no email is sent and the response does not reveal whether the account exists. (Assumption.)",
    ],
    cases: [
      tc({
        title: "Reset the password with a registered email address",
        description: "Main flow: request a reset link and set a new password.",
        type: "positive", priority: "high", preconditions: pre,
        steps: ["Open the \"Forgot password\" page", "Enter the email address of the existing account", "Submit the request", "Open the reset link from the received email", "Enter and confirm a new password that meets the policy", "Sign in with the new password"],
        expectedResult: "A reset email arrives, the password is changed, sign-in with the new password succeeds and the old password is rejected.",
        testData: "Email: registered.user@example.com; new password: [TBD: valid per policy]",
      }),
      tc({
        title: "Request a reset for an unregistered email address",
        description: "No reset link is issued for an unknown address.",
        type: "negative", priority: "high", preconditions: ["No account exists for the email address used"],
        steps: ["Open the \"Forgot password\" page", "Enter an email address that has no account", "Submit the request"],
        expectedResult: "No reset email is sent; the message shown does not reveal whether the account exists [TBD: exact message].",
        testData: "Email: unknown.user@example.com", basedOnAssumption: true,
      }),
      tc({
        title: "Reject an invalid email address format",
        description: "Input validation of the email field.",
        type: "validation", priority: "medium", preconditions: [],
        steps: ["Open the \"Forgot password\" page", "Enter a malformed email address", "Submit the request"],
        expectedResult: "A validation message is shown and no request is sent.",
        testData: "\"user@\", \"user.example.com\", empty value",
      }),
      tc({
        title: "Open an expired reset link",
        description: "The link must stop working after its validity period.",
        type: "edge_case", priority: "high", preconditions: [...pre, "A reset link was requested and its validity period [TBD] has passed"],
        steps: ["Request a reset link", "Wait until the validity period has passed", "Open the link"],
        expectedResult: "The reset page reports that the link has expired and offers to request a new one; the password is unchanged.",
        basedOnAssumption: true,
      }),
      tc({
        title: "Reuse a reset link that was already used",
        description: "A reset link must not work a second time.",
        type: "edge_case", priority: "high", preconditions: [...pre, "The password was already reset with the link"],
        steps: ["Open the same reset link again", "Try to set another new password"],
        expectedResult: "The link is rejected as already used and the password is not changed.",
        basedOnAssumption: true,
      }),
      tc({
        title: "Set a new password that violates the password policy",
        description: "Weak passwords are rejected on the reset page.",
        type: "validation", priority: "medium", preconditions: [...pre, "A valid reset link is open"],
        steps: ["Enter a password that does not meet the policy (e.g. too short)", "Confirm it", "Submit"],
        expectedResult: "The password is rejected with a message explaining the rules; the old password remains valid.",
        testData: "\"123\", \"password\"", basedOnAssumption: true,
      }),
      tc({
        title: "Repeated reset requests are rate-limited",
        description: "Protects against abuse of the reset function.",
        type: "security", priority: "medium", preconditions: pre,
        steps: ["Submit reset requests for the same address many times in a short period"],
        expectedResult: "After the allowed number of requests [TBD], further requests are throttled and no more emails are sent.",
        basedOnAssumption: true,
      }),
      tc({
        title: "Email service unavailable when a reset is requested",
        description: "Failure of the mail service is handled gracefully.",
        type: "error_handling", priority: "medium", preconditions: ["The email service can be made unavailable in the test environment"],
        steps: ["Make the email service unavailable", "Request a password reset for a registered address"],
        expectedResult: "The user sees an understandable error or a retry notice; no partial state is stored.",
        basedOnAssumption: true,
      }),
    ],
  };
}

const UNIT = String.raw`(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|хвилин\w*|годин\w*|дн\w*)`;
const WINDOW_RE = new RegExp(String.raw`\b(within|in less than|no later than|up to|протягом|впродовж)\s+(\d+)\s*` + UNIT, "i");

function timeWindow(x: Ctx): Rule | null {
  const m = x.text.match(WINDOW_RE);
  if (!m) return null;
  const n = Number(m[2]);
  const unit = m[3].toLowerCase();
  const limit = `${n} ${unit}`;
  const limitAdj = `${n}-${unit.replace(/s$/, "")}`;
  const action = x.goal ? x.goal.split(/\s+within\b|\s+протягом\b/i)[0] : "perform the action";
  const after = /^min/.test(unit) ? `${n} min 1 s` : `${n} ${unit} + 1 unit`;
  const before = /^min/.test(unit) ? `${n - 1} min 59 s` : `just under ${limit}`;
  return {
    topic: "time window",
    issues: [
      { category: "unclear_business_rule", severity: "high", excerpt: m[0], description: `It is not stated from which event the ${limit} are measured or whether exactly ${limit} is still allowed.` },
      { category: "missing_information", severity: "low", excerpt: "", description: "The clock (server time, time zone) used to measure the time window is not specified." },
    ],
    questions: [
      `From which event does the ${limitAdj} window start?`,
      `Is the action still allowed at exactly ${limit}?`,
      "What does the user see once the window has closed?",
    ],
    assumptions: ["The time window is measured with server time."],
    clarify: [`Start of the ${limitAdj} window: [TBD: event]`, `Exactly ${limit} allowed: [TBD: yes/no]`],
    criteria: [
      `Given less than ${limit} have passed, when the ${x.actor} tries to ${action}, then it succeeds.`,
      `Given more than ${limit} have passed, when the ${x.actor} tries to ${action}, then it is refused with an explanation.`,
    ],
    cases: [
      tc({
        title: `${cap(action)} well within the ${limitAdj} window`,
        description: "Main flow inside the allowed time window.",
        type: "positive", priority: "high", preconditions: [`The ${x.actor} is signed in`],
        steps: ["Create the item the time window applies to", `Wait clearly less than ${limit}`, `${cap(action)}`],
        expectedResult: "The action succeeds and its result is shown.",
      }),
      tc({
        title: `${cap(action)} just before the ${limitAdj} limit`,
        description: "Boundary value just inside the limit.",
        type: "boundary", priority: "high", preconditions: [`The ${x.actor} is signed in`],
        steps: ["Create the item", `Wait until ${before} have passed`, `${cap(action)}`],
        expectedResult: "The action succeeds.",
        testData: `Elapsed time: ${before}`,
      }),
      tc({
        title: `${cap(action)} at exactly ${limit}`,
        description: "Boundary value at the limit — inclusive or exclusive is not specified.",
        type: "boundary", priority: "medium", preconditions: [`The ${x.actor} is signed in`],
        steps: ["Create the item", `Wait exactly ${limit}`, `${cap(action)}`],
        expectedResult: "Behaviour matches the clarified rule [TBD: allowed or refused at exactly the limit].",
        testData: `Elapsed time: ${limit}`, basedOnAssumption: true,
      }),
      tc({
        title: `${cap(action)} after the ${limitAdj} window has passed`,
        description: "The action is refused outside the window.",
        type: "negative", priority: "high", preconditions: [`The ${x.actor} is signed in`],
        steps: ["Create the item", `Wait until ${after} have passed`, `Try to ${action}`],
        expectedResult: "The action is refused with an explanation that the time window has passed; nothing is changed.",
        testData: `Elapsed time: ${after}`,
      }),
    ],
  };
}

function orderCancellation(x: Ctx): Rule | null {
  if (!/\bcancel\w*/i.test(x.text) || !/\b(order|booking|reservation|subscription|purchase)s?\b|замовлен/i.test(x.text)) return null;
  const item = (x.text.match(/\b(order|booking|reservation|subscription|purchase)\b/i)?.[1] ?? "order").toLowerCase();
  const a = /^[aeiou]/.test(item) ? "an" : "a";
  const pre = [`The ${x.actor} is signed in`, `The ${x.actor} has a recently placed ${item}`];
  return {
    topic: `${item} cancellation`,
    issues: [
      { category: "missing_information", severity: "high", excerpt: "", description: `Refund or payment handling after cancelling the ${item} is not described.` },
      { category: "unclear_business_rule", severity: "medium", excerpt: "", description: `Which ${item} states allow cancellation (e.g. paid, packed, shipped) is not defined${/fulfil/i.test(x.text) ? "; \"fulfillment\" is not defined" : ""}.` },
      { category: "missing_information", severity: "medium", excerpt: "", description: `Partial cancellation (only some items of the ${item}) is not addressed.` },
    ],
    questions: [
      "Is the payment refunded automatically, and how long does the refund take?",
      `Which ${item} states can still be cancelled?`,
      `Can a single item of the ${item} be cancelled?`,
      "Is a cancellation confirmation (e.g. email) sent?",
    ],
    assumptions: [`Only the ${x.actor} who placed the ${item} can cancel it.`],
    clarify: [`Refund handling: [TBD]`, `Cancellable ${item} states: [TBD]`, `Partial cancellation: [TBD: allowed?]`],
    criteria: [`Given ${a} ${item} that has already been shipped, when the ${x.actor} tries to cancel it, then the cancellation is refused. (Assumption.)`],
    cases: [
      tc({
        title: `Cancel ${a} ${item} that has already been shipped`,
        description: `A ${item} in fulfillment or shipped cannot be cancelled.`,
        type: "business_logic", priority: "high", preconditions: [...pre, `The ${item} has already been shipped`],
        steps: [`Open the ${item} details`, `Try to cancel the ${item}`],
        expectedResult: `Cancellation is refused with an explanation; the ${item} status is unchanged.`,
        basedOnAssumption: true,
      }),
      tc({
        title: `Cancel ${a} ${item} that is already cancelled`,
        description: "Repeated cancellation has no further effect.",
        type: "edge_case", priority: "medium", preconditions: [...pre, `The ${item} is already cancelled`],
        steps: [`Open the cancelled ${item}`, "Try to cancel it again (also via a repeated request)"],
        expectedResult: "No second cancellation or refund is triggered; the user is informed it is already cancelled.",
        basedOnAssumption: true,
      }),
      tc({
        title: `Try to cancel another customer's ${item}`,
        description: "Access control on cancellation.",
        type: "security", priority: "high", preconditions: [`Two customer accounts exist, each with a ${item}`],
        steps: ["Sign in as customer A", `Send a cancellation request for customer B's ${item} (e.g. by changing the ${item} ID)`],
        expectedResult: `The request is refused (not found / forbidden) and customer B's ${item} is unchanged.`,
      }),
    ],
  };
}

function fileUpload(x: Ctx): Rule | null {
  if (!/\b(upload|attach)\w*|завантаж/i.test(x.text)) return null;
  const formats = [...new Set([...x.text.matchAll(/\b(jpe?g|png|gif|webp|svg|pdf|docx?|xlsx?|csv|mp4)\b/gi)].map((m) => m[1].toUpperCase().replace("JPEG", "JPG")))];
  const size = x.text.match(/(\d+(?:\.\d+)?)\s*(kb|mb|gb|кб|мб)\b/i);
  const limit = size ? `${size[1]} ${size[2].toUpperCase()}` : null;
  const what = /picture|photo|image|avatar|фото/i.test(x.text) ? "image" : "file";
  const cases: GeneratedTestCase[] = [];
  for (const f of formats.slice(0, 2))
    cases.push(tc({
      title: `Upload a valid ${f} ${what}`,
      description: `Accepted format ${f}${limit ? ` below ${limit}` : ""}.`,
      type: "positive", priority: "high", preconditions: [`The ${x.actor} is signed in`],
      steps: ["Open the upload dialog", `Choose a valid ${f} ${what}${limit ? ` smaller than ${limit}` : ""}`, "Confirm the upload"],
      expectedResult: `The ${what} is uploaded and displayed.`,
      testData: `sample.${f.toLowerCase()}${limit ? ` (1 MB)` : ""}`,
    }));
  if (!formats.length)
    cases.push(tc({
      title: `Upload a valid ${what}`, description: "Main upload flow.", type: "positive", priority: "high",
      preconditions: [`The ${x.actor} is signed in`], steps: ["Open the upload dialog", `Choose a valid ${what}`, "Confirm the upload"],
      expectedResult: `The ${what} is uploaded and displayed.`, basedOnAssumption: true,
    }));
  if (formats.length)
    cases.push(tc({
      title: "Reject an unsupported file format",
      description: `Only ${formats.join(", ")} are allowed.`,
      type: "negative", priority: "high", preconditions: [`The ${x.actor} is signed in`],
      steps: ["Open the upload dialog", "Choose a file in another format", "Confirm the upload"],
      expectedResult: `The upload is refused with a message listing the allowed formats (${formats.join(", ")}).`,
      testData: ["GIF", "BMP", "PDF"].filter((f) => !formats.includes(f)).slice(0, 2).map((f) => `sample.${f.toLowerCase()}`).join(", "),
    }));
  if (limit && size) {
    cases.push(tc({
      title: `Upload ${an(what)} ${what} of exactly ${limit}`,
      description: "Boundary value at the size limit.",
      type: "boundary", priority: "medium", preconditions: [`The ${x.actor} is signed in`],
      steps: [`Choose ${an(what)} ${what} of exactly ${limit}`, "Confirm the upload"],
      expectedResult: "Behaviour matches the clarified rule [TBD: is exactly the limit allowed?]; values just below the limit are accepted.",
      testData: `${limit} exactly; ${Number(size[1]) - 0.1} ${size[2].toUpperCase()}`, basedOnAssumption: true,
    }));
    cases.push(tc({
      title: `Reject ${an(what)} ${what} larger than ${limit}`,
      description: "Files over the size limit are refused.",
      type: "negative", priority: "high", preconditions: [`The ${x.actor} is signed in`],
      steps: [`Choose ${an(what)} ${what} slightly larger than ${limit}`, "Confirm the upload"],
      expectedResult: `The upload is refused with a message stating the ${limit} limit; the previous ${what} is kept.`,
      testData: `${Number(size[1]) + 0.1} ${size[2].toUpperCase()}`,
    }));
  }
  cases.push(
    tc({
      title: `Upload an empty or corrupted ${what}`,
      description: "Damaged files must not be stored.",
      type: "edge_case", priority: "medium", preconditions: [`The ${x.actor} is signed in`],
      steps: [`Choose a 0-byte file or a corrupted ${what} with an allowed extension`, "Confirm the upload"],
      expectedResult: "The upload is refused with a clear message.",
      testData: `empty.${(formats[0] ?? "jpg").toLowerCase()} (0 bytes)`, basedOnAssumption: true,
    }),
    tc({
      title: "Reject a file whose content does not match its extension",
      description: "Renamed files (e.g. an executable renamed to .jpg) are detected.",
      type: "security", priority: "high", preconditions: [`The ${x.actor} is signed in`],
      steps: [`Rename a non-${what} file to an allowed extension`, "Upload it"],
      expectedResult: "The file is rejected based on its actual content (MIME type).",
      testData: `script.exe renamed to photo.${(formats[0] ?? "jpg").toLowerCase()}`, basedOnAssumption: true,
    }),
  );
  return {
    topic: "file upload",
    issues: [
      ...(what === "image"
        ? [{ category: "missing_information" as const, severity: "medium" as const, excerpt: "", description: "Image dimensions, cropping or resizing are not specified." }]
        : []),
      { category: "missing_information", severity: "medium", excerpt: "", description: `What happens to a previously uploaded ${what} (replace / delete) is not described.` },
      ...(/other users|public|recogni|share/i.test(x.text)
        ? [{ category: "unclear_business_rule" as const, severity: "low" as const, excerpt: "", description: `Who can see the uploaded ${what} (visibility / privacy) is not defined.` }]
        : []),
      ...(limit ? [{ category: "unclear_business_rule" as const, severity: "low" as const, excerpt: size![0], description: `It is not stated whether a file of exactly ${limit} is accepted.` }] : []),
    ],
    questions: [
      ...(what === "image" ? ["Are there minimum/maximum image dimensions; is the image cropped or resized?"] : []),
      `Can the ${what} be replaced or deleted later?`,
      `Who can see the uploaded ${what}?`,
      ...(limit ? [`Is a file of exactly ${limit} accepted?`] : ["What is the maximum file size?"]),
    ],
    assumptions: ["The file type is checked by content, not only by extension."],
    clarify: [
      ...(what === "image" ? ["Image dimensions / cropping: [TBD]"] : []),
      `Replacing / deleting an existing ${what}: [TBD]`,
      `Visibility of the ${what}: [TBD]`,
      ...(limit ? [] : ["Maximum file size: [TBD]"]),
    ],
    criteria: [
      `Given ${formats.length ? an(formats[0]) : "a"} ${formats.join(" or ") || "supported"} ${what}${limit ? ` up to ${limit}` : ""}, when the ${x.actor} uploads it, then it is stored and displayed.`,
      `Given a file in another format${limit ? ` or larger than ${limit}` : ""}, when it is uploaded, then it is refused with a message and nothing changes.`,
    ],
    cases,
  };
}

function signedInActor(x: Ctx): Rule | null {
  if (!/logged[- ]in|signed[- ]in|authenticated|авторизован/i.test(x.text)) return null;
  return {
    topic: "authentication",
    issues: [],
    questions: [],
    assumptions: [],
    clarify: [],
    criteria: [`Given a visitor who is not signed in, when they try to ${x.goal ? shortGoal(x.goal) : "use the feature"}, then they are asked to sign in and nothing is changed.`],
    cases: [
      tc({
        title: `Not logged in: ${x.goal ? `try to ${shortGoal(x.goal)}` : "access the feature"}`,
        description: `The requirement limits the action to a ${x.actor}.`,
        type: "security", priority: "high", preconditions: ["The user is not signed in (logged-out session)"],
        steps: ["Open the feature without signing in (or call its endpoint directly)", "Attempt the action"],
        expectedResult: "The user is redirected to sign in (or receives 401) and no data is changed.",
      }),
    ],
  };
}

function search(x: Ctx): Rule | null {
  if (!/\b(search|find|look up|filter)\w*|пошук|знайти/i.test(x.text)) return null;
  return {
    topic: "search",
    issues: [{ category: "missing_information", severity: "medium", excerpt: "", description: "Which fields are searched, matching rules (case, partial words) and result ordering are not specified." }],
    questions: ["Which fields are searched?", "Is the search case-insensitive and does it match partial words?", "How are results sorted and paginated?"],
    assumptions: [],
    clarify: ["Searched fields and matching rules: [TBD]", "Sorting / pagination of results: [TBD]"],
    criteria: ["Given a query with no matches, when the user searches, then an empty-state message is shown."],
    cases: [
      tc({ title: "Search with a query that matches existing items", description: "Main search flow.", type: "positive", priority: "high", preconditions: ["Items matching the query exist"], steps: ["Open the search", "Enter a query that matches known items", "Run the search"], expectedResult: "Matching items are listed.", basedOnAssumption: true }),
      tc({ title: "Search with no matching results", description: "Empty result handling.", type: "negative", priority: "medium", preconditions: [], steps: ["Enter a query that matches nothing", "Run the search"], expectedResult: "An empty-state message is shown; no error occurs.", testData: "zzzz-no-match" }),
      tc({ title: "Search with an empty query or only special characters", description: "Input edge cases.", type: "edge_case", priority: "medium", preconditions: [], steps: ["Run the search with an empty query", "Run it with special characters"], expectedResult: "The input is handled safely (validation message or all results) [TBD]; no error occurs.", testData: "\"\", \"%_'\\\"<>\"", basedOnAssumption: true }),
    ],
  };
}

const NUMERIC_LIMIT = /\b(max(?:imum)?|at most|up to|no more than|at least|min(?:imum)?|не більше|щонайменше)\s+(\d+)\s*([a-zа-яіїє%]+)?/i;

function numericLimit(x: Ctx, already: boolean): Rule | null {
  const m = x.text.match(NUMERIC_LIMIT);
  if (!m || already) return null;
  const n = Number(m[2]);
  const unit = m[3] ?? "";
  const isMax = !/least|min|щонайменше/i.test(m[1]);
  const outside = isMax ? n + 1 : n - 1;
  return {
    topic: "numeric limit",
    issues: [{ category: "unclear_business_rule", severity: "low", excerpt: m[0], description: `Behaviour for values outside the limit (${m[0]}) is not described.` }],
    questions: [`What happens when the value is ${outside}${unit ? ` ${unit}` : ""}?`],
    assumptions: [],
    clarify: [],
    criteria: [`Given a value of ${outside}${unit ? ` ${unit}` : ""}, when it is submitted, then it is refused with a message.`],
    cases: [
      tc({ title: `Value exactly at the limit (${n}${unit ? ` ${unit}` : ""})`, description: "Boundary value at the stated limit.", type: "boundary", priority: "medium", preconditions: [], steps: [`Submit the value ${n}`], expectedResult: "The value is accepted.", testData: `${n}` }),
      tc({ title: `Value just outside the limit (${outside}${unit ? ` ${unit}` : ""})`, description: "Boundary value outside the stated limit.", type: "boundary", priority: "medium", preconditions: [], steps: [`Submit the value ${outside}`], expectedResult: "The value is refused with a message.", testData: `${outside}` }),
    ],
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const an = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");
/** Goal without qualifiers, e.g. "reset their password using their email address" -> "reset their password". */
const shortGoal = (goal: string) =>
  goal.replace(/\s*\([^)]*\)/g, "").split(/\s+(?:within|in less than|before|after|using|via|by|from|so that)\b/i)[0].trim();
/** Outcome clause from "so that …", e.g. "they can regain access" or "other users can recognise them". */
const outcome = (benefit: string) => benefit.trim();
const NUMBER_PATTERN = /\d/;
const AC_PATTERN = /acceptance criteria|given\b.*\bwhen\b.*\bthen|критерії приймання|за умови/i;
const ERROR_PATTERN = /error|fail|invalid|reject|помилк|невірн|недійсн/i;

function applyRules(req: RequirementInput): { story: Story; rules: Rule[] } {
  const story = parseStory(req);
  const x: Ctx = { ...story, subject: `the ${story.actor}` };
  const upload = fileUpload(x);
  const window = timeWindow(x);
  const rules = [passwordReset(x), window, orderCancellation(x), upload, signedInActor(x), search(x), numericLimit(x, !!upload || !!window)].filter(
    (r): r is Rule => r !== null,
  );
  return { story, rules };
}

const unique = (xs: string[]) => [...new Set(xs)];

// ---------- analysis ----------

export function demoAnalysis(req: RequirementInput): AnalysisResult {
  const { story, rules } = applyRules(req);
  const issues: AnalysisIssue[] = [];
  const vague = findVagueTerms(story.text);

  for (const term of vague.slice(0, 5))
    issues.push({ category: "ambiguity", severity: "medium", excerpt: term, description: `"${term}" is not measurable; a tester cannot derive a pass/fail criterion from it.` });
  issues.push(...rules.flatMap((r) => r.issues));
  if (!NUMBER_PATTERN.test(req.description))
    issues.push({ category: "missing_information", severity: "medium", excerpt: "", description: "No numeric limits are stated (lengths, time limits, quantities), so boundary values cannot be derived." });
  if (!AC_PATTERN.test(story.text))
    issues.push({ category: "missing_acceptance_criteria", severity: "high", excerpt: "", description: "The requirement has no explicit acceptance criteria." });
  if (!ERROR_PATTERN.test(story.text) && rules.length === 0)
    issues.push({ category: "edge_case", severity: "medium", excerpt: "", description: "Behaviour for invalid input and failures is not described." });
  if (story.goal && !rules.some((r) => r.topic === "authentication") && story.actor !== "user")
    issues.push({ category: "missing_precondition", severity: "low", excerpt: story.actor, description: `It is not stated how the system verifies that the actor is a "${story.actor}" or what other roles may do.` });

  const topics = rules.map((r) => r.topic);
  const clarify = unique([
    ...rules.flatMap((r) => r.clarify),
    ...(ERROR_PATTERN.test(story.text) || rules.length ? [] : ["Behaviour for invalid input and failures: [TBD]"]),
    ...(story.goal ? [] : ["Actor and permitted roles: [TBD]"]),
  ]);
  const improved = annotateVague(req.description.trim()) + (clarify.length ? `\n\nTo be clarified:\n${clarify.map((c) => `- ${c}`).join("\n")}` : "");

  const mainCriterion = story.goal
    ? `Given the ${story.actor} is allowed to use the feature, when they ${shortGoal(story.goal)}, then ${story.benefit ? outcome(story.benefit) : "the result is confirmed to them [TBD: observable outcome]"}.`
    : "Given valid input, when the user completes the action, then the result is confirmed [TBD: observable outcome].";

  return {
    summary:
      `Rule-based demo check of ${req.code} "${req.title}"` +
      (topics.length ? ` — recognised topics: ${topics.join(", ")}` : " — no specific topic rule matched, generic checks only") +
      `. ${issues.length} potential issue(s) flagged by keyword rules. This is not a semantic AI analysis; configure an AI provider for one.`,
    issues: issues.slice(0, 12),
    questions: unique([
      ...rules.flatMap((r) => r.questions),
      ...(rules.length ? [] : ["What exactly should happen when the user provides invalid or incomplete input?"]),
      ...(NUMBER_PATTERN.test(req.description) || rules.length ? [] : ["Are there limits (length, count, time) that apply to this functionality?"]),
      story.goal ? "Which other roles may or may not perform this action?" : "Which user roles are allowed to perform this action?",
    ]).slice(0, 10),
    assumptions: unique([...rules.flatMap((r) => r.assumptions), "The feature is used through the application's standard web interface."]),
    improvedRequirement: improved,
    acceptanceCriteria: unique([
      mainCriterion,
      ...rules.flatMap((r) => r.criteria),
      ...(rules.length ? [] : ["Given invalid input, when the user submits it, then a clear validation message is shown and no data is changed."]),
    ]).slice(0, 8),
  };
}

// ---------- test cases ----------

export function demoTestCases(req: RequirementInput): GeneratedTestCase[] {
  const { story, rules } = applyRules(req);
  const goal = story.goal ? shortGoal(story.goal) : `use "${req.title}"`;
  const pre = [`The ${story.actor} can access the feature`];
  const cases = rules.flatMap((r) => r.cases);
  const has = (type: GeneratedTestCase["type"]) => cases.some((c) => c.type === type);

  if (!has("positive"))
    cases.unshift(tc({
      title: story.goal ? `${cap(story.actor)} can ${goal}` : `Main flow: ${req.title}`,
      description: story.benefit ? `Main flow, so that ${story.benefit}.` : "Main success scenario.",
      type: "positive", priority: "high", preconditions: pre,
      steps: ["Open the feature", "Provide valid input for the action", "Confirm"],
      expectedResult: story.benefit ? `The action succeeds, so that ${outcome(story.benefit)}.` : "The action succeeds and the outcome is visible.",
    }));
  if (!has("negative"))
    cases.push(tc({
      title: story.goal ? `Invalid input when trying to ${goal}` : `Invalid input in "${req.title}"`,
      description: "Invalid input is rejected with a clear message.",
      type: "negative", priority: "high", preconditions: pre,
      steps: ["Open the feature", "Provide invalid input", "Confirm"],
      expectedResult: "A validation message is shown and no data is changed.",
      basedOnAssumption: true,
    }));
  if (!has("validation") && rules.length === 0)
    cases.push(tc({
      title: story.goal ? `Required input missing when trying to ${goal}` : `Required input missing in "${req.title}"`,
      description: "Mandatory input is checked.",
      type: "validation", priority: "medium", preconditions: pre,
      steps: ["Open the feature", "Leave the required input empty", "Confirm"],
      expectedResult: "The missing input is highlighted and the action does not proceed.",
      testData: "Empty values", basedOnAssumption: true,
    }));
  if (!has("edge_case"))
    cases.push(tc({
      title: `Submit "${req.title}" twice in quick succession`,
      description: "Double submission must not create duplicates.",
      type: "edge_case", priority: "medium", preconditions: pre,
      steps: ["Prepare valid input", "Submit twice quickly (double click or repeated request)"],
      expectedResult: "The action is processed once; no duplicate records or side effects occur.",
      basedOnAssumption: true,
    }));
  if (!has("boundary"))
    cases.push(tc({
      title: story.goal ? `Input length at the limit when trying to ${goal}` : `Input length at the limit in "${req.title}"`,
      description: "Boundary values for the main input; the limit is not stated in the requirement.",
      type: "boundary", priority: "low", preconditions: pre,
      steps: ["Enter input of maximum allowed length", "Repeat with one character more"],
      expectedResult: "Input at the limit is accepted; longer input is refused with a message.",
      testData: "[TBD: maximum length] and maximum + 1", basedOnAssumption: true,
    }));
  if (!has("security") && /\bmy\b|their|own|account|profile|personal|admin|role/i.test(story.text))
    cases.push(tc({
      title: story.goal ? `Unauthorised user tries to ${goal}` : `Unauthorised access to "${req.title}"`,
      description: "Users without permission cannot perform the action.",
      type: "security", priority: "high", preconditions: ["A user without the required role or session exists"],
      steps: ["Sign in as a user without permission (or do not sign in)", "Attempt the action"],
      expectedResult: "Access is denied and no data is changed.",
      basedOnAssumption: true,
    }));
  if (!has("error_handling"))
    cases.push(tc({
      title: story.goal ? `Service failure while trying to ${goal}` : `Service failure during "${req.title}"`,
      description: "A backend failure produces a clear, recoverable error.",
      type: "error_handling", priority: "medium", preconditions: ["A dependent service can be made unavailable in the test environment"],
      steps: ["Make the dependent service unavailable", "Perform the action"],
      expectedResult: "An understandable error is shown and the user can retry; no partial data is stored.",
      basedOnAssumption: true,
    }));

  const seen = new Set<string>();
  return cases.filter((c) => !seen.has(c.title.toLowerCase()) && seen.add(c.title.toLowerCase())).slice(0, 15);
}

export class DemoProvider implements AIProvider {
  readonly name = "demo" as const;
  readonly model = "rule-based-demo";
  readonly isDemo = true;

  async analyze(req: RequirementInput) {
    return demoAnalysis(req);
  }

  async generate(req: RequirementInput) {
    return demoTestCases(req);
  }
}
