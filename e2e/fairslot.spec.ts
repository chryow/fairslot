import { expect, test } from '@playwright/test';

test.describe('FairSlot E2E flows (All Phases)', () => {
  test('groups My Squad into 3 compact rows, expands +2, tests 4-week rotation & calendar links, and checks security headers', async ({
    page,
  }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    // Verify hardened HTTP security headers
    const headers = response?.headers() ?? {};
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['x-powered-by']).toBeUndefined();

    // 6 places collapse into 3 compact rows
    await expect(page.locator('.member-row')).toHaveCount(3);
    await expect(page.locator('.member-row', { hasText: 'Tangerang' })).toBeVisible();
    await expect(page.locator('.member-row', { hasText: 'Negeri Sembilan' })).toBeVisible();
    await expect(page.locator('.member-row', { hasText: 'Pasadena, CA' })).toBeVisible();

    // Expand +2 pill on Tangerang
    await page
      .locator('.member-row', { hasText: 'Tangerang' })
      .getByRole('button', { name: '+2' })
      .click();
    await expect(page.locator('.shared-places-list')).toContainText('Bandung');
    await expect(page.locator('.shared-places-list')).toContainText('Ho Chi Minh');

    // Switch to Weekdays + 4-Wk Rotation + Bi-Weekly cadence
    await expect(page.locator('#btn-vibe-weekends')).toBeVisible();
    await page.locator('#btn-vibe-weekdays').click();
    await page.locator('#mode-rotate-4').click();
    await expect(page.getByText('4-Week Fair Rotation Active')).toBeVisible();
    await expect(page.getByText('Week 4', { exact: true })).toBeVisible();
    await page.locator('#btn-cadence-biweekly').click();

    // Verify Google Calendar and Outlook Web deep links exist
    await expect(page.locator('#link-google-cal')).toHaveAttribute(
      'href',
      /https:\/\/calendar\.google\.com\/calendar\/render/
    );
    await expect(page.locator('#link-outlook-cal')).toHaveAttribute(
      'href',
      /https:\/\/outlook\.live\.com\/calendar\/0\/deeplink\/compose/
    );
  });

  test('triggers DST drift alert before US spring-forward, runs /fairslot command, and persists Async Squad Poll votes', async ({
    page,
  }) => {
    await page.goto('/');

    // Set date to 2026-02-20 so Pasadena's 2026-03-08 DST shift triggers the alert
    await page.locator('#input-hangout-date').fill('2026-02-20');
    await expect(page.locator('.dst-banner')).toContainText('Pasadena, CA');
    await expect(page.locator('.dst-banner')).toContainText('2026-03-08');
    await page.locator('#btn-preview-dst-date').click();
    await expect(page.locator('#input-hangout-date')).toHaveValue('2026-03-08');

    // Run /fairslot quick command bar
    await page.locator('#btn-toggle-command').click();
    await page
      .locator('#input-slash-command')
      .fill('Tangerang Bandung Pasadena Tokyo 2h poll');
    await page.locator('#input-slash-command').press('Enter');

    // Verify Poll tab opened with 3 grouped timezone rows (Tangerang+1, Pasadena, Tokyo)
    await expect(page.locator('.member-row')).toHaveCount(3);
    await expect(page.getByText('Async Squad Poll')).toBeVisible();

    // Record a vote and verify shareable poll link preserves the vote across reloads
    await page.locator('#input-poll-voter').fill('Tangerang');
    await page.locator('#btn-submit-vote').click();
    await expect(page.locator('.voter-chips')).toContainText('Tangerang');

    await page.locator('#btn-copy-poll-link').click();
    await expect(page).toHaveURL(/#s=[A-Za-z0-9_-]+/);

    const pollUrl = page.url();
    await page.goto('about:blank');
    await page.goto(pollUrl);
    await expect(page.locator('.voter-chips')).toContainText('Tangerang');
  });

  test('verifies Auto local-day mode, live NOW hairline, <t:Discord> export, Saved Squads, and Live Poll API', async ({
    page,
    request,
  }) => {
    await page.goto('/');

    // Live NOW indicator rendered on timeline
    await expect(page.locator('.now-pill')).toHaveText('NOW');

    // Auto (Local Day) mode toggle works
    await page.locator('#btn-vibe-auto').click();
    await expect(page.locator('#btn-vibe-auto')).toHaveClass(/segmented-item--active/);

    // Native <t:Discord> timestamp export tab
    await page.locator('#tab-export-discord-ts').click();
    await expect(page.locator('.export-preview')).toContainText('<t:');
    await expect(page.locator('.export-preview')).toContainText(':F>');
    await expect(page.locator('.export-preview')).toContainText(':R>');

    // Save custom squad to localStorage and verify reload restores it
    await page.locator('#btn-open-save-squad').click();
    await page.locator('#input-save-squad-name').fill('Gaming Crew');
    await page.locator('#btn-confirm-save-squad').click();
    await expect(page.getByRole('button', { name: '★ Gaming Crew' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: '★ Gaming Crew' })).toBeVisible();

    // Live Poll API create -> vote -> read round-trip
    const createRes = await request.post('/api/poll', {
      data: {
        title: 'Live Squad Call',
        date: '2026-12-05',
        duration: 60,
        vibe: 'auto',
        candidates: [180, 240],
        places: [
          { city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
          { city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
        ],
      },
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    expect(created.id).toMatch(/^[A-Za-z0-9_-]{6,16}$/);

    const voteRes = await request.post(`/api/poll/${created.id}`, {
      data: { label: 'Pasadena', votes: { '180': 'yes', '240': 'stretch' } },
    });
    expect(voteRes.status()).toBe(200);
    const voted = await voteRes.json();
    expect(voted.poll.voters).toHaveLength(1);

    // Open ?poll=ID in browser and confirm live vote loads into Poll tab
    await page.goto(`/?poll=${created.id}`);
    await expect(page.getByText(`Live Poll #${created.id}`)).toBeVisible();
    await expect(page.locator('.voter-chips')).toContainText('Pasadena');
  });

  test('serves /api/og PNG social card and /api/slash JSON & Slack form responses', async ({
    request,
  }) => {
    const ogRes = await request.get('/api/og?t=Squad+Hangout&s=100');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');

    const slashGet = await request.get(
      '/api/slash?q=Tangerang+Bandung+Pasadena+1h+auto&date=2026-12-05'
    );
    expect(slashGet.status()).toBe(200);
    const getJson = await slashGet.json();
    expect(getJson.text).toContain('Tangerang (+1: Bandung)');
    expect(getJson.meta.vibe).toBe('auto');
    expect(getJson.meta.timezoneGroups).toBe(2);

    const slashPost = await request.post('/api/slash', {
      form: {
        text: 'Tangerang HCMC Taipei Pasadena 1h weekdays rotate-2',
        date: '2026-12-05',
      },
    });
    expect(slashPost.status()).toBe(200);
    const postJson = await slashPost.json();
    expect(postJson.response_type).toBe('in_channel');
    expect(postJson.meta.mode).toBe('rotate-2');
  });
});
