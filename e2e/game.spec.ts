import { type Page, expect, test } from "@playwright/test";

/** Collect console errors and page crashes for the "no errors" checks. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    // Headless Chrome has no audio device and sometimes logs this; it is not an app error.
    if (m.type() === "error" && !m.text().includes("AudioContext encountered an error from the audio device")) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

const isTouch = (name: string): boolean => name.startsWith("phone");

/** Tap on touch projects (a click there reports a mouse, which hides the touch controls). */
async function press(page: Page, name: string | RegExp, project: string): Promise<void> {
  const b = page.getByRole("button", { name });
  if (isTouch(project)) await b.tap();
  else await b.click();
}

/** Wait until no screen transition is running (input is ignored during a fade). */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__mp.app.transitioning === false);
}

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator(".title-logo")).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { __mp?: { app: { scene: unknown } } }).__mp?.app.scene != null);
}

async function shot(page: Page, name: string, project: string): Promise<void> {
  await page.waitForTimeout(450);
  await page.screenshot({ path: `e2e/screenshots/${project}-${name}.png` });
}

/** Title → registration → tutorial skip → hub. */
async function reachHub(page: Page, project: string): Promise<void> {
  if (isTouch(project)) await page.getByRole("button", { name: /^▶\s*Play$/ }).tap();
  else await page.keyboard.press("Enter");
  await expect(page.getByLabel(/Your name/)).toBeVisible();
  await page.getByLabel(/Your name/).fill("Tester");
  await press(page, "Let's go!", project);
  await expect(page.locator("#tut-title")).toHaveText("Welcome to Midnight Prowl!");
  await press(page, "Skip tutorial", project);
  await expect(page.locator("#hud")).toBeVisible();
  await settled(page);
}

test("loads the title with no console errors", async ({ page }, info) => {
  const errors = watchErrors(page);
  await boot(page);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: /^▶\s*Play$/ })).toBeVisible();
  await expect(page.getByText("Daily challenge")).toBeVisible();
  await shot(page, "title", info.project.name);
  expect(errors).toEqual([]);
});

