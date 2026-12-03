import { getProviderStatus } from "@/src/ai";
import { json } from "@/src/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return json(getProviderStatus());
}
