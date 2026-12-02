import { ProjectInputSchema } from "@/lib/domain";
import { handle, json, parseBody } from "@/lib/http";
import * as repo from "@/lib/repo";

export const GET = handle(async () => json(repo.listProjects()));

export const POST = handle(async (req) => {
  const input = await parseBody(req, ProjectInputSchema);
  return json(repo.createProject(input), 201);
});
