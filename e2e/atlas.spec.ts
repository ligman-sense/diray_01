import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const endpoint = "http://localhost:3998/api/v1";
const privateText = "These words should never reach the API in plaintext.";
const archivePassword = "sample-archive-password-2026";
const accountPassword = "sample-account-password-2026";

async function onboard(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Open journal" }).click();
  await expect(
    page.getByRole("heading", { name: "A moment for yourself." }),
  ).toBeVisible();
}

async function configure(page: Page, encryptionPassword: string) {
  await page.goto("/sync");
  await page.getByLabel("Storage provider").selectOption("atlas");
  await page.getByLabel("Journal API URL").fill("http://localhost:3998");
  await page.getByLabel("Sync account email").fill("writer@example.test");
  await page.getByLabel("Sync account password").fill(accountPassword);
  await page.getByLabel("Sync archive password").fill(encryptionPassword);
}

test("Atlas sync keeps the journal encrypted and restores it on a fresh device", async ({
  page,
  browser,
}) => {
  let stored: Buffer | undefined;
  let revision = '"test-1"';
  let uploads = 0;
  const cors = {
    "Access-Control-Allow-Origin": "http://localhost:4173",
    "Access-Control-Expose-Headers": "ETag",
    "Access-Control-Allow-Headers":
      "Authorization, Content-Type, If-Match, If-None-Match",
    "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  };
  async function stub(target: Page) {
    await target.route(endpoint + "/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: cors });
        return;
      }
      if (req.url().includes("/auth/")) {
        expect(req.postDataJSON()).toEqual({
          email: "writer@example.test",
          password: accountPassword,
          accessOnly: true,
        });
        await route.fulfill({
          headers: cors,
          json: { accessToken: "test-token", userId: "test-writer" },
        });
        return;
      }
      expect(req.headers().authorization).toBe("Bearer test-token");
      if (req.method() === "GET") {
        if (stored) {
          await route.fulfill({
            headers: { ...cors, ETag: revision },
            contentType: "application/octet-stream",
            body: stored,
          });
        } else {
          await route.fulfill({
            status: 404,
            headers: cors,
            json: { error: "No journal archive" },
          });
        }
        return;
      }
      expect(req.method()).toBe("PUT");
      if (stored) expect(req.headers()["if-match"]).toBe(revision);
      else expect(req.headers()["if-none-match"]).toBe("*");
      const data = req.postDataBuffer();
      expect(data?.subarray(0, 8).toString()).toBe("JOURNAL1");
      expect(data?.includes(privateText)).toBe(false);
      expect(data?.includes(archivePassword)).toBe(false);
      stored = data ?? undefined;
      revision = '"test-' + ++uploads + '"';
      await route.fulfill({ status: 204, headers: cors });
    });
  }
  await stub(page);
  await onboard(page);
  await page.getByRole("button", { name: "Write an entry" }).click();
  await page.getByRole("textbox", { name: "Entry title" }).fill("Atlas memory");
  const editor = page.getByRole("textbox", { name: "Journal text" });
  await editor.click();
  await page.keyboard.insertText(privateText);
  await expect(page.getByText("9 words", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await configure(page, archivePassword);
  await page
    .getByRole("button", { name: "Create sync account and sync" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Sync complete." }),
  ).toBeVisible();
  expect(uploads).toBe(1);

  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    serviceWorkers: "block",
  });
  try {
    const fresh = await context.newPage();
    await stub(fresh);
    await onboard(fresh);
    await configure(fresh, "another-password");
    await fresh.getByRole("button", { name: "Sync now" }).click();
    await expect(
      fresh.getByRole("status").filter({ hasText: "Sync failed." }),
    ).toBeVisible();
    expect(uploads).toBe(1);
    await fresh.getByLabel("Sync archive password").fill(archivePassword);
    await fresh.getByRole("button", { name: "Sync now" }).click();
    await expect(
      fresh.getByRole("status").filter({ hasText: "Sync complete." }),
    ).toBeVisible();
    await fresh.goto("/timeline");
    await fresh.getByRole("link", { name: /Atlas memory/ }).click();
    await expect(
      fresh.getByRole("textbox", { name: "Journal text" }),
    ).toHaveText(privateText);
  } finally {
    await context.close();
  }
});
