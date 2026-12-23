import { database } from "./db";
import { profiles } from "./contracts";

const catalogue = profiles.parse({
  source: "DEMO",
  items: [
    {
      profileId: "rahul-v1",
      name: "Rahul",
      scenario: "Explore a card repayment",
    },
    {
      profileId: "priya-v1",
      name: "Priya",
      scenario: "Review an unfamiliar loan",
    },
    {
      profileId: "sneha-v1",
      name: "Sneha",
      scenario: "Understand a first report with no score",
    },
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
