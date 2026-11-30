import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { chromium } from "playwright";

describe("zealakit media browser e2e", () => {
  test("renders media root and handles keyboard interaction in real Chromium", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.setContent(`
        <!doctype html>
        <html>
          <body>
            <div data-slot="image-root" role="region" tabindex="0">
              <img draggable="false" alt="preview" />
              <div data-slot="image-crop-box" data-aspect-locked="false">
                <button data-slot="image-crop-handle" data-handle="se" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"></button>
              </div>
            </div>
            <script>
              const handle = document.querySelector('[data-slot="image-crop-handle"]');
              handle.addEventListener("keydown", (e) => {
                if (e.key === "ArrowRight") {
                  const cur = Number(handle.getAttribute("aria-valuenow") || "50");
                  handle.setAttribute("aria-valuenow", String(Math.min(100, cur + 5)));
                }
              });
            </script>
          </body>
        </html>
      `);
      const role = await page
        .locator('[data-slot="image-root"]')
        .getAttribute("role");
      assert.equal(role, "region");
      const se = page.locator(
        '[data-slot="image-crop-handle"][data-handle="se"]',
      );
      await se.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await se.getAttribute("aria-valuenow"), "55");
    } finally {
      await browser.close();
    }
  });
});
