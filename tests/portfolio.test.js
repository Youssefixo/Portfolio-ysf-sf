const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.TEST_PORT) || 4185;
const BASE = `http://127.0.0.1:${PORT}`;
const PAGES = {
  index: "/",
  about: "/about.html",
  skills: "/skills.html",
  projects: "/projects.html",
  contact: "/contact.html",
};
const CHROME_PATHS = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

let server;
let browser;

function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(BASE + "/", (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error("Test server did not start in time"));
        } else {
          setTimeout(attempt, 150);
        }
      });
    };
    attempt();
  });
}

async function launchBrowser() {
  const executablePath = CHROME_PATHS.find((candidate) => fs.existsSync(candidate));
  return chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
}

async function newPage(context) {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page._errors = errors;
  return page;
}

const NAV_NAMES = { index: "home", about: "about", skills: "skills", projects: "projects", contact: "contact" };

async function goto(page, pathname, waitUntil = "load") {
  const response = await page.goto(BASE + pathname, { waitUntil });
  await page.waitForTimeout(100);
  return response;
}

before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForServer();
  browser = await launchBrowser();
});

after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});

test("all pages load, return 200, and render without script or console errors", async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  for (const [name, pathname] of Object.entries(PAGES)) {
    const response = await goto(page, pathname);
    assert.equal(response.status(), 200, `${name} should return 200`);
    const info = await page.evaluate(() => ({
      title: document.title,
      h1s: document.querySelectorAll("h1").length,
      lang: document.documentElement.lang,
      active: document.querySelector(".site-nav a.is-active")?.dataset.nav || null,
    }));
    assert.ok(info.title.length > 10, `${name} should have a descriptive title`);
    assert.equal(info.h1s, 1, `${name} should have exactly one h1`);
    assert.equal(info.lang, "en", `${name} should declare lang="en"`);
    assert.equal(info.active, NAV_NAMES[name], `${name} should highlight its nav item`);
    assert.deepEqual(page._errors, [], `${name} should have no runtime errors`);
  }
  await context.close();
});

test("unknown URLs return a branded 404 page", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  const response = await goto(page, "/this-page-does-not-exist");
  assert.equal(response.status(), 404);
  const info = await page.evaluate(() => ({
    heading: document.querySelector("h1")?.textContent || "",
    home: document.querySelector(".not-found a[href='index.html']")?.getAttribute("href"),
    robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") || "",
  }));
  assert.match(info.heading, /Wrong turn/);
  assert.equal(info.home, "index.html");
  assert.match(info.robots, /noindex/);
  const unexpected = page._errors.filter((entry) => !/status of 404/i.test(entry));
  assert.deepEqual(unexpected, []);
  await context.close();
});

test("internal links, hash targets, and local assets resolve", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  const pageData = new Map();
  const targets = ["/", ...Object.values(PAGES).filter((p) => p !== "/"), "/404.html"];

  for (const pathname of targets) {
    await goto(page, pathname);
    const data = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
      const urls = [];
      document.querySelectorAll("a[href]").forEach((el) => urls.push({ url: el.getAttribute("href"), kind: "link" }));
      document.querySelectorAll("img[src], script[src], source[src]").forEach((el) => urls.push({ url: el.getAttribute("src"), kind: "asset" }));
      document.querySelectorAll("link[href]").forEach((el) => {
        if (el.rel !== "preconnect" && el.rel !== "dns-prefetch") urls.push({ url: el.getAttribute("href"), kind: "asset" });
      });
      document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]').forEach((el) =>
        urls.push({ url: el.getAttribute("content"), kind: "asset" })
      );
      return { ids, urls };
    });
    pageData.set(pathname, data);
  }

  const seen = new Set();
  for (const [sourcePath, data] of pageData) {
    for (const { url, kind } of data.urls) {
      if (!url) continue;
      if (/^(mailto:|tel:|https?:)/i.test(url)) continue;
      if (url.startsWith("#")) {
        const id = decodeURIComponent(url.slice(1));
        assert.ok(data.ids.includes(id), `${sourcePath}: anchor ${url} should have a matching id`);
        continue;
      }
      const cleaned = url.split("#")[0].split("?")[0];
      if (!cleaned) continue;
      const absolute = new URL(url, BASE + sourcePath);
      const key = absolute.pathname + absolute.search;
      if (seen.has(key)) continue;
      seen.add(key);
      const response = await context.request.get(BASE + key);
      assert.equal(response.status(), 200, `${sourcePath}: ${url} (${kind}) should resolve`);
      if (absolute.hash) {
        const targetPath = absolute.pathname === "/" ? "/" : absolute.pathname;
        const targetData = pageData.get(targetPath) || pageData.get("/404.html");
        assert.ok(targetData, `${sourcePath}: target page for ${url} should be known`);
        const id = decodeURIComponent(absolute.hash.slice(1));
        assert.ok(targetData.ids.includes(id), `${sourcePath}: hash target ${id} should exist on ${targetPath}`);
      }
    }
  }

  const cv = await context.request.get(BASE + "/assets/Youssef-Saaf-CV.pdf");
  assert.equal(cv.status(), 200);
  assert.match(cv.headers()["content-type"] || "", /application\/pdf/);
  assert.equal((await cv.body()).subarray(0, 4).toString(), "%PDF");

  const og = await context.request.get(BASE + "/assets/images/og-cover.png");
  assert.equal(og.status(), 200);
  assert.match(og.headers()["content-type"] || "", /image\/png/);

  const manifest = await context.request.get(BASE + "/manifest.webmanifest");
  assert.equal(manifest.status(), 200);
  const manifestJson = await manifest.json();
  assert.ok(Array.isArray(manifestJson.icons) && manifestJson.icons.length > 0);

  await context.close();
});

