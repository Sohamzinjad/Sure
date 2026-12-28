import type { Prisma } from "../generated/prisma/client";
import type { z } from "zod";
import type { createReport } from "./contracts";

type ProfileId = z.infer<typeof createReport>["profileId"];
const reportDate = new Date("2026-12-22");
const common = { bureau: "Fictional Bureau", reportDate };
const active = {
  status: "ACTIVE",
  ownership: "INDIVIDUAL",
  reportedOn: reportDate,
} as const;

export const fixtures = {
  "rahul-v1": {
    ...common,
    score: 690,
    accounts: {
      create: [
        {
          ...active,
          lender: "Lake Bank",
          type: "CARD",
          secured: false,
          recognised: true,
          openedOn: new Date("2023-01-01"),
          limitPaise: 10000000n,
          balancePaise: 8000000n,
          overduePaise: 0n,
          payments: {
            create: [
              { period: new Date("2026-09-01"), dpd: 0 },
              { period: new Date("2026-10-01"), dpd: null },
              { period: new Date("2026-11-01"), dpd: 7 },
            ],
          },
        },
      ],
    },
    enquiries: {
      create: [
        { kind: "HARD", madeOn: new Date("2026-10-09"), lender: "Lake Bank" },
      ],
    },
  },
  "priya-v1": {
    ...common,
    score: 645,
    accounts: {
      create: [
        {
          ...active,
          lender: "Hill Finance",
          type: "PERSONAL_LOAN",
          recognised: false,
          secured: false,
          balancePaise: 27500000n,
        },
        {
          ...active,
          lender: "River Bank",
          type: "HOME_LOAN",
          recognised: true,
          secured: true,
          balancePaise: 500000000n,
          overduePaise: 2500000n,
        },
      ],
    },
  },
  "sneha-v1": { ...common, score: null },
  "priya-cards-v1": {
    ...common,
    score: 645,
    accounts: {
      create: [
        { ...active, lender: "Card A", type: "CARD", secured: false, recognised: true, openedOn: new Date("2021-02-01"), limitPaise: 15000000n, balancePaise: 12000000n, overduePaise: 0n, payments: { create: [{ period: new Date("2026-01-01"), dpd: 0 }, { period: new Date("2026-02-01"), dpd: 12 }, { period: new Date("2026-03-01"), dpd: 0 }] } },
        { ...active, lender: "Card B", type: "CARD", secured: false, recognised: true, openedOn: new Date("2022-01-01"), limitPaise: 20000000n, balancePaise: 2000000n, overduePaise: 0n },
        { ...active, lender: "Card C", type: "CARD", secured: false, recognised: true, openedOn: new Date("2023-01-01"), limitPaise: 5000000n, balancePaise: 4900000n, overduePaise: 0n },
        { ...active, lender: "Card D", type: "CARD", status: "CLOSED", secured: false, recognised: true, openedOn: new Date("2020-01-01"), limitPaise: 8000000n, balancePaise: 0n, overduePaise: 0n },
        { ...active, lender: "Card E", type: "CARD", secured: false, recognised: true, openedOn: new Date("2024-01-01"), limitPaise: null, balancePaise: 1500000n, overduePaise: 0n },
        { ...active, lender: "Unfamiliar account", type: "PERSONAL_LOAN", secured: null, recognised: false, openedOn: null, limitPaise: null, balancePaise: 2500000n, overduePaise: null },
      ],
    },
    enquiries: { create: [ { kind: "HARD", madeOn: new Date("2026-11-12"), lender: "Example Lender A" }, { kind: "HARD", madeOn: new Date("2026-12-02"), lender: "Example Lender B" } ] },
  },
  "sneha-student-v1": { ...common, score: null },
  "imran-business-v1": { ...common, score: null },
} satisfies Record<
  ProfileId,
  Omit<Prisma.ReportCreateWithoutSessionInput, "profileId">
>;
