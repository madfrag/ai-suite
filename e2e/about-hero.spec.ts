import { test, expect } from '@playwright/test';

// Owner bug 2026-12-19: on hover the 3x3 tiles join into one picture, but thin
// lines showed between them. The photo is swapped for one solid colour, so any
// pixel in the joined picture that differs from it is a seam.
// A 64x64 solid green PNG (a 1x1 one blurs at its edges when scaled up).
const SOLID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAe0lEQVR4nO3PQQ0AIBDAsFOCEjTh/4kIHg3JkgnoZp39dcMFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjx2AfyRgLX8XTpdAAAAAElFTkSuQmCC',
  'base64'
);

for (const width of [1280, 1366, 390]) {
  test(`the hero picture has no seams on hover at ${width}px`, async ({ page }) => {
    await page.route('https://picsum.photos/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: SOLID_PNG })
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/about');

    const grid = page.locator('.grid-tile').first().locator('..');
    await expect(page.locator('.grid-tile').first()).toHaveCSS('background-image', /url/);
    await grid.hover();
    await page.waitForTimeout(400);

    // The picture area: the grid minus its padding.
    const box = await grid.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(el).paddingLeft);
      return {
        x: r.x + pad + 2,
        y: r.y + pad + 2,
        width: r.width - 2 * pad - 4,
        height: r.height - 2 * pad - 4,
      };
    });
    const buf = await page.screenshot({ clip: box });
    const shot = buf.toString('base64');

    const odd = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const [r0, g0, b0] = [d[0], d[1], d[2]];
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 12) n++;
      }
      return n;
    }, shot);
    expect(odd, 'pixels that differ from the photo colour (seams)').toBe(0);
  });
}