test("semantic and accessibility basics hold on every page", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  for (const pathname of ["/", ...Object.values(PAGES).filter((p) => p !== "/"), "/404.html"]) {
    await goto(page, pathname);
    const issues = await page.evaluate(() => {
      const problems = [];
      const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (dup.length) problems.push(`duplicate ids: ${[...new Set(dup)].join(", ")}`);

      document.querySelectorAll("img").forEach((img) => {
        if (!img.hasAttribute("alt")) problems.push(`img missing alt: ${img.getAttribute("src")}`);
      });

      document.querySelectorAll("a[href], button").forEach((el) => {
        const name = (el.getAttribute("aria-label") || el.textContent || "").trim();
        if (!name) problems.push(`${el.tagName.toLowerCase()} without accessible name: ${el.outerHTML.slice(0, 80)}`);
      });

      document.querySelectorAll("input:not([type=hidden]), select, textarea").forEach((el) => {
        const id = el.id;
        const hasLabel = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.closest("label");
        if (!hasLabel) problems.push(`form control without label: ${el.name || id || el.tagName}`);
      });

      if (!document.querySelector('a[href="#main"]')) problems.push("missing skip link");
      if (!document.querySelector("main")) problems.push("missing main landmark");
      if (!document.querySelector("footer")) problems.push("missing footer landmark");
      return problems;
    });
    assert.deepEqual(issues, [], `${pathname} accessibility issues`);
  }
  await context.close();
});

test("theme toggle switches theme and persists across reloads", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  await goto(page, "/");
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  assert.match(await page.getAttribute(".theme-toggle", "aria-label"), /light theme/i);

  await page.click(".theme-toggle");
  assert.equal(await page.getAttribute("html", "data-theme"), "light");
  assert.equal(await page.evaluate(() => localStorage.getItem("ysf-theme")), "light");
  assert.match(await page.getAttribute(".theme-toggle", "aria-label"), /dark theme/i);

  await goto(page, "/about.html");
  assert.equal(await page.getAttribute("html", "data-theme"), "light", "theme should persist on other pages");

  await page.click(".theme-toggle");
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  assert.deepEqual(page._errors, []);
  await context.close();
});

test("mobile navigation opens, traps scrim, closes with Escape, and navigates", async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await newPage(context);
  await goto(page, "/");
  assert.equal(await page.isVisible(".site-nav"), false, "desktop nav should be hidden on mobile");
  assert.equal(await page.isVisible(".nav-toggle"), true, "menu toggle should be visible on mobile");

  await page.click(".nav-toggle");
  await page.waitForTimeout(250);
  assert.equal(await page.getAttribute(".nav-toggle", "aria-expanded"), "true");
  assert.equal(await page.getAttribute("[data-mobile-menu]", "aria-hidden"), "false");
  assert.equal(await page.evaluate(() => document.body.classList.contains("is-nav-open")), true);
  assert.equal(await page.isVisible("[data-nav-scrim]"), true);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("is-active")), true, "first link should receive focus");

  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute(".nav-toggle", "aria-expanded"), "false");
  assert.equal(await page.isVisible("[data-nav-scrim]"), false);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("nav-toggle")), true, "focus should return to toggle");

  await page.click(".nav-toggle");
  await page.click("[data-nav-scrim]", { position: { x: 10, y: 700 } });
  assert.equal(await page.getAttribute(".nav-toggle", "aria-expanded"), "false");

  await page.click(".nav-toggle");
  await page.waitForTimeout(250);
  await page.click(".mobile-nav a[data-nav='about']");
  await page.waitForURL("**/about.html");
  assert.equal(new URL(page.url()).pathname, "/about.html");
  assert.deepEqual(page._errors, []);
  await context.close();
});

