// Explicit, optional single-call check. Never run this in the offline test suite.
import { config } from "dotenv";
import { answer } from "../src/lib/coach";
import { demoSnapshot } from "../src/lib/demo-snapshot";
import { analyseReport } from "../src/lib/analysis";
config({ path: [".env.local", ".env"], quiet: true });
async function check() {
  if (!process.env.OPENAI_API_KEY?.trim() || process.env.COACH_AI === "off") {
    console.log(
      "Live check skipped. The server key is unavailable or AI is off.",
    );
    process.exitCode = 2;
    return;
  }
  const report = demoSnapshot("rahul-v1");
  const result = await answer(
    analyseReport(report),
    report,
    { message: "What if I repay ₹50,000?" },
    "live-check",
  );
  if (result.source !== "openai" || !result.reply.includes("80% → 30%"))
    throw Error();
  console.log("Live function selection and local simulation passed.");
}
check().catch(() => {
  console.error(
    "Live check did not return a validated AI-assisted simulation.",
  );
  process.exitCode = 1;
});
