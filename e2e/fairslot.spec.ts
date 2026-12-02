import { expect, test } from '@playwright/test';

test.describe('FairSlot E2E flows', () => {
  test('renders circadian studio, switches to 3-week rotation, and verifies security headers', async ({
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
    await expect(page.getByText('San Francisco').first()).toBeVisible();
    await expect(page.getByText('London').first()).toBeVisible();
    await expect(page.getByText('Tokyo').first()).toBeVisible();

    // Switch to 3-Week Fair Rotation and verify balanced cycle cards appear
    await page.locator('#mode-rotate-3').click();
    await expect(page.getByText('3-Week Fair Rotation Active')).toBeVisible();
    await expect(page.getByText('Week 1', { exact: true })).toBeVisible();
    await expect(page.getByText('Week 2', { exact: true })).toBeVisible();
    await expect(page.getByText('Week 3', { exact: true })).toBeVisible();
    await expect(page.getByText('Per-Person Cycle Fairness Balance')).toBeVisible();

    // Switch export preview to Markdown and confirm rotation table
    await page.locator('#tab-export-markdown').click();
    await expect(page.locator('.export-preview')).toContainText(
      '| Person | City | Week 1 | Week 2 | Week 3 | Cycle Avg |'
    );
  });

  test('supports adding a city, toggling 24H clock, and persisting state via URL share hash', async ({
    page,
  }) => {
    await page.goto('/');

    // Add Bengaluru via city search
    await page.locator('#input-member-name').fill('Asha');
    await page.locator('#input-city-search').fill('Bengaluru');
    await page
      .getByRole('listbox', { name: 'Select city' })
      .getByRole('button', { name: /Bengaluru/i })
      .click();
    await expect(page.locator('.member-row', { hasText: 'Bengaluru' })).toBeVisible();

    // Toggle 24H clock
    await page.locator('#btn-toggle-clock').click();
    await expect(page.locator('#btn-toggle-clock')).toHaveText('24H');

    // Generate zero-database share URL hash and verify reload restores Asha
    await page.locator('#btn-copy-share-url').click();
    await expect(page).toHaveURL(/#s=[A-Za-z0-9_-]+/);

    const sharedUrl = page.url();
    await page.goto('about:blank');
    await page.goto(sharedUrl);
    await expect(page.locator('.member-row', { hasText: 'Bengaluru' })).toBeVisible();
  });
});