test("interactive timeline expands one role at a time", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  await goto(page, "/about.html");
  const items = page.locator(".timeline-item");
  assert.equal(await items.count(), 4);
  assert.equal(await items.nth(0).locator(".timeline-trigger").getAttribute("aria-expanded"), "true");

  await items.nth(1).locator(".timeline-trigger").click();
  assert.equal(await items.nth(1).locator(".timeline-trigger").getAttribute("aria-expanded"), "true");
  assert.equal(await items.nth(1).locator(".timeline-panel").getAttribute("aria-hidden"), "false");
  assert.equal(await items.nth(0).locator(".timeline-trigger").getAttribute("aria-expanded"), "false", "previous role should collapse");
  assert.equal(await items.nth(0).locator(".timeline-panel").getAttribute("aria-hidden"), "true");
  assert.equal(await items.nth(0).locator(".timeline-panel").getAttribute("inert"), "");

  await items.nth(1).locator(".timeline-trigger").click();
  assert.equal(await items.nth(1).locator(".timeline-trigger").getAttribute("aria-expanded"), "false");
  assert.equal(await items.nth(1).locator(".timeline-panel").getAttribute("aria-hidden"), "true");
  assert.deepEqual(page._errors, []);
  await context.close();
});

test("project filters and details dialog work", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  await goto(page, "/projects.html");
  const visibleCards = () => page.locator(".project-card[data-category]:visible").count();
  assert.equal(await visibleCards(), 3);
  assert.match(await page.textContent("[data-project-count]"), /Showing 3 projects/);

  await page.click("[data-filter='ecommerce']");
  assert.equal(await visibleCards(), 1);
  assert.match(await page.textContent("[data-project-count]"), /Showing 1 project/);
  assert.equal(await page.getAttribute("[data-filter='ecommerce']", "aria-pressed"), "true");

  await page.click("[data-filter='dashboard']");
  assert.equal(await visibleCards(), 1);
  assert.equal(await page.locator("#sports-ecommerce").isVisible(), false);

  await page.click("[data-filter='all']");
  assert.equal(await visibleCards(), 3);
  assert.match(await page.textContent("[data-project-count]"), /Showing 3 projects/);

  const opener = page.locator("[data-project-open='sports']");
  await opener.click();
  await page.waitForTimeout(100);
  const dialog = page.locator("#project-dialog");
  assert.equal(await dialog.getAttribute("open"), "");
  assert.match(await page.textContent("#dialog-title"), /Sports E-commerce/);
  const dialogText = await page.textContent("#dialog-content");
  assert.match(dialogText, /Product catalog/);
  assert.match(dialogText, /MySQL/);
  assert.match(dialogText, /not published yet/);
  assert.equal(await page.evaluate(() => document.body.classList.contains("dialog-open")), true);

  await page.click("[data-dialog-close]");
  await page.waitForTimeout(100);
  assert.equal(await dialog.getAttribute("open"), null);
  assert.equal(await page.evaluate(() => document.body.classList.contains("dialog-open")), false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-project-open")), "sports", "focus should return to opener");

  await page.locator("[data-project-open='dashboard']").click();
  await page.waitForTimeout(100);
  assert.match(await page.textContent("#dialog-title"), /Dashboard UI/);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  assert.equal(await dialog.getAttribute("open"), null);

  await goto(page, "/projects.html#dashboard-ui");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("#dashboard-ui").isVisible(), true);
  assert.deepEqual(page._errors, []);
  await context.close();
});

