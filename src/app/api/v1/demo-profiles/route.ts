import { loadCatalogue } from "@/lib/profiles";

export async function GET() {
  try {
    return Response.json(await loadCatalogue());
  } catch {
    return Response.json(
      { error: { code: "INTERNAL", message: "Demo profiles unavailable" } },
      { status: 503 },
    );
  }
}
