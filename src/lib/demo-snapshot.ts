import { fixtures } from "./fixtures";

// Model database-assigned IDs and nullable columns for offline tests and demos.
export function demoSnapshot(profileId: keyof typeof fixtures) {
  const profile = fixtures[profileId];
  const prefix = Object.keys(fixtures).indexOf(profileId) + 1;
  const id = (n: number) =>
    `0000000${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const accounts = "accounts" in profile ? profile.accounts.create : [];
  const enquiries = "enquiries" in profile ? profile.enquiries.create : [];
  return {
    id: id(0),
    source: "DEMO" as const,
    reportDate: profile.reportDate,
    accounts: accounts.map((a, i) => ({
      ...a,
      id: id(i + 1),
      openedOn: "openedOn" in a ? a.openedOn : null,
      limitPaise: "limitPaise" in a ? a.limitPaise : null,
      overduePaise: "overduePaise" in a ? a.overduePaise : null,
      payments: "payments" in a ? a.payments.create : [],
    })),
    enquiries: enquiries.map((e, i) => ({ ...e, id: id(100 + i) })),
  };
}
