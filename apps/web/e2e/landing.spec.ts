import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

test("landing demo uses local conversations and the web composer", async ({
  page,
}) => {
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
    if (url === "https://lemma.test/" || url === "https://lemma.test/chat.js") {
      return route.fulfill({
        path: resolve(root, url.endsWith("/") ? "index.html" : "chat.js"),
        headers: { "Content-Security-Policy": csp },
      });
    }
    errors.push(url);
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("https://lemma.test/");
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
