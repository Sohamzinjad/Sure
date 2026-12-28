import { database } from "./db";
import { profiles } from "./contracts";

const catalogue = profiles.parse({
  source: "DEMO",
  items: [
    {
      profileId: "rahul-v1",
      name: "Rahul",
      scenario: "Explore a card repayment",
      journey: "CREDIT_HEALTH",
    },
    { profileId: "priya-cards-v1", name: "Priya", scenario: "Compare five card balances and allocation strategies", journey: "CREDIT_HEALTH" },
    { profileId: "sneha-student-v1", name: "Sneha", scenario: "Explore a student education-loan guide", journey: "STUDENT_LOAN" },
    { profileId: "imran-business-v1", name: "Imran", scenario: "Build a formal funding path for a small business", journey: "BUSINESS_STARTER" },
  ],
});

export async function loadCatalogue() {
  const reports = await database().report.findMany({
    where: { session: { tokenDigest: "expired-fixture-owner" }, source: "DEMO" },
    select: { profileId: true },
  });
  const available = new Set(reports.map((report) => report.profileId));
  return {
    source: catalogue.source,
    items: catalogue.items.filter((item) => available.has(item.profileId)),
  };
}
