import { exportFileName, toCsv, toJsonExport } from "@/lib/export";
import { BadRequestError, filterFromUrl, handle, type IdCtx } from "@/lib/http";
import * as repo from "@/lib/repo";

export const GET = handle(async (req, { params }: IdCtx) => {
  const { id } = await params;
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if (format !== "csv" && format !== "json") throw new BadRequestError("format must be csv or json");

  const project = repo.requireProject(id);
  const requirements = repo.listRequirements(id);
  const testCases = repo.listTestCases(id, filterFromUrl(req.url));
  const body =
    format === "csv"
      ? toCsv(testCases, requirements)
      : JSON.stringify(toJsonExport(project, testCases, requirements), null, 2);

  return new Response(body, {
    headers: {
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(project, format)}"`,
      "Cache-Control": "no-store",
    },
  });
});
