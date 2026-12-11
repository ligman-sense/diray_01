import { expect, test, type Page } from "@playwright/test";
async function setup(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Theme").selectOption("light");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Open journal" }).click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
}
test("onboarding, entry, attachment, reload, search and export", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await setup(page);
  await page.getByRole("button", { name: "Today" }).click();
  await page.getByRole("textbox", { name: "Entry title" }).click();
  await page.keyboard.insertText("Harbor notes");
  await page.getByRole("textbox", { name: "Journal text" }).click();
  await page.keyboard.insertText("The lavender market was quiet.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add attachment" }).click();
  await (
    await chooser
  ).setFiles({
    name: "memo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Keep this memory."),
  });
  await expect(page.getByRole("button", { name: "memo.txt" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Journal text" })).toHaveText(
    "The lavender market was quiet.",
  );
  await expect(page.getByRole("button", { name: "memo.txt" })).toBeVisible();
  await page.goto("/search");
  await page
    .getByRole("searchbox", { name: "Search journal" })
    .fill("lavender");
  await expect(page.getByRole("link", { name: /Harbor notes/ })).toBeVisible();
  await page.goto("/export");
  await page.getByLabel("File format").selectOption("zip");
  const result = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download export" }).click();
  expect((await result).suggestedFilename()).toBe("journal.zip");
  expect(errors).toEqual([]);
});
test("app lock hides entries and verifies the PIN", async ({ page }) => {
  await setup(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Privacy", exact: true }).click();
  const enter = async (pin: string) => {
    for (const digit of pin) await page.getByRole("button", { name: digit, exact: true }).click();
  };
  await page.getByRole("button", { name: "Set PIN", exact: true }).click();
  await enter("4207");
  await expect(page.getByRole("group", { name: "Confirm PIN" })).toBeVisible();
  await enter("4207");
  await page.getByRole("button", { name: "Lock now" }).click();
  await expect(page.getByRole("heading", { name: "VB Diary is locked" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with PIN" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await enter("4208");
  await expect(page.getByRole("alert")).toContainText("didn’t match");
  await enter("4207");
  await expect(page.getByRole("heading", { name: "VB Diary is locked" })).toHaveCount(0);
});
test("installed shell works when offline", async ({ page, context }) => {
  await setup(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await page.getByRole("button", { name: "Today" }).click();
  await page.getByRole("textbox", { name: "Entry title" }).click();
  await page.keyboard.insertText("Offline entry");
  await page.getByRole("textbox", { name: "Journal text" }).click();
  await page.keyboard.insertText("Written offline.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
});
const screens = [
  ["calendar", "/calendar"],
  ["timeline", "/timeline"],
  ["map", "/map"],
  ["gallery", "/gallery"],
  ["memories", "/memories"],
  ["search", "/search"],
  ["stats", "/stats"],
  ["settings", "/settings"],
  ["export", "/export"],
  ["import", "/import"],
  ["design", "/design"],
];
for (const theme of ["light", "dark"] as const)
  test("capture " + theme + " screens", async ({ page }, info) => {
    test.setTimeout(110000);
    await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
    await setup(page);
    await page.goto("/demo");
    await page.getByRole("button", { name: "Add demo entries" }).click();
    await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
    await page.goto("/settings");
    await page
      .getByRole("combobox", { name: "Theme", exact: true })
      .selectOption(theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const [name, path] of screens) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByLabel("Loading journal", { exact: true })).toHaveCount(0);
      await expect(page.locator("#main .page > .skeleton[aria-label=Loading]")).toHaveCount(0);
      if (name === "settings") {
        await expect(page.getByRole("group", { name: "Settings sections" })).toBeVisible();
      }
      if (name === "timeline") {
        await expect(page.getByRole("link", { name: /First light at the harbor/ }).first()).toBeVisible();
        await expect(page.locator(".entry-card-actions img").first()).toBeVisible();
      }
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(info.project.name === "mobile" ? 360 : 1280);
      await page.screenshot({
        path: info.outputPath(theme + "-" + name + ".png"),
        animations: "disabled",
        fullPage: true,
      });
      if (
        [
          "today",
          "calendar",
          "timeline",
          "gallery",
          "settings",
          "stats",
        ].includes(name)
      ) {
        await expect(page).toHaveScreenshot(theme + "-" + name + ".png", {
          animations: "disabled",
          maxDiffPixelRatio: 0.015,
        });
      }
    }
    await page.goto("/entry/demo-0");
    await expect(
      page.getByRole("textbox", { name: "Entry title" }),
    ).toHaveValue("First light at the harbor");
    await page.screenshot({
      path: info.outputPath(theme + "-editor.png"),
      animations: "disabled",
      fullPage: true,
    });
    await expect(page).toHaveScreenshot(theme + "-editor.png", {
      animations: "disabled",
      maxDiffPixelRatio: 0.015,
    });
  });

test("encrypted vault protects private fields and restores entry and attachment after reload", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Today" }).click();
  await page.getByRole("textbox", { name: "Entry title" }).click();
  await page.keyboard.insertText("Cipher diary");
  await page.getByRole("textbox", { name: "Journal text" }).click();
  await page.keyboard.insertText("This sentence belongs inside the vault.");
  const path = new URL(page.url()).pathname;
  const media = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(
      new File(["Sensitive attachment"], "private.txt", { type: "text/plain" }),
    );
    return data;
  });
  await page
    .locator("article.editor")
    .dispatchEvent("drop", { dataTransfer: media });
  await media.dispose();
  await expect(page.getByRole("button", { name: "private.txt" })).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Privacy", exact: true }).click();
  await page.getByRole("button", { name: "Enable encrypted vault" }).click();
  await page
    .getByLabel("Vault password", { exact: true })
    .fill("journal-secret-demo-2031");
  await page
    .getByLabel("Confirm vault password")
    .fill("journal-secret-demo-2031");
  await page.getByRole("button", { name: "Encrypt journal" }).click();
  await expect(
    page.getByText("Vault encrypted", { exact: true }),
  ).toBeVisible();
  const tables = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("journal-private");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await Promise.all(
        ["entries", "attachments"].map(
          (name) =>
            new Promise<Record<string, unknown>[]>((resolve, reject) => {
              const request = database
                .transaction(name)
                .objectStore(name)
                .getAll();
              request.onsuccess = () =>
                resolve(request.result as Record<string, unknown>[]);
              request.onerror = () => reject(request.error);
            }),
        ),
      );
    } finally {
      database.close();
    }
  });
  expect(tables[0][0]).toHaveProperty("journalCipher");
  expect(tables[0][0]).not.toHaveProperty("plainText");
  expect(tables[1][0]).not.toHaveProperty("blob");
  await page.goto(path);
  await expect(
    page.getByRole("heading", { name: "Unlock encrypted journal" }),
  ).toBeVisible();
  await page.getByLabel("Vault password").fill("journal-secret-demo-2031");
  await page.getByRole("button", { name: "Unlock vault" }).click();
  await expect(page.getByRole("textbox", { name: "Entry title" })).toHaveValue(
    "Cipher diary",
  );
  await expect(page.getByRole("button", { name: "private.txt" })).toBeVisible();
  await page.getByRole("textbox", { name: "Journal text" }).click();
  await page.keyboard.insertText("Edited after unlock.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to calendar" }).click();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page.getByRole("textbox", { name: "Entry title" })).toHaveValue(
    "Cipher diary",
  );
});

