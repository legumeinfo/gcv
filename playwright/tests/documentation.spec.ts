import { expect, test as base } from '@playwright/test';
import { callTool, standInForWebMcp } from '../utils/webmcp';
import type { ToolGuide } from '../../src/app/webmcp/guide';

const test = base.extend<{ siteTitle: string }>({
  siteTitle: async ({ request }, use) => {
    const config = await (await request.get('./config/config.json')).json();
    await use(config.brand?.shortTitle?.trim() || 'Genome Context Viewer');
  },
});

const guides = [
  { path: 'users', action: /Start reading/, heading: 'User Guide' },
  { path: 'developers', action: /View details/, heading: 'Developer Guide' },
  { path: 'agents', action: /Explore agent tools/, heading: 'AI Agents' },
];

test('the homepage and Help menu link to the local guides', async ({
  page,
  siteTitle,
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
  const hub = page.getByRole('article');
  const sections = hub.locator('section');
  await expect(sections.locator('h2')).toHaveText(guides.map((g) => g.heading));
  let bottom = 0;
  for (const section of await sections.all()) {
    const box = await section.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(bottom);
    bottom = box.y + box.height;
  }
  for (const guide of guides) {
    await expect(page).toHaveURL(new URL('./docs', baseURL).href);
    await hub.getByRole('link', { name: guide.action }).click();
    await expect(page).toHaveURL(new URL('./docs/' + guide.path, baseURL).href);
    await expect(page).toHaveTitle(guide.heading + ' - ' + siteTitle);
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
    page.getByRole('heading', { name: 'AI Agents', level: 1 }),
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

test('section links stay visible across guides and open the same passage on reload', async ({
  page,
  siteTitle,
  baseURL,
}) => {
  const navigation = page.getByRole('navigation', { name: 'Guides' });
  await page.goto('./docs');
  await expect(
    navigation.getByRole('link', { name: 'Algorithms', exact: true }),
  ).toBeVisible();
  await navigation.getByRole('link', { name: 'Examples', exact: true }).click();
  await expect(page).toHaveURL(new URL('./docs/users#examples', baseURL).href);
  await expect(page.locator('h2#examples')).toBeInViewport();
  await expect(page.locator('article img')).toHaveCount(10);
  const glycine = page.getByRole('img', { name: 'Glycine', exact: true });
  await expect
    .poll(() => glycine.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await navigation
    .getByRole('link', { name: 'Client Configuration', exact: true })
    .click();
  await page.reload();
  await expect(page).toHaveTitle('Developer Guide - ' + siteTitle);
  await expect(page.locator('h2#client-configuration')).toBeInViewport();
  await expect(page.locator('pre').first()).toContainText('{GENUS}');
  await page.goBack();
  await expect(page).toHaveURL(new URL('./docs/users#examples', baseURL).href);
  await expect(
    navigation.getByRole('link', { name: 'Examples', exact: true }),
  ).toHaveAttribute('aria-current', 'location');

  await page
    .locator('article')
    .getByRole('link', { name: 'MCScanX', exact: true })
    .click();
  await expect(page).toHaveURL(
    new URL('./docs/developers#algorithms', baseURL).href,
  );
  await expect(page.locator('h2#algorithms')).toBeInViewport();
  await page
    .getByLabel('Breadcrumb')
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveTitle(siteTitle);
});

test('section links jump to their passage without animating', async ({
  page,
}) => {
  await page.goto('./docs/users');
  const heading = page.locator('h2#examples');
  await expect(heading).not.toBeInViewport();
  // Each frame's scroll position until the heading comes into view: an
  // animated scroll passes through positions between the start and the end.
  type Recording = Window & { scrollPositions?: Promise<number[]> };
  await heading.evaluate((element) => {
    (window as Recording).scrollPositions = new Promise((resolve) => {
      const positions: number[] = [];
      const frame = () => {
        positions.push(Math.round(window.scrollY));
        const { top } = element.getBoundingClientRect();
        if (top > -1 && top < window.innerHeight) resolve(positions);
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  });
  await page
    .getByRole('navigation', { name: 'Guides' })
    .getByRole('link', { name: 'Examples', exact: true })
    .click();
  const positions = await page.evaluate(
    () => (window as Recording).scrollPositions,
  );
  expect(new Set(positions).size).toBe(2);
});

test('the configured short title follows navigation and older configs retain the default', async ({
  page,
}) => {
  const customTitle = 'Botany & Genomics <GCV>';
  let shortTitle: string | undefined = customTitle;
  await page.route('**/config/config.json', async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    config.brand.shortTitle = shortTitle;
    await route.fulfill({ response, json: config });
  });
  await page.goto('./docs/users');
  await expect(page).toHaveTitle('User Guide - ' + customTitle);
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveTitle(customTitle);
  const search = page.getByRole('main').getByRole('textbox');
  await search.fill('Glyma.15G255600');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/search\?/);
  await expect(page).toHaveTitle(customTitle);
  shortTitle = undefined;
  await page.goto('./docs/agents');
  await expect(page).toHaveTitle('AI Agents - Genome Context Viewer');
});

test.describe('built HTML documentation', () => {
  test.use({ javaScriptEnabled: false });
  test.skip(
    !process.env.GCV_FEDERATION_URL,
    'Requires the production build with static documentation',
  );
  test('guides, the tool catalog and example figures are readable without JavaScript', async ({
    page,
    siteTitle,
  }) => {
    await page.goto('./');
    await page
      .getByRole('link', { name: 'Documentation', exact: true })
      .click();
    await expect(page).toHaveTitle('Documentation - ' + siteTitle);
    await expect(page.locator('article section h2')).toHaveText(
      guides.map((g) => g.heading),
    );
    for (const guide of guides) {
      await page
        .getByRole('navigation', { name: 'Guides' })
        .getByRole('link', { name: guide.heading, exact: true })
        .click();
      await expect(page).toHaveTitle(guide.heading + ' - ' + siteTitle);
      await expect(
        page.getByRole('heading', { level: 1, name: guide.heading }),
      ).toHaveCount(1);
      await expect(page.locator('article')).not.toContainText(/adapted from/i);
    }
    await expect(page.locator('dt code').first()).toHaveText('describe_gcv');
    await page.getByRole('link', { name: 'Examples', exact: true }).click();
    await expect(page.locator('h2#examples')).toBeInViewport();
    await expect(page.locator('img')).toHaveCount(10);
    await expect(page.locator('article')).toContainText(
      'order that they occur in the segment',
    );
  });
});
