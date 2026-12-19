import { test, expect, type Page } from '@playwright/test';
import { CONSENT_STORAGE_KEY, CONSENT_VERSION } from '../src/lib/consent';

// These flows mock the API layer with page.route() rather than hitting real
// providers — CI only has placeholder OPENAI_API_KEY / SUPABASE creds (see
// ci.yml), so this is what makes the flows deterministic and secret-free
// while still exercising real client code (streaming parser, DOM updates,
// the a11y labels wired up in e2e/a11y.spec.ts's companion fixes).

// The tool pages are gated behind a consent dialog (see ConsentGate). Every
// flow below is about the tools themselves, so start from "already agreed";
// e2e/consent.spec.ts covers the dialog.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(([key, v]) => window.localStorage.setItem(key, JSON.stringify({ v })), [
    CONSENT_STORAGE_KEY,
    CONSENT_VERSION,
  ] as const);
});

test.describe('homepage navigation', () => {
  test('Try Now links route to the right tool', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('link', { name: /Try Now/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/summarizer$/);
  });

  // /chatbot redirects to a fresh /chatbot/<uuid>. Regression: a redirect()
  // inside the streamed render was swallowed by the client router, so the
  // first click on the card did nothing and a second click was needed.
  test('a single click on the chatbot Try Now lands in a chat session', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page
      .getByRole('link', { name: /Try Now/ })
      .nth(1)
      .click();
    await expect(page).toHaveURL(/\/chatbot\/[0-9a-f-]{36}$/, { timeout: 3000 });
  });
});

test.describe('summarizer flow', () => {
  test('submitting text renders the mocked summary', async ({ page }) => {
    await page.route('**/api/summarize', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ summaryText: 'This is a mocked summary.' }),
      })
    );

    await page.goto('/summarizer');
    await page.getByLabel('Input Text').fill('Some long article text to summarize.');
    await page.getByRole('button', { name: 'Summarize' }).click();

    await expect(page.getByText('This is a mocked summary.')).toBeVisible();
  });

  test('shows the API error message on failure', async ({ page }) => {
    await page.route('**/api/summarize', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Daily summary limit reached (20/day). Try again tomorrow.',
        }),
      })
    );

    await page.goto('/summarizer');
    await page.getByLabel('Input Text').fill('Some long article text to summarize.');
    await page.getByRole('button', { name: 'Summarize' }).click();

    // Next's own route-announcer div also has role="alert" (empty, for its own
    // purposes), so scope to the app's error message by text.
    await expect(
      page.getByRole('alert').filter({ hasText: 'Daily summary limit reached' })
    ).toBeVisible();
  });
});

/**
 * Writes rows straight into the app's IndexedDB (database "ai-suite"), then
 * reloads so the page reads them. Call it once the chat has mounted, which is
 * when the app has created the database and its tables.
 */
async function seedLocalDb(page: Page, rows: { chatSessions?: object[]; chatMessages?: object[] }) {
  await expect(page.getByLabel('Message', { exact: true })).toBeVisible();
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ai-suite');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['chatSessions', 'chatMessages'], 'readwrite');
          for (const row of rows.chatSessions ?? []) tx.objectStore('chatSessions').put(row);
          for (const row of rows.chatMessages ?? []) tx.objectStore('chatMessages').add(row);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    rows
  );
  await page.reload();
}

/** How many chat messages the app has stored in this browser. */
function countStoredMessages(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('ai-suite');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const count = db.transaction('chatMessages').objectStore('chatMessages').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
      })
  );
}

const sessionIdOf = (page: Page) => page.url().split('/').at(-1)!;

