import { cookies } from "next/headers";
import { loadCatalogue } from "@/lib/profiles";
import Coach from "./coach";
export const dynamic = "force-dynamic";
export default async function Home() {
  const catalogue = await loadCatalogue().catch(() => null);
  return (
    <Coach
      catalogue={catalogue}
      hasCookie={(await cookies()).has("sc_demo")}
      experiment={process.env.SIMULATOR_EXPERIMENT !== "off"}
    />
  );
}
