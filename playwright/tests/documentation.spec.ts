import { expect, test } from '@playwright/test';
import { callTool, standInForWebMcp } from '../utils/webmcp';
import type { ToolGuide } from '../../src/app/webmcp/guide';

const guides = [
  { path: 'users', action: /Start reading/, heading: 'User guide' },
  { path: 'developers', action: /View details/, heading: 'Developer guide' },
  { path: 'agents', action: /Explore agent tools/, heading: 'AI agents' },
];

test('the homepage and Help menu link to the local guides', async ({
  page,
  baseURL,
}) => {
  await page.goto('./');
  await expect(page).toHaveURL(new URL('./', baseURL).href);
  await expect(
    page.getByRole('heading', { name: 'Search Now!' }),
  ).toBeVisible();
  const cards = page.locator('gcv-docs-links');
  for (const guide of guides) {
    const link = cards.getByRole('link', { name: guide.action });
    expect(await link.evaluate((a: HTMLAnchorElement) => a.href)).toBe(
      new URL('./docs/' + guide.path, baseURL).href,
    );
  }

  const help = page.getByRole('button', { name: 'Help', exact: true });
  await help.click();
  await page.getByRole('link', { name: 'Documentation', exact: true }).click();
  for (const guide of guides) {
    await expect(page).toHaveURL(new URL('./docs', baseURL).href);
    await cards.getByRole('link', { name: guide.action }).click();
    await expect(page).toHaveURL(new URL('./docs/' + guide.path, baseURL).href);
    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: guide.heading }),
    ).toBeVisible();
    await page
      .getByLabel('Breadcrumb')
      .getByRole('link', { name: 'Documentation' })
      .click();
  }
  await help.click();
  await page
    .locator('gcv-header')
    .getByRole('link', { name: 'Home', exact: true })
    .click();
  await expect(page).toHaveURL(new URL('./', baseURL).href);
});

test('old homepage bookmarks preserve the search and section anchor', async ({
  page,
  baseURL,
}) => {
  const query = 'Glyma.15G255600';
  await page.goto('./instructions?q=' + query + '#description');
  await expect(page).toHaveURL(
    new URL('./?q=' + query + '#description', baseURL).href,
  );
  const search = page.getByRole('main').getByRole('textbox');
  await expect(search).toHaveValue(query);
  await search.press('Enter');
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === new URL('./search', baseURL).pathname &&
      url.searchParams.get('q') === query,
  );
  await page.goto('./#description');
  await expect(
    page.getByRole('heading', { name: 'How it Works' }),
  ).toBeInViewport();
});

test('the agents guide opens at the top on mobile and lists the tools described by GCV', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await standInForWebMcp(page);
  await page.goto('./');
  await page.getByRole('link', { name: /Explore agent tools/ }).click();
  await expect(
    page.getByRole('heading', { name: 'AI agents', level: 1 }),
  ).toBeInViewport();
  const { tools } = await callTool<{ tools: ToolGuide[] }>(
    page,
    'describe_gcv',
  );
  await expect(page.locator('article dt code')).toHaveText(
    tools.flatMap((group) => group.tools.map((tool) => tool.name)),
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