test.describe('chatbot flow', () => {
  test('sending a message renders the streamed reply', async ({ page }) => {
    await page.route('**/api/chat/send', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: [
          JSON.stringify({ type: 'response.output_text.delta', delta: 'Hello ' }),
          JSON.stringify({ type: 'response.output_text.delta', delta: 'there!' }),
          JSON.stringify({ type: 'response.completed' }),
        ].join('\n'),
      })
    );

    await page.goto('/chatbot');
    // exact: true — otherwise this substring-matches the log region's
    // aria-label="Chat messages" too ("messages" contains "message").
    await page.getByLabel('Message', { exact: true }).fill('Hi assistant');
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(page.getByText('Hello there!')).toBeVisible();
  });

  // Owner request 2026-12-19: with a mouse, the cursor waits in the message
  // box on load and comes back after each answer (sending disables the box,
  // which takes the focus away).
  test('the cursor is in the message box on load and after an answer', async ({ page }) => {
    await page.route('**/api/chat/send', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: [
          JSON.stringify({ type: 'response.output_text.delta', delta: 'Done.' }),
          JSON.stringify({ type: 'response.completed' }),
        ].join('\n'),
      })
    );
    await page.goto('/chatbot');
    const input = page.getByLabel('Message', { exact: true });
    await expect(input).toBeFocused();

    await page.keyboard.type('Hi');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Done.')).toBeVisible();
    await expect(input).toBeFocused();
  });

  test('a reload shows the earlier messages from this browser', async ({ page }) => {
    let requests = 0;
    await page.route('**/api/chat/send', (route) => {
      requests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body:
          [
            JSON.stringify({ type: 'response.output_text.delta', delta: 'Stored reply' }),
            JSON.stringify({ type: 'response.completed' }),
          ].join('\n') + '\n', // the route ends every event with a newline
      });
    });

    await page.goto('/chatbot');
    await page.getByLabel('Message', { exact: true }).fill('Remember me');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Stored reply')).toBeVisible();
    // The answer is saved in the background: wait for the data, not the screen.
    await expect.poll(() => countStoredMessages(page)).toBe(2);

    await page.reload();
    const log = page.getByRole('log', { name: 'Chat messages' });
    await expect(log.getByText('Remember me')).toBeVisible();
    await expect(log.getByText('Stored reply')).toBeVisible();
    expect(requests).toBe(1);
  });

  test('New Chat starts a fresh session URL', async ({ page }) => {
    await page.goto('/chatbot');
    await expect(page).toHaveURL(/\/chatbot\/[0-9a-f-]{36}$/);
    const firstUrl = page.url();

    await page.getByRole('button', { name: 'New Chat' }).click();
    await expect(page).not.toHaveURL(firstUrl);
    await expect(page).toHaveURL(/\/chatbot\/[0-9a-f-]{36}$/);
  });

  test('private mode hides history and sends the conversation without a session id', async ({
    page,
  }) => {
    let sentBody: Record<string, unknown> | null = null;
    await page.route('**/api/chat/send', (route) => {
      sentBody = route.request().postDataJSON();
      return route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: [
          JSON.stringify({ type: 'response.output_text.delta', delta: 'Secret reply' }),
          JSON.stringify({ type: 'response.completed' }),
        ].join('\n'),
      });
    });

    await page.goto('/chatbot');
    await expect(page.getByText('Previous Chat Sessions')).toBeVisible();

    const sessionUrl = page.url();
    const privateSwitch = page.getByRole('checkbox', { name: 'Private mode' });
    const switchX = (await privateSwitch.boundingBox())!.x;
    await privateSwitch.click();
    // The button label changes width (New Chat -> Clear chat); the switch must not move
    expect((await privateSwitch.boundingBox())!.x).toBe(switchX);
    await expect(page).toHaveURL(/\/chatbot$/);
    await expect(page.getByText('Previous Chat Sessions')).toBeHidden();
    await expect(page.getByText('Private chat. Not saved, even in this browser.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear chat' })).toBeVisible();

    await page.getByLabel('Message', { exact: true }).fill('Hi privately');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Secret reply')).toBeVisible();
    await expect(page.getByText('Private chat. Not saved, even in this browser.')).toBeHidden();

    await page.getByRole('button', { name: 'Clear chat' }).click();
    await expect(page.getByText('Secret reply')).toBeHidden();
    await expect(page.getByText('Private chat. Not saved, even in this browser.')).toBeVisible();

    expect(sentBody).toEqual({
      summary: null,
      messages: [{ role: 'user', content: 'Hi privately' }],
    });

    // Leaving private mode restores the original session URL
    await page.getByRole('checkbox', { name: 'Private mode' }).click();
    await expect(page).toHaveURL(sessionUrl);
    await expect(page.getByText('Previous Chat Sessions')).toBeVisible();
  });

  test('previous sessions list scrolls on its own without squeezing the chat', async ({ page }) => {
    await page.goto('/chatbot');
    await seedLocalDb(page, {
      chatSessions: Array.from({ length: 30 }, (_, i) => ({
        id: `s${i}`,
        title: `Previous chat number ${i}`,
        createdAt: i,
        updatedAt: 1000 - i,
        summary: null,
        summarizedCount: 0,
      })),
    });
    const log = page.getByRole('log', { name: 'Chat messages' });
    const heightBefore = await log.evaluate((el) => el.clientHeight);

    await page.getByText('Previous Chat Sessions').click();
    await expect(page.getByText('Previous chat number 0')).toBeVisible();

    const listId = await page
      .getByRole('button', { name: 'Previous Chat Sessions' })
      .getAttribute('aria-controls');
    const { listOverflow, pageOverflow } = await page.evaluate((id) => {
      const list = document.getElementById(id!)!;
      return {
        listOverflow: list.scrollHeight - list.clientHeight,
        pageOverflow: document.documentElement.scrollHeight - innerHeight,
      };
    }, listId);
    expect(listOverflow).toBeGreaterThan(0);
    expect(pageOverflow).toBeLessThanOrEqual(0);
    expect(await log.evaluate((el) => el.clientHeight)).toBe(heightBefore);
  });

  test('only the message list scrolls, not the page', async ({ page }) => {
    await page.goto('/chatbot');
    const sessionId = sessionIdOf(page);
    await seedLocalDb(page, {
      chatSessions: [
        {
          id: sessionId,
          title: 'Long chat',
          createdAt: 0,
          updatedAt: 0,
          summary: null,
          summarizedCount: 0,
        },
      ],
      chatMessages: Array.from({ length: 40 }, (_, i) => ({
        sessionId,
        role: i % 2 ? 'assistant' : 'user',
        content: `Message number ${i} with some filler text`,
        createdAt: i,
      })),
    });
    const log = page.getByRole('log', { name: 'Chat messages' });
    await expect(log.getByText('Message number 39')).toBeVisible();

    const { pageOverflow, logOverflow } = await page.evaluate(() => ({
      pageOverflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      logOverflow: (() => {
        const el = document.querySelector('[role="log"]')!;
        return el.scrollHeight - el.clientHeight;
      })(),
    }));
    expect(pageOverflow).toBeLessThanOrEqual(0);
    expect(logOverflow).toBeGreaterThan(0);
  });
});

