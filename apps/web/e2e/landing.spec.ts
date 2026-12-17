import { devices, expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

async function openLanding(page: Page) {
  const root = resolve("../../design/prototypes/lemma");
  const config = await readFile(
    "../../deploy/nginx/lemma-landing.conf",
    "utf8",
  );
  const csp = config.match(/Content-Security-Policy "([^"]+)"/)![1];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    const { origin, pathname } = new URL(url);
    if (
      origin === "https://lemma.test" &&
      ["/", "/chat.js", "/beta/chats.png"].includes(pathname)
    ) {
      return route.fulfill({
        path: resolve(
          root,
          pathname === "/" ? "index.html" : pathname.slice(1),
        ),
        headers: { "Content-Security-Policy": csp },
      });
    }
    errors.push(url);
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("https://lemma.test/");
  return errors;
}

test("download card opens the iPhone listing and Android downloads", async ({
  page,
}) => {
  const errors = await openLanding(page);
  const card = page.getByRole("region", { name: "Lemma на телефоне" });
  const download = page.getByRole("link", { name: "Скачать", exact: true });
  await expect(download).toBeInViewport();
  await download.click();
  await expect(card.getByRole("heading")).toBeInViewport();
  const apple = card.getByRole("link", { name: "Скачать на iPhone" });
  const android = card.getByRole("link", { name: "Скачать для Android" });
  await expect(apple).toHaveAttribute(
    "href",
    "https://apps.apple.com/app/id6818282256",
  );
  await expect(android).toHaveAttribute("href", "/beta/");
  await expect(card.locator("img")).toHaveJSProperty("naturalWidth", 1080);
  for (const width of [1440, 1024, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(card).toBeVisible();
    expect(
      await card.evaluate(
        (el) =>
          [el, ...el.querySelectorAll("a, h2, p")].every(
            (node) => node.scrollWidth <= node.clientWidth + 1,
          ) && document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

test("landing demo uses local conversations and the web composer", async ({
  page,
}) => {
  const errors = await openLanding(page);
  const demo = page.frameLocator("#chat-frame");
  const field = demo.locator("textarea.composer__input");
  const log = demo.getByRole("log");
  const button = (name: string) =>
    demo.getByRole("button", { name, exact: true });
  await page.locator(".actions [data-demo]").click();
  await button("Я могу выйти").click();
  await expect(log).toContainText("Ответили 2 из 2");
  await button("Изменить").click();
  await button("Не смогу").click();
  await expect(log).toContainText("Не смогу");
  await field.fill("   ");
  await expect(button("Отправить")).toBeDisabled();
  await field.fill("Привет, Лем!");
  await field.press("Shift+Enter");
  await field.pressSequentially("Как заморозить абонемент?");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(log).toContainText("Привет, Лем!");
  await expect(log).toContainText("Правила клуба, п. 4");
  await log.locator("summary").last().click();
  await expect(log.getByText(/Заявку на заморозку/)).toBeVisible();
  await field.fill("Черновик");
  await page.locator('[data-room="1"]').click();
  await expect(field).toHaveValue("");
  await button("Готово").click();
  await expect(button("Вернуть в работу")).toBeVisible();
  await field.fill("Когда тренировка в бассейне?");
  await button("Отправить").click();
  await page.locator('[data-room="0"]').click();
  await expect(field).toHaveValue("Черновик");
  await expect(log).not.toContainText("тренировка в бассейне");
  if (await button("Все чаты").isVisible()) await button("Все чаты").click();
  await demo.locator(".chat-row").nth(1).click();
  await expect(log).toContainText("в 16:00. Расписание");
  await expect(page.locator('[data-room="1"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator('[data-room="2"]').click();
  await expect(demo.locator(".conversation-head")).toContainText(
    "Правила клуба",
  );
  await field.fill("@Ле");
  await demo.locator(".mention-menu__item").first().click();
  await expect(field).toHaveValue(/@Лем/);
  await demo.locator('input[type="file"]:not([accept])').setInputFiles({
    name: "расписание.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Демо"),
  });
  await field.fill("**Важно** <img src=x>");
  await button("Отправить").click();
  await expect(log.locator(".message__body strong").last()).toHaveText("Важно");
  await expect(log).toContainText("расписание.txt");
  await page.locator("#reset-demo").click();
  await expect(log).not.toContainText("Важно");
  await page.locator("#workday summary").last().click();
  await expect(page.locator(".almanac span")).toHaveText("21:00");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});

async function openBeta(page: Page) {
  const root = resolve("../../design/prototypes/lemma/beta");
  const config = await readFile(
    "../../deploy/nginx/lemma-landing.conf",
    "utf8",
  );
  const csp = config.match(/Content-Security-Policy "([^"]+)"/)![1];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const { origin, pathname } = new URL(route.request().url());
    const file = pathname.slice("/beta/".length) || "index.html";
    if (
      origin === "https://lemma.test" &&
      pathname.startsWith("/beta/") &&
      [
        "index.html",
        "qr.svg",
        "chats.png",
        "onest.woff2",
        "onest-cyr.woff2",
      ].includes(file)
    ) {
      return route.fulfill({
        path: resolve(root, file),
        headers: { "Content-Security-Policy": csp },
      });
    }
    if (pathname !== "/favicon.svg") errors.push(pathname);
    return route.abort();
  });
  await page.goto("https://lemma.test/beta/");
  return errors;
}

test("Android beta separates group access, enrollment, installation and login", async ({
  page,
}) => {
  const errors = await openBeta(page);
  await page.getByText("Установить через Google Play", { exact: true }).click();
  const steps = page
    .getByRole("list", { name: "Как начать тестирование" })
    .getByRole("listitem");
  await expect(steps).toHaveCount(4);
  const links = [
    // The group root opens the private conversation list for non-members.
    [
      "Вступить в группу",
      "https://groups.google.com/g/lemma-chat-android/about",
    ],
    [
      "Перейти к тесту",
      "https://play.google.com/apps/testing/com.comamessenger.app",
    ],
    [
      "Скачать в Google Play",
      "https://play.google.com/store/apps/details?id=com.comamessenger.app",
    ],
  ];
  for (const [index, [name, href]] of links.entries()) {
    const link = steps.nth(index).getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await expect(steps.nth(1)).toContainText("Стать тестировщиком");
  await expect(steps.nth(2)).toContainText("«Установить»");
  await expect(steps.nth(3)).toContainText("Войдите по приглашению");
  await expect(steps.nth(3)).toContainText("«Принять приглашение»");
  await expect(steps.nth(3)).toContainText("«Адрес сервера»");
  await expect(
    page.getByText("Группа Google не даёт доступа к чатам"),
  ).toBeVisible();
  await expect(
    page.locator('a[href*="invite"],a[href*="internaltest"]'),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator(".phone img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  const open = page.getByRole("button", { name: "Открыть на телефоне" });
  if ((page.viewportSize()?.width ?? 0) > 760) {
    await open.click();
    const qr = page.getByRole("dialog");
    await expect(qr).toBeVisible();
    await expect
      .poll(() =>
        qr.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
    await qr.getByRole("button", { name: "Закрыть" }).click();
    await expect(qr).toBeHidden();
  } else {
    await expect(open).toBeHidden();
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});

test.describe("Beta on Android", () => {
  test.use({
    userAgent: devices["Pixel 7"].userAgent,
    viewport: { width: 360, height: 800 },
  });

  test("direct APK download works without Play enrollment", async ({
    browserName,
    page,
  }) => {
    const errors = await openBeta(page);
    const apk = page.getByRole("link", { name: "Скачать APK", exact: true });
    await expect(apk).toBeInViewport();
    await expect(page.getByText("Вступите в группу Google")).toBeHidden();
    await expect(page.locator("main")).not.toContainText("14 дней");
    const name = await apk.getAttribute("download");
    expect(name).toMatch(/^lemma-\d+\.\d+\.\d+-\d+\.apk$/);
    await expect(apk).toHaveAttribute("href", `/beta/${name}`);
    if (browserName === "chromium") {
      await page.route(`https://lemma.test/beta/${name}`, (route) =>
        route.fulfill({
          contentType: "application/octet-stream",
          body: "apk download test",
        }),
      );
      const download = page.waitForEvent("download");
      await apk.click();
      expect((await download).suggestedFilename()).toBe(name);
    }
    await page.getByText("Как установить APK?", { exact: true }).click();
    const manifest = await readFile(
      "../../design/prototypes/lemma/beta/android.sha256",
      "utf8",
    );
    const [hash, filename] = manifest.trim().split(/\s+/);
    expect(filename).toBe(name);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    await expect(page.locator("#apk code")).toHaveText(hash);
    await page.setViewportSize({ width: 320, height: 650 });
    await page.evaluate(() => (document.body.style.fontSize = "24px"));
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });

  test("opens Play Store with a fallback to tester enrollment", async ({
    page,
  }) => {
    const errors = await openBeta(page);
    await page
      .getByText("Установить через Google Play", { exact: true })
      .click();
    const install = page.getByRole("link", { name: "Скачать в Google Play" });
    const enrollment =
      "https://play.google.com/apps/testing/com.comamessenger.app";
    await expect(install).toHaveAttribute(
      "href",
      "intent://play.google.com/store/apps/details?id=com.comamessenger.app" +
        "#Intent;scheme=https;package=com.android.vending;S.browser_fallback_url=" +
        encodeURIComponent(enrollment) +
        ";end",
    );
    await expect(install).not.toHaveAttribute("target", "_blank");
    const help = page.locator(".install-help");
    await help.locator("summary").click();
    await expect(help.getByRole("link")).toBeVisible();
    await expect(help.getByRole("link")).toHaveAttribute("href", enrollment);
    await expect(help).toContainText("You are a tester");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    expect(errors).toEqual([]);
  });
});
