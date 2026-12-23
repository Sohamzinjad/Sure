import { health } from "@/lib/contracts";
export function GET() {
  return Response.json(health.parse({ status: "ok" }));
}