test("exports documents and restores a ZIP backup into a fresh journal", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(60000);
  await setup(page);
  await page.getByRole("button", { name: "Today" }).click();
  await page.getByRole("textbox", { name: "Entry title" }).click();
  await page.keyboard.insertText("Portable journal");
  await page.getByRole("textbox", { name: "Journal text" }).click();
  await page.keyboard.insertText("A page I can keep.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page.goto("/export");
  let zipPath = "";
  for (const format of ["pdf", "docx", "html", "txt", "json", "zip"]) {
    await page
      .getByRole("combobox", { name: "File format" })
      .selectOption(format);
    const result = page.waitForEvent("download", { timeout: 8000 });
    await page.getByRole("button", { name: "Download export" }).click();
    const download = await result;
    expect(download.suggestedFilename()).toBe("journal." + format);
    expect(await download.failure()).toBeNull();
    if (format === "zip") {
      zipPath = info.outputPath("backup.zip");
      await download.saveAs(zipPath);
    }
  }
  const other = await browser.newContext();
  try {
    const fresh = await other.newPage();
    await fresh.goto(new URL("/", page.url()).href);
    await fresh.getByRole("button", { name: "Continue" }).click();
    await fresh.getByRole("button", { name: "Continue" }).click();
    await fresh.getByRole("button", { name: "Open journal" }).click();
    await expect(
      fresh.getByRole("heading", { name: "Calendar" }),
    ).toBeVisible();
    await fresh.goto(new URL("/import", page.url()).href);
    await fresh
      .getByRole("combobox", { name: "Source" })
      .selectOption("journal");
    await fresh.getByLabel("Journal files").setInputFiles(zipPath);
    await fresh.getByRole("button", { name: "Preview import" }).click();
    await expect(
      fresh.getByRole("heading", { name: "Import preview" }),
    ).toBeVisible();
    await fresh.getByRole("button", { name: "Import entries" }).click();
    await expect(
      fresh.getByRole("status").filter({ hasText: "1 entries imported" }),
    ).toBeVisible();
    await fresh.goto(new URL("/timeline", page.url()).href);
    await expect(
      fresh.getByRole("link", { name: /Portable journal/ }),
    ).toBeVisible();
  } finally {
    await other.close().catch(() => {});
  }
});
test("layout stays within tablet and wide desktop viewports", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Desktop emulation provides deterministic viewport widths",
  );
  await setup(page);
  for (const width of [768, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    for (const path of ["/", "/calendar", "/search", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});

test("calendar opens one editable entry per date without saving an empty draft", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await setup(page);
  await expect(page).toHaveTitle("VB Diary");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "December 2026" })).toBeInViewport();
  await page
    .getByRole("button", { name: "New entry", exact: true })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByText("Choose a date to write or edit its entry."),
  ).toBeVisible();
  await page.getByRole("button", { name: "08/12/2026, write entry" }).click();
  await expect(page.getByText("08/12/2026", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Time", { exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Entry title" }).click();
  await page.keyboard.insertText("Only a title");
  await page.getByRole("button", { name: "Back to calendar" }).click();
  await page.getByRole("button", { name: "08/12/2026, write entry" }).click();
  await expect(page.getByRole("textbox", { name: "Entry title" })).toHaveValue(
    "",
  );
  const body = page.getByRole("textbox", { name: "Journal text" });
  await body.click();
  await page.keyboard.insertText("One page for this date.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to calendar" }).click();
  await page.getByRole("button", { name: "08/12/2026, edit entry" }).click();
  await expect(body).toHaveText("One page for this date.");
  await expect(
    page.getByRole("button", { name: /delete entry|move to trash/i }),
  ).toHaveCount(0);
  await body.fill("Updated page.");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page.goto("/timeline");
  await expect(page.locator("article.entry-card")).toHaveCount(1);
  await expect(page.getByText("Updated page.")).toBeVisible();
});

test("imports portable dates, previews merges and skips a repeated file", async ({ page }) => {
  await setup(page);
  await page.goto("/import");
  await page.getByLabel("Source").selectOption("portable");
  const file = {
    name: "diary.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "vb-diary-migration",
      version: 1,
      entries: [
        { date: "2024-03-16", text: "First entry" },
        { date: "2024-03-16", text: "Second entry" },
        { date: "2024-03-17", text: "Next day" },
        { date: "2024-02-30", text: "Invalid date" },
      ],
    })),
  };
  await page.getByLabel("Journal files").setInputFiles(file);
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText(/3 valid records.*1 invalid records/)).toBeVisible();
  await expect(page.getByText("Dates to merge: 16/03/2024")).toBeVisible();
  await page.getByRole("button", { name: "Import entries" }).click();
  await expect(page.getByText("3 entries imported")).toBeVisible();
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText(/3 existing entries will be skipped/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Import entries" })).toBeDisabled();
  await page.goto("/day/2024-03-16");
  const body = page.getByRole("textbox", { name: "Journal text" });
  await expect(body).toContainText("First entry");
  await expect(body).toContainText("Second entry");
  await page.goto("/day/2024-03-17");
  await expect(body).toHaveText("Next day");
});
