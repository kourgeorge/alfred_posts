// @ts-nocheck -- browser tests are written loosely (page.evaluate callbacks, sample state); running them is the check.
import { test, expect } from '@playwright/test';

const longHebrew = 'יצירת הפוסט נכשלה כי שירות הבינה המלאכותית לא הגיב בזמן. נסו שוב בעוד כמה דקות, ואם הבעיה חוזרת בדקו את מפתח ה-API ואת ההגדרות של המודל בעמוד ההגדרות.';

for (const [name, width, height] of [['desktop', 1280, 800], ['phone', 360, 740]]) {
  test(`long Hebrew error toast fits the screen on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem('alfred-ui-language', 'he'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.evaluate(text => {
      const el = document.querySelector('#toast');
      el.textContent = text;
      el.className = 'visible error';
    }, longHebrew);
    const toast = page.locator('#toast');
    await expect(toast).toBeVisible();
    await page.waitForTimeout(500); // let the slide-in animation finish
    const box = await toast.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    const clipped = await toast.evaluate(el => ({ w: el.scrollWidth - el.clientWidth, h: el.scrollHeight - el.clientHeight }));
    expect(clipped.w).toBeLessThanOrEqual(1);
    expect(clipped.h).toBeLessThanOrEqual(1);
    expect(box.width).toBeGreaterThan(Math.min(width, 400) - 40);
  });
}
