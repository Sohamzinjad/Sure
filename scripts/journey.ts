import assert from "node:assert/strict";
import { analysis, report, simulation } from "../src/lib/contracts";

const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname),
);
const sim = "/simulations/utilisation";
const profiles = ["rahul-v1", "priya-v1", "sneha-v1"];
const reportPath = (id: string) => "/reports/" + id;
const analysePath = (id: string) => reportPath(id) + "/analyses";
const readPath = (id: string) => "/analyses/" + id;
async function send(
  path: string,
  cookie: string,
  body?: object,
  status = 200,
  method = body ? "POST" : "GET",
) {
  const res = await fetch(origin + "/api/v1" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
  });
  assert.equal(res.status, status, path);
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.ok(res.headers.get("cache-control")?.includes("no-store"));
  if (res.status === 204) return;
  return res.json();
}
async function session() {
  const res = await fetch(origin + "/api/v1/session", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(res.status, 201);
  return res.headers.get("set-cookie")!.split(";")[0];
}
const end = (c: string) => send("/session", c, undefined, 204, "DELETE");
const create = async (c: string, profileId: string) =>
  report.parse(await send("/reports", c, { profileId }, 201));
async function journey() {
  const a = await session(),
    b = await session();
  try {
    const r = await create(a, profiles[0]),
      other = await create(b, profiles[0]);
    const path = reportPath(r.id),
      run = analysePath(r.id);
    assert.deepEqual(await send(path, a), r);
    const batch = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(origin + "/api/v1" + run, {
          method: "POST",
          body: "{}",
          headers: { cookie: a, origin, "content-type": "application/json" },
        }),
      ),
    );
    assert.equal(batch.filter((v) => v.status === 201).length, 1);
    assert.equal(batch.filter((v) => v.status === 200).length, 9);
    const results = await Promise.all(
      batch.map(async (res) => analysis.parse(await res.json())),
    );
    const first = results[0];
    for (const result of results) assert.deepEqual(result, first);
    const read = readPath(first.id);
    assert.equal(
      batch.find((v) => v.status === 201)?.headers.get("location"),
      "/api/v1" + read,
    );
    assert.deepEqual(await send(read, a), first);
    assert.deepEqual(
      first.recommendations.map((r) => r.ruleId),
      ["HIGH_UTILISATION", "LATE_HISTORY"],
    );
    const coach = read + "/coach";
    const question = { message: "What if I repay ₹50,000?" };
    await send(coach, b, question, 404);
    await send(coach, "", question, 401);
    await send(coach, a, { ...question, model: "untrusted" }, 400);
    const reply = await send(coach, a, question);
    assert.match(reply.reply, /80% → 30%/);
    assert.ok(["local", "openai"].includes(reply.source));
    assert.equal(
      (await send(coach, a, { message: "Why?", previous: "payments" })).topic,
      "payments",
    );
    console.log("Coach ownership, repayment and follow-up passed");
    const input = {
      reportId: r.id,
      accountId: r.accounts[0].id,
      repaymentPaise: "3000000",
    };
    const result = simulation.parse(await send(sim, a, input));
    assert.deepEqual(
      [result.before.overallPct, result.after.overallPct],
      [80, 50],
    );
    assert.equal(
      (await send(sim, a, { ...input, repaymentPaise: "8000000" })).after
        .overallPct,
      0,
    );
    await send(sim, a, { ...input, repaymentPaise: "8000001" }, 422);
    await send(sim, a, { ...input, repaymentPaise: "-1" }, 400);
    await send(sim, a, { ...input, accountId: other.accounts[0].id }, 404);
    assert.deepEqual(await send(path, a), r);
    assert.deepEqual(await send(read, a), first);
    console.log(
      "Rahul • concurrent analyses 1×201 + 9×200, ranked evidence round-trip, 80 → 50 → full repayment 0, original unchanged",
    );
    for (const [p, body] of [
      [path, undefined],
      [run, {}],
      [read, undefined],
      [sim, input],
    ] as const) {
      await send(p, b, body, 404);
      await send(p, "", body, 401);
    }
    for (const key of profiles.slice(1)) {
      const snapshot = await create(a, key);
      const data = analysis.parse(
        await send(analysePath(snapshot.id), a, {}, 201),
      );
      assert.deepEqual(
        data.recommendations.map((r) => r.ruleId),
        key === "priya-v1"
          ? ["CURRENT_OVERDUE", "UNRECOGNISED_ACCOUNT"]
          : ["LIMITED_HISTORY"],
      );
      assert.deepEqual(await send(readPath(data.id), a), data);
      if (snapshot.accounts.length)
        await send(
          sim,
          a,
          {
            ...input,
            accountId: snapshot.accounts[0].id,
            reportId: snapshot.id,
          },
          422,
        );
      console.log(
        key,
        data.recommendations.map((r) => r.ruleId),
      );
    }
    console.log(
      "All four routes rejected foreign and missing sessions, wrong card, invalid and excessive payments checked",
    );
  } finally {
    await end(a);
    await end(b);
  }
}
async function benchmark() {
  const samples: number[][] = [[], []];
  for (let i = 0; i < 35; i++) {
    const cookie = await session();
    try {
      for (const key of profiles) {
        if (samples[0].length >= 100) break;
        const row = await create(cookie, key);
        for (const index of [0, 1]) {
          const start = performance.now();
          const data = await send(
            analysePath(row.id),
            cookie,
            {},
            index ? 200 : 201,
          );
          const ms = performance.now() - start;
          analysis.parse(data);
          if (i > 0) samples[index].push(ms);
        }
      }
    } finally {
      await end(cookie);
    }
  }
  for (const [index, arr] of samples.entries()) {
    assert.equal(arr.length, 100);
    arr.sort((a, b) => a - b);
    console.log(
      index ? "retry" : "creation",
      "n=100",
      "p50",
      arr[49].toFixed(2),
      "p95",
      arr[94].toFixed(2),
      "max",
      arr[99].toFixed(2),
      "ms",
    );
  }
}
(process.argv.includes("--bench") ? benchmark() : journey()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