test("first visit: registration, tutorial, hub; touch controls only on touch", async ({ page }, info) => {
  const project = info.project.name;
  const errors = watchErrors(page);
  await boot(page);
  if (isTouch(info.project.name)) await page.getByRole("button", { name: /^▶\s*Play$/ }).tap();
  else await page.keyboard.press("Enter");
  await expect(page.getByLabel(/Your name/)).toBeVisible();
  await shot(page, "registration", info.project.name);
  // Validation message for a too-short name.
  await page.getByLabel(/Your name/).fill("A");
  await press(page, "Let's go!", project);
  await expect(page.getByText("Please enter at least 2 characters.")).toBeVisible();
  await page.getByLabel(/Your name/).fill("Tester");
  await press(page, "Let's go!", project);
  await expect(page.locator("#tut-title")).toHaveText("Welcome to Midnight Prowl!");
  await shot(page, "tutorial-1", info.project.name);
  // Read-only step advances on Enter / tap; the next one is a practice step.
  if (isTouch(info.project.name)) await page.touchscreen.tap(200, 300);
  else await page.keyboard.press("Enter");
  await expect(page.locator("#tut-title")).toHaveText("Moving Around");
  await shot(page, "tutorial-2", info.project.name);
  if (isTouch(info.project.name)) await expect(page.locator(".joy-zone")).toBeVisible();
  await press(page, "Skip tutorial", project);
  await expect(page.locator("#hud")).toBeVisible();
  await page.waitForTimeout(600);
  await shot(page, "hub", info.project.name);
  if (isTouch(info.project.name)) {
    await expect(page.getByRole("button", { name: "Jump" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Action" })).toBeHidden(); // the hub has no Action
  } else {
    await expect(page.locator("#touch")).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test("keyboard moves and jumps Freddy in the hub", async ({ page }, info) => {
  test.skip(isTouch(info.project.name), "keyboard test");
  await boot(page);
  await reachHub(page, info.project.name);
  const x0 = await page.evaluate(() => (window as any).__mp.app.world.player.x as number);
  await page.keyboard.down("ArrowRight");
  // Wait on the sim, not the clock: headless software WebGL can run at a few fps.
  await page.waitForFunction((x) => (window as any).__mp.app.world.player.x > x + 60, x0);
  await page.keyboard.up("ArrowRight");
  const x1 = await page.evaluate(() => (window as any).__mp.app.world.player.x as number);
  expect(x1).toBeGreaterThan(x0 + 50);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => (window as any).__mp.app.world.player.y < 860);
});

test("touch joystick and jump button drive Freddy", async ({ page }, info) => {
  test.skip(!isTouch(info.project.name) || info.project.name === "phone-portrait", "landscape touch test");
  await boot(page);
  await reachHub(page, info.project.name);
  const zone = await page.locator(".joy-zone").boundingBox();
  expect(zone).not.toBeNull();
  const x0 = await page.evaluate(() => (window as any).__mp.app.world.player.x as number);
  // Drive the stick with pointer events (what a finger produces).
  await page.evaluate(({ x, y }) => {
    const el = document.querySelector(".joy-zone") as HTMLElement;
    const opts = { pointerId: 7, pointerType: "touch", bubbles: true, clientX: x, clientY: y };
    el.dispatchEvent(new PointerEvent("pointerdown", opts));
    el.dispatchEvent(new PointerEvent("pointermove", { ...opts, clientX: x + 60 }));
  }, { x: zone!.x + 80, y: zone!.y + zone!.height - 80 });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const el = document.querySelector(".joy-zone") as HTMLElement;
    el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch", bubbles: true }));
  });
  const x1 = await page.evaluate(() => (window as any).__mp.app.world.player.x as number);
  expect(x1).toBeGreaterThan(x0 + 50);
  await page.getByRole("button", { name: "Jump" }).tap();
  await page.waitForFunction(() => (window as any).__mp.app.world.player.y < 860);
});

test("pause, reduce motion toggle, confirm-before-quit", async ({ page }, info) => {
  const errors = watchErrors(page);
  await boot(page);
  await reachHub(page, info.project.name);
  if (isTouch(info.project.name)) await page.getByRole("button", { name: "Pause" }).tap();
  else await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  await shot(page, "pause", info.project.name);
  const toggle = page.getByRole("button", { name: /Reduce Motion/ });
  const before = await toggle.getAttribute("aria-pressed");
  await toggle.click();
  await expect(toggle).not.toHaveAttribute("aria-pressed", before ?? "");
  const quit = page.getByRole("button", { name: /Quit to Title/ });
  await quit.click();
  await expect(page.getByRole("button", { name: "Tap again to quit" })).toBeVisible();
  await page.getByRole("button", { name: "Tap again to quit" }).click();
  await expect(page.locator(".title-logo")).toBeVisible();
  expect(errors).toEqual([]);
});

test("rooms and the Love Game render; game over, leaderboard and play again", async ({ page }, info) => {
  const errors = watchErrors(page);
  await boot(page);
  await reachHub(page, info.project.name);
  const p = info.project.name;
  // Visit every room and the Love Game through the real outcome path.
  for (const kind of ["cheese", "library", "kennel", "aquarium", "aviary", "love"]) {
    await settled(page);
    await page.evaluate((k) => (window as any).__mp.app.debugEnter(k), kind);
    await page.waitForFunction((k) => {
      const app = (window as any).__mp.app;
      return app.world && (k === "love" ? app.mode === "love" : app.world.room === k);
    }, kind);
    await expect(page.locator(".hud-objective")).toBeVisible();
    if (isTouch(p) && kind !== "library" && kind !== "aquarium" && kind !== "aviary") await expect(page.getByRole("button", { name: "Action" })).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, `world-${kind}`, p);
  }
  // Lose every life.
  await page.evaluate(() => {
    const app = (window as any).__mp.app;
    app.session.lives = 1;
    app.debugLoseLife();
  });
  await expect(page.getByRole("heading", { name: "Game Over" })).toBeVisible();
  await shot(page, "gameover", p);
  await press(page, /Leaderboard/, p);
  await expect(page.getByRole("heading", { name: /Leaderboard/ })).toBeVisible();
  await expect(page.getByText("(you)")).toBeVisible();
  await shot(page, "leaderboard", p);
  await press(page, "← Back", p);
  await expect(page.getByRole("heading", { name: "Game Over" })).toBeVisible();
  await press(page, /Play Again/, p);
  await expect(page.locator("#hud")).toBeVisible();
  expect(errors).toEqual([]);
});

test("progress survives a reload; a corrupt save is recovered", async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const app = (window as any).__mp.app;
    app.store.data.high_score = 4242;
    app.save();
    app.store.data.high_score = 5000;
    app.save();
    localStorage.setItem("mp.save", "{corrupt");
  });
  await page.reload();
  await expect(page.locator(".title-logo")).toBeVisible();
  await expect(page.getByText("restored the last good copy")).toBeVisible();
  await expect(page.getByText("4,242")).toBeVisible();
});
