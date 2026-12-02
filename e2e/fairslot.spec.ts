import { expect, test } from '@playwright/test';

test.describe('FairSlot E2E flows', () => {
  test('groups My Squad into 3 compact timezone rows, expands +2 pill, switches to rotation, and verifies security headers', async ({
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

    await expect(page.getByRole('heading', { name: 'FairSlot' })).toBeVisible();

    // 6 places (Tangerang, Bandung, Ho Chi Minh, Negeri Sembilan, Taipei, Pasadena) collapse into 3 compact rows
    await expect(page.locator('.member-row')).toHaveCount(3);
    await expect(page.locator('.member-row', { hasText: 'Tangerang' })).toBeVisible();
    await expect(page.locator('.member-row', { hasText: 'Negeri Sembilan' })).toBeVisible();
    await expect(page.locator('.member-row', { hasText: 'Pasadena, CA' })).toBeVisible();

    // Clicking +2 reveals Bandung & Ho Chi Minh cleanly inside the Tangerang row
    await page.locator('.member-row', { hasText: 'Tangerang' }).getByRole('button', { name: '+2' }).click();
    await expect(page.locator('.shared-places-list')).toContainText('Bandung');
    await expect(page.locator('.shared-places-list')).toContainText('Ho Chi Minh');

    // Switch to Weeknight vibe & 3-Week Fair Rotation
    await page.locator('#btn-vibe-weeknight').click();
    await page.locator('#mode-rotate-3').click();
    await expect(page.getByText('3-Week Fair Rotation Active')).toBeVisible();
    await expect(page.getByText('Week 1', { exact: true })).toBeVisible();
    await expect(page.getByText('Week 2', { exact: true })).toBeVisible();
    await expect(page.getByText('Week 3', { exact: true })).toBeVisible();

    // Switch export preview to Markdown and confirm compact place headers
    await page.locator('#tab-export-markdown').click();
    await expect(page.locator('.export-preview')).toContainText(
      '| Place | Week 1 | Week 2 | Week 3 | Cycle Avg |'
    );
    await expect(page.locator('.export-preview')).toContainText('| Tangerang +2 |');
  });

  test('supports adding a new timezone place, toggling 24H clock, and persisting via share URL hash', async ({
    page,
  }) => {
    await page.goto('/');

    // Add London (distinct timezone -> creates a 4th compact row)
    await page.locator('#input-city-search').fill('London');
    await page
      .getByRole('listbox', { name: 'Select city' })
      .getByRole('button', { name: /London/i })
      .click();
    await expect(page.locator('.member-row')).toHaveCount(4);
    await expect(page.locator('.member-row', { hasText: 'London' })).toBeVisible();

    // Toggle 24H clock
    await page.locator('#btn-toggle-clock').click();
    await expect(page.locator('#btn-toggle-clock')).toHaveText('24H');

    // Copy shareable hash and verify reload restores London
    await page.locator('#btn-copy-share-url').click();
    await expect(page).toHaveURL(/#s=[A-Za-z0-9_-]+/);

    const sharedUrl = page.url();
    await page.goto('about:blank');
    await page.goto(sharedUrl);
    await expect(page.locator('.member-row', { hasText: 'London' })).toBeVisible();
  });
});
