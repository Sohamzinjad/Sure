import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname),
);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
});
try {
  for (const width of [1360, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 920 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const click = (name) => page.getByRole("button", { name }).first().click();
    const see = (s) => page.getByText(s, { exact: false }).first().waitFor();
    async function check(name) {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflows",
      );
      if (process.env.SCORE_SHOTS)
        await page.screenshot({
          path: "docs/previews/v2-" + name + "-" + width + ".png",
          fullPage: true,
        });
      const scan = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const issue of scan.violations)
        console.log(
          name,
          issue.id,
          issue.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
        );
      assert.equal(scan.violations.length, 0);
    }
    const variant = width === 390 ? "B" : "A";
    await page.addInitScript((v) => sessionStorage.setItem("score-coach:v1:variant", v), variant);
    await page.goto(origin, { waitUntil: "networkidle" });
    await check("home");
    assert.equal(await page.getByRole("button", { name: "Demo insights" }).count(), 0);
    await page.route(
      "**/api/v1/reports/*/analyses",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await click(/Rahul/);
    await see("couldn’t load");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "End session" }).waitFor();
    await click(/Rahul/);
    await see("Lake Bank");
    await see("Card utilisation");
    await see("On-time payments");
    await check("dashboard");
    const prompt = page.getByRole("button", {
      name: variant === "B" ? /Try a ₹30,000/ : /Simulate repayment/,
    });
    await prompt.focus();
    await page.waitForFunction(
      (v) =>
        sessionStorage.getItem("score-coach:v1:" + v + ":cta_seen") === "1",
      variant,
    );
    await page.keyboard.press("Enter");
    await page.waitForSelector("#amount:focus");
    assert.equal(
      await page.locator("#amount").inputValue(),
      variant === "B" ? "30000" : "",
    );
    // Focus the mobile composer as soon as it mounts, before the next paint.
    if (width === 390) {
      await page.evaluate(() => {
        const observer = new MutationObserver(() => {
          const input = document.querySelector("#question");
          if (!input) return;
          observer.disconnect();
          input.focus();
        });
        observer.observe(document.body, { childList: true, subtree: true });
      });
    }
    await click(/^Coach$/);
    const question = page.getByLabel("Ask about this report");
    if (width === 390) {
      await question.waitFor();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.ok(
        await question.evaluate((input) => input === document.activeElement),
        "Coach navigation stole focus from the mobile composer",
      );
    }
    await question.fill("What if I repay ₹50,000?");
    await question.press("Enter");
    await see("80% → 30%");
    await question.fill("Why was October excluded?");
    await click(/^Send/);
    await see("66.67%");
    await check("coach");
    await click(/Clear chat/);
    assert.equal(await page.getByText(/80% → 30%/).count(), 0);
    await click(/^Accounts/);
    await see("September");
    await check("accounts");
    await click(/^Simulator/);
    const amount = page.getByLabel(/Repayment amount/);
    await amount.fill("80000.01");
    await click(/Calculate/);
    await see("exceeds");
    await amount.fill("30000");
    await click(/Calculate/);
    await page.getByText("50%", { exact: true }).first().waitFor();
    await check("simulation");
    await amount.fill("80000");
    await click(/Calculate/);
    await page.getByText("0%", { exact: true }).first().waitFor();
    const counters = await page.evaluate(() =>
      Object.entries(sessionStorage).filter(([key]) =>
        key.startsWith("score-coach:"),
      ),
    );
    for (const [key, value] of counters) {
      assert.match(key, /^score-coach:v1:(variant|[AB]:[a-z_]+)$/);
      assert.match(value, /^([AB]|[0-9]{1,2})$/);
    }
    const stats = Object.fromEntries(counters);
    assert.equal(stats["score-coach:v1:" + variant + ":cta_completed"], "1");
    assert.equal(stats["score-coach:v1:" + variant + ":simulator_used"], "2");
    await click(/^Overview/);
    await see("80%");
    await click(/Refresh report/);
    await see("Lake Bank");
    await click(/Switch profile/);
    await click(/Priya/);
    await see("River Bank");
    await see("Hill Finance");
    await see("Reported overdue");
    await see("₹25,000");
    await see("Accounts to verify");
    await see("Recognised loans");
    await see("Total reported accounts");
    const checkOverview = async () => {
      assert.equal(await page.getByText(/Unavailable|Show the maths/i).count(), 0);
    };
    await checkOverview();
    await check("priya");
    for (const lender of ["River Bank", "Hill Finance"]) {
      await click(new RegExp("Review " + lender + " account"));
      const account = page.getByRole("article", { name: lender });
      await account.waitFor();
      assert.ok(await account.evaluate(el => el === document.activeElement));
      if (lender === "River Bank") await click(/^Overview/);
    }
    const group = (name) => page.getByRole("group", { name });
    const hill = group(/Hill Finance/);
    const river = group(/River Bank/);
    await hill.getByLabel("Yes").check();
    await river.getByLabel("No").check();
    await see("Marked as unfamiliar");
    await check("recognition");
    await click(/^Overview/);
    await click(/^Accounts/);
    assert.ok(await hill.getByLabel("Yes").isChecked());
    assert.ok(await river.getByLabel("No").isChecked());
    await river.getByLabel("Yes").check();
    assert.equal(await page.getByText(/Marked as unfamiliar/).count(), 0);
    await click(/^Coach$/);
    await question.fill("Which account is unfamiliar?");
    await question.press("Enter");
    await see("Hill Finance");
    await click(/Switch profile/);
    await click(/Sneha/);
    await see("Your first credit report");
    await checkOverview();
    assert.equal(await page.locator(".score, .factors, .readiness-list").count(), 0);
    await check("sneha");
    await click(/^Coach$/);
    await question.fill("Repay 30000");
    await question.press("Enter");
    await see("No eligible");
    await click(/^Simulator/);
    await see("No eligible card balance");
    await click(/^Student guide$/);
    await see("Student education-loan guide");
    await page.getByRole("radio", { name: "Confirmed" }).check();
    await click(/Compare moratorium scenarios/);
    await see("Admission letter");
    await page.getByRole("radio", { name: "Not confirmed yet" }).check();
    await click(/Compare moratorium scenarios/);
    await see("obtain an admission or conditional-offer letter");
    await check("v2-student-guide");

    await click(/Switch profile/);
    await click(/Imran/);
    await click(/^Business guide$/);
    await see("Small-business funding path");
    await page.getByLabel("Supply type").selectOption("GOODS");
    await page.getByLabel("State or Union Territory").selectOption("MANIPUR");
    await page.getByLabel(/Annual turnover/).fill("2100000");
    await click(/Update funding path/);
    await see("ABOVE THRESHOLD");
    await page.getByLabel("Supply type").selectOption("SERVICES");
    await page.getByLabel(/Annual turnover/).fill("1100000");
    await click(/Update funding path/);
    await see("ABOVE THRESHOLD");
    await check("v2-business-guide");

    await click(/Switch profile/);
    await click(/Rahul/);
    const revoke = await context.request.delete(origin + "/api/v1/session", {
      headers: { origin },
    });
    assert.equal(revoke.status(), 204);
    await click(/Refresh report/);
    await see("This session ended");
    await click(/Rahul/);
    await see("Lake Bank");
    await click(/End session/);
    await see("Rahul");
    assert.deepEqual(errors, []);
    console.log(
      width,
      "profile, keyboard, simulator, logout, axe and overflow checks passed",
    );
    await context.close();
  }
  const blocked = await browser.newContext();
  await blocked.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new Error("Storage blocked");
      },
    });
  });
  const page = await blocked.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(origin, { waitUntil: "networkidle" });
  const press = (name) => page.getByRole("button", { name }).click();
  await press(/Rahul/);
  await press(/Simulate repayment/);
  await page.getByLabel(/Repayment amount/).fill("30000");
  await press(/Calculate/);
  await page.getByText("50%", { exact: true }).first().waitFor();
  await press(/End session/);
  await page.getByRole("button", { name: /Rahul/ }).waitFor();
  await blocked.close();
  console.log("Blocked analytics storage fallback passed");
} finally {
  await browser.close();
}