// Terminal UI review findings: focus and phone layout.
// WCAG contrast ratio between two computed rgb() colours.
function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const [r, g, bl] = c
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map((v) => {
        const x = Number(v) / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`terminal UI stays usable (${theme})`, () => {
    test.beforeEach(async ({ context }) => {
      await context.addCookies([{ name: 'theme', value: theme, url: 'http://localhost:3000' }]);
    });

    test('the copy button stays readable when focused', async ({ page }) => {
      await page.goto('/chatbot');
      const sessionId = sessionIdOf(page);
      await seedLocalDb(page, {
        chatSessions: [
          {
            id: sessionId,
            title: 'A chat',
            createdAt: 0,
            updatedAt: 0,
            summary: null,
            summarizedCount: 0,
          },
        ],
        chatMessages: [{ sessionId, role: 'user', content: 'Hello', createdAt: 0 }],
      });
      const copy = page.getByRole('button', { name: 'Copy message' });
      await copy.focus();
      const c = await copy.evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor];
      });
      expect(contrast(c[0], c[1])).toBeGreaterThanOrEqual(4.5);
    });

    test('focus on the inverted top bar is clearly visible', async ({ page }) => {
      await page.goto('/');
      await page.keyboard.press('Tab'); // skip link
      await page.keyboard.press('Tab');
      const link = page.getByRole('link', { name: /ai-suite/ });
      await expect(link).toBeFocused();
      const c = await link.evaluate((el) => [
        getComputedStyle(el).outlineColor,
        getComputedStyle(el.closest('header')!).backgroundColor,
      ]);
      expect(contrast(c[0], c[1])).toBeGreaterThanOrEqual(3);
    });

    test('text fields keep a visible outline when focused', async ({ page }) => {
      await page.goto('/chatbot');
      const input = page.getByRole('textbox', { name: 'Message' });
      await expect(input).toBeEnabled(); // disabled until the history loads
      await input.focus();
      const s = await input.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(s).not.toBe('none');
    });
  });
}

test('the key bar fits a 360px phone without hidden items', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const fits = await page
    .getByRole('navigation', { name: 'Main' })
    .evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
});

// Owner feedback 2026-12-19: both history pickers must behave the same, as a
// list floating over the page (like a select), not one that pushes it down.
for (const [route, label, below] of [
  ['/summarizer', 'Previous Summaries', 'Input Text'],
  ['/chatbot', 'Previous Chat Sessions', 'Chat messages'],
] as const) {
  test(`${label} floats over the page instead of pushing it down`, async ({ page }) => {
    await page.goto(route);
    const content =
      below === 'Input Text'
        ? page.getByRole('textbox', { name: below })
        : page.getByRole('log', { name: below });
    const before = (await content.boundingBox())!.y;
    await page.getByRole('button', { name: label }).click();
    await expect(page.getByRole('button', { name: label })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect((await content.boundingBox())!.y).toBe(before);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: label })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });
}
