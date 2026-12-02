import { getProviderStatus } from "@/lib/ai";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return json(getProviderStatus());
}
