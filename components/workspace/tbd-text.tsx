import { AlertTriangle } from "lucide-react";
import { Fragment } from "react";

const TBD = /(\[TBD(?::[^\]]*)?\])/g;

/** Number of "[TBD…]" markers in a text. */
export const countTbd = (text: string) => text.match(TBD)?.length ?? 0;

/** Renders text with every "[TBD: …]" marker shown as an amber warning badge. */
export function TbdText({ text }: { text: string }) {
  return (
    <>
      {text.split(TBD).map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            data-testid="tbd-marker"
            title="Information missing from the requirement — must be clarified"
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-px align-baseline text-[0.8em] font-medium text-amber-200"
          >
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
            {part.slice(1, -1).replace(/^TBD:?\s*/, "TBD: ").replace(/^TBD: $/, "TBD")}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
