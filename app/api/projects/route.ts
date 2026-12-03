import { ProjectInputSchema } from "@/src/domain";
import { handle, json, parseBody } from "@/src/http";
import * as repo from "@/src/repo";

export const GET = handle(async () => json(repo.listProjects()));

export const POST = handle(async (req) => {
  const input = await parseBody(req, ProjectInputSchema);
  return json(repo.createProject(input), 201);
});
