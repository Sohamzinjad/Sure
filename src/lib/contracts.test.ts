import { expect, test, vi } from "vitest";
import { GET as list } from "../app/api/v1/demo-profiles/route";
import { GET as check } from "../app/health/route";
import { profiles, health, createReport, simulate } from "./contracts";
import { fixtures } from "./fixtures";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("./db", () => ({ database: () => ({ report: { findMany } }) }));

test("health is public and minimal", async () =>
  expect(health.parse(await check().json())).toEqual({ status: "ok" }));
test("catalogue lists the four current demo journeys", async () => {
  findMany.mockResolvedValueOnce(
    Object.keys(fixtures).map((profileId) => ({ profileId })),
  );
  const data = profiles.parse(await (await list()).json());
  expect(data.items.map((p) => p.profileId)).toEqual([
    "rahul-v1",
    "priya-cards-v1",
    "sneha-student-v1",
    "imran-business-v1",
  ]);
});
test("rejects arbitrary report data and client-selected owners", () => {
  expect(
    createReport.safeParse({ profileId: "rahul-v1", sessionId: "other" })
      .success,
  ).toBe(false);
  expect(createReport.safeParse({ profileId: "unknown" }).success).toBe(false);
});
const accountId = "00000000-0000-4000-8000-000000000001";
test.each([0, 1.5, "0", "-1", "01", "1.1", "1e3", ""])(
  "rejects invalid paise %j",
  (repaymentPaise) => {
    expect(
      simulate.safeParse({ accountId, reportId: accountId, repaymentPaise })
        .success,
    ).toBe(false);
  },
);
test("accepts canonical paise", () => {
  expect(
    simulate.parse({
      accountId,
      reportId: accountId,
      repaymentPaise: "3000000",
    }).repaymentPaise,
  ).toBe("3000000");
});

test("lists only available demo profiles", async () => {
  findMany.mockResolvedValueOnce([{ profileId: "priya-cards-v1" }]);
  const response = await list();
  expect(
    profiles.parse(await response.json()).items.map((p) => p.name),
  ).toEqual(["Priya"]);
  expect(findMany).toHaveBeenLastCalledWith({
    where: {
      session: { tokenDigest: "expired-fixture-owner" },
      source: "DEMO",
    },
    select: { profileId: true },
  });
});

test("database failures return a generic error", async () => {
  findMany.mockRejectedValueOnce(new Error("private detail"));
  const response = await list();
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("private detail");
});