test("contact form validates fields and prepares email and WhatsApp handoff", async () => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await newPage(context);
  await goto(page, "/contact.html");

  await page.click("[data-contact-form] button[type='submit']");
  for (const id of ["#contact-name", "#contact-email", "#contact-subject", "#contact-message"]) {
    assert.equal(await page.getAttribute(id, "aria-invalid"), "true", `${id} should be marked invalid`);
  }
  for (const id of ["#name-error", "#email-error", "#subject-error", "#message-error"]) {
    assert.ok((await page.textContent(id)).trim().length > 0, `${id} should explain the problem`);
  }
  assert.equal(await page.evaluate(() => document.activeElement?.id), "contact-name", "first invalid field should be focused");
  assert.equal(await page.locator("[data-form-status]").isVisible(), false);

  await page.fill("#contact-name", "Youssef Test");
  await page.fill("#contact-email", "not-an-email");
  await page.locator("#contact-email").blur();
  assert.equal(await page.getAttribute("#contact-email", "aria-invalid"), "true");
  assert.match(await page.textContent("#email-error"), /valid email/i);

  await page.fill("#contact-email", "client@example.com");
  await page.selectOption("#contact-subject", { index: 1 });
  await page.fill("#contact-message", "Short");
  await page.locator("#contact-message").blur();
  assert.equal(await page.getAttribute("#contact-message", "aria-invalid"), "true");

  await page.fill(
    "#contact-message",
    "Hello Youssef, I would love to discuss a new web project with you and your team."
  );
  assert.equal(await page.getAttribute("#contact-message", "aria-invalid"), "false");
  assert.match(await page.textContent("[data-message-count]"), /^\d+ \/ 1000$/);

  await page.click("[data-contact-form] button[type='submit']");
  await page.waitForTimeout(300);
  const status = page.locator("[data-form-status]");
  assert.equal(await status.isVisible(), true, "status should appear after a valid submit");
  const statusText = await status.textContent();
  assert.match(statusText, /email app is opening/i);
  assert.match(statusText, /Nothing has been sent yet/i);
  const hrefs = await status.locator("a").evaluateAll((els) => els.map((el) => el.getAttribute("href") || ""));
  assert.equal(hrefs.length, 2);
  assert.match(hrefs[0], /^mailto:youssefsaaf2007@gmail\.com\?subject=/);
  assert.match(decodeURIComponent(hrefs[0]), /Portfolio enquiry/);
  assert.match(hrefs[1], /^https:\/\/wa\.me\/212721662591\?text=/);
  assert.match(decodeURIComponent(hrefs[1]), /client@example\.com/);

  await page.click("[data-copy]");
  await page.waitForTimeout(200);
  assert.match(await page.textContent("[data-copy-status]"), /copied to clipboard/i);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "youssefsaaf2007@gmail.com");
  const ignored = page._errors.filter((entry) => !/mailto|ERR_ABORTED|ERR_UNKNOWN_URL_SCHEME/i.test(entry));
  assert.deepEqual(ignored, [], "unexpected runtime errors on contact page");
  await context.close();
});

test("responsive layouts do not overflow horizontally and navigation adapts", async () => {
  const sizes = [
    { width: 1440, height: 1000, mobile: false },
    { width: 1024, height: 900, mobile: false },
    { width: 768, height: 900, mobile: false },
    { width: 390, height: 844, mobile: true },
    { width: 360, height: 800, mobile: true },
    { width: 320, height: 700, mobile: true },
  ];
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
      isMobile: size.mobile,
      hasTouch: size.mobile,
      reducedMotion: "reduce",
    });
    const page = await newPage(context);
    for (const [name, pathname] of Object.entries(PAGES)) {
      await goto(page, pathname);
      const metrics = await page.evaluate(() => ({
        clientW: document.documentElement.clientWidth,
        scrollW: document.documentElement.scrollWidth,
      }));
      assert.ok(
        metrics.scrollW <= metrics.clientW + 1,
        `${name} at ${size.width}px should not overflow (scroll ${metrics.scrollW} vs client ${metrics.clientW})`
      );
      const navVisible = await page.isVisible(".site-nav");
      const toggleVisible = await page.isVisible(".nav-toggle");
      if (size.width <= 960) {
        assert.equal(navVisible, false, `${name} at ${size.width}px should hide desktop nav`);
        assert.equal(toggleVisible, true, `${name} at ${size.width}px should show menu toggle`);
      } else {
        assert.equal(navVisible, true, `${name} at ${size.width}px should show desktop nav`);
        assert.equal(toggleVisible, false, `${name} at ${size.width}px should hide menu toggle`);
      }
    }
    await context.close();
  }
});

test("download CV buttons point to the generated PDF on every page that offers it", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await newPage(context);
  let found = 0;
  for (const pathname of ["/", "/about.html", "/404.html"]) {
    await goto(page, pathname);
    const links = await page.locator("a[href='assets/Youssef-Saaf-CV.pdf'][download]").count();
    assert.ok(links > 0, `${pathname} should offer the CV download`);
    found += links;
  }
  assert.ok(found >= 3);
  await context.close();
});
