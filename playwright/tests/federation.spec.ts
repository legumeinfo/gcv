import { expect, Page, test } from '@playwright/test';
import type { ClusterAlignment } from '../../src/app/gene/alignment/alignment';
import type { GeneViewSummary } from '../../src/app/gene/store/selectors/view-summary.selector';
import { waitForSettledMicroView } from '../utils/settled';
import { callTool, standInForWebMcp } from '../utils/webmcp';

test.skip(
  !process.env.GCV_FEDERATION_URL,
  'Requires the local federation datasets',
);

const gm13 = 'glyma.Wm82.gnm2.ann1.Glyma.13G228200';
const gm15 = 'glyma.Wm82.gnm2.ann1.Glyma.15G084300';
const glycine = 'glycine',
  lis = 'lis',
  fam3 = 'lis-fam3';

test.beforeEach(async ({ page }) => {
  await standInForWebMcp(page);
});

async function openView(page: Page, query: string, sources: string[]) {
  const params = new URLSearchParams({ cthreshold: '30' });
  sources.forEach((source) => params.append('sources', source));
  await page.goto(`./gene;${query}?${params}`);
  await page.locator('gcv-micro .gene').first().waitFor({ state: 'attached' });
}

type Report = {
  clusters: (ClusterAlignment & { omittedResultTracks: number })[];
};

test('search result links preserve the dataset and its compatible comparison sources', async ({
  page,
}) => {
  await page.goto(`./search?q=${gm13}`);
  const config = await page.request.get('./config/config.json');
  const { servers } = await config.json();
  for (const [label, id, familyBase] of [
    ['Glycine', glycine, 'legfed_v1_0'],
    ['LIS', lis, 'legfed_v1_0'],
    ['LIS fam3', fam3, 'Legume.fam3'],
  ] as const) {
    const row = page.getByRole('row').filter({
      has: page.getByRole('cell', { name: label, exact: true }),
    });
    const link = row.getByRole('link', { name: gm13, exact: true });
    await expect(link).toBeVisible();
    const target = new URL(await link.getAttribute('href'), page.url());
    expect(target.pathname).toBe(`/gene;${id}=${gm13}`);
    const compatible = servers
      .filter((s) => s.search && s.familyBase === familyBase)
      .map((s) => s.id);
    expect(compatible).toContain(id);
    expect(target.searchParams.getAll('sources').sort()).toEqual(
      compatible.sort(),
    );
  }
});

test('adding the LIS copy preserves consensus, result loci, scores and per-gene alignments', async ({
  page,
}) => {
  async function compare(mirrored: boolean) {
    await openView(
      page,
      `${glycine}=${gm13},${gm15}${mirrored ? ';' + lis + '=' + gm13 : ''}`,
      [glycine],
    );
    await waitForSettledMicroView(page);
    const view = await callTool<GeneViewSummary>(page, 'get_view_status');
    expect(view.status).toBe('ready');
    expect(view.clusters).toHaveLength(1);
    expect(view.clusters[0]).toMatchObject({
      selectedQueryRecords: mirrored ? 3 : 2,
      distinctQueryNeighborhoods: 2,
      searches: { [glycine]: 'loaded' },
    });
    const report = await callTool<Report>(page, 'get_microsynteny_alignment', {
      format: 'genes',
      maxTracks: 500,
    });
    expect(report.clusters).toHaveLength(1);
    const [cluster] = report.clusters;
    expect(cluster.omittedResultTracks).toBe(0);
    expect(cluster.consensus.length).toBeGreaterThan(0);
    const gm13Queries = cluster.tracks.filter(
      (t) => t.role === 'query' && t.genes.some((g) => g.name === gm13),
    );
    expect(gm13Queries.map((t) => t.source).sort()).toEqual(
      mirrored ? [glycine, lis] : [glycine],
    );
    if (mirrored) {
      expect(gm13Queries[0].genes).toEqual(gm13Queries[1].genes);
    }
    const results = cluster.tracks.filter((t) => t.role === 'result');
    expect(results).toHaveLength(view.clusters[0].resultAlignments);
    expect(results.length).toBeGreaterThan(0);
    for (const t of results) {
      expect(t.source).toBe(glycine);
      expect(t.score).toEqual(expect.any(Number));
      expect(
        t.genes.some(
          (g) => g.column !== null && (g.strand === 1 || g.strand === -1),
        ),
      ).toBe(true);
    }
    // Equal-scoring tracks can trade places. Preserve every result and its multiplicity.
    return {
      consensus: cluster.consensus,
      results: results.map((t) => JSON.stringify(t)).sort(),
    };
  }
  const baseline = await compare(false);
  expect(await compare(true)).toEqual(baseline);
});

test('a shared mixed-base link labels each cluster and searches only its compatible source', async ({
  page,
}) => {
  await openView(page, `${lis}=${gm13};${fam3}=${gm13}`, [lis, fam3]);
  const view = await callTool<GeneViewSummary>(page, 'get_view_status');
  expect(view.status).toBe('ready');
  expect(view.clusters).toHaveLength(2);
  for (const [source, base, other] of [
    [lis, 'legfed_v1_0', fam3],
    [fam3, 'Legume.fam3', lis],
  ]) {
    const cluster = view.clusters.find((c) =>
      c.queryTracks.some((t) => t.source === source),
    );
    expect(cluster).toBeDefined();
    expect(cluster.queryTracks.map((t) => t.source)).toEqual([source]);
    expect(cluster.searches).toEqual({ [source]: 'loaded' });
    expect(cluster.ineligibleSources).toEqual([other]);
    const title = `Micro Synteny Cluster ${cluster.cluster} · ${base}`;
    const tab = page.getByTitle(title, { exact: true });
    await expect(tab).toBeVisible();
    await expect(tab).toHaveText(title);
    const report = await callTool<Report>(page, 'get_microsynteny_alignment', {
      cluster: cluster.cluster,
      maxTracks: 500,
    });
    expect(report.clusters).toHaveLength(1);
    const [alignment] = report.clusters;
    expect(alignment.omittedResultTracks).toBe(0);
    const families = alignment.consensus.filter(Boolean);
    expect(families.length).toBeGreaterThan(0);
    expect(families.every((f) => f.startsWith(base + '.'))).toBe(true);
    expect(alignment.tracks.some((t) => t.role === 'result')).toBe(true);
    expect([...new Set(alignment.tracks.map((t) => t.source))]).toEqual([
      source,
    ]);
  }
});

test('an interrupted compatible search stays failed beside a successful search', async ({
  page,
}) => {
  let interrupted = 0;
  await page.route('**/api/lis/micro-synteny-search/**', (route) => {
    interrupted++;
    return route.abort();
  });
  await openView(page, `${glycine}=${gm13}`, [glycine, lis]);
  const view = await callTool<GeneViewSummary>(page, 'get_view_status');
  expect(interrupted).toBeGreaterThan(0);
  expect(view.status).toBe('partial');
  expect(view.clusters).toHaveLength(1);
  const [cluster] = view.clusters;
  expect(cluster.searchStatus).toBe('partial');
  expect(cluster.searches).toEqual({ [glycine]: 'loaded', [lis]: 'failed' });
  expect(cluster.resultTracks).toBeGreaterThan(0);
});

test('an alignment requested during gene loading agrees with the final strand-aware alignment', async ({
  page,
}) => {
  const query = 'glyma.Wm82.gnm2.ann1.Glyma.08G110300';
  let releaseGenes: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseGenes = resolve;
  });
  let loadingGenes: () => void;
  const firstBatch = new Promise<void>((resolve) => {
    loadingGenes = resolve;
  });
  await page.route('**/api/glycine/genes', async (route) => {
    const { genes } = route.request().postDataJSON();
    if (genes.some((g: string) => g !== query)) {
      loadingGenes();
      await gate;
    }
    await route.continue();
  });
  const searchResponse = page.waitForResponse(
    (r) => r.url().includes('/api/glycine/micro-synteny-search/') && r.ok(),
  );
  const read = () =>
    callTool<Report>(page, 'get_microsynteny_alignment', {
      format: 'genes',
      maxTracks: 500,
    });
  let early: Report;
  try {
    await page.goto(`./gene;${glycine}=${query}?sources=${glycine}`);
    await Promise.all([searchResponse, firstBatch]);
    await expect
      .poll(async () => {
        const view = await callTool<GeneViewSummary>(page, 'get_view_status', {
          wait: false,
        });
        return {
          search: view.clusters[0]?.searchStatus,
          status: view.status,
          settled: view.settled,
        };
      })
      .toEqual({ search: 'complete', status: 'loading', settled: false });
    // Give the first tool call a slow but successful gene request. A tool that
    // waits for strand-aware realignment must be able to finish that same call.
    const pending = read();
    const timer = setTimeout(releaseGenes, 1000);
    try {
      early = await pending;
    } finally {
      clearTimeout(timer);
    }
  } finally {
    releaseGenes();
  }
  await waitForSettledMicroView(page);
  const settled = await read();
  function alignments(report: Report) {
    expect(report.clusters).toHaveLength(1);
    const [cluster] = report.clusters;
    expect(cluster.omittedResultTracks).toBe(0);
    const rows = cluster.tracks.filter((t) => t.role === 'result');
    expect(rows.length).toBeGreaterThan(0);
    return rows
      .map((t) =>
        JSON.stringify([
          t.source,
          t.chromosome,
          t.genes.map((g) => [
            g.name,
            g.column,
            g.insertedAfter,
            g.orientation,
          ]),
        ]),
      )
      .sort();
  }
  const first = alignments(early),
    final = alignments(settled);
  expect(first).toEqual(final);
});

test('a ready mixed-base TSV preserves the source excluded from its cluster', async ({
  page,
}) => {
  await openView(page, `${lis}=${gm13};${fam3}=${gm13}`, [lis, fam3]);
  const view = await callTool<GeneViewSummary>(page, 'get_view_status');
  expect(view.status).toBe('ready');
  const cluster = view.clusters.find((c) =>
    c.queryTracks.some((t) => t.source === lis),
  );
  expect(cluster.ineligibleSources).toEqual([fam3]);
  const tsv = await callTool<string>(page, 'get_microsynteny_alignment', {
    cluster: cluster.cluster,
    format: 'tsv',
  });
  const [header, consensus] = tsv.split('\n').map((line) => line.split('\t'));
  expect(consensus[1]).toBe('consensus');
  const column = header.indexOf('searchCoverage');
  expect(column).toBeGreaterThanOrEqual(0);
  expect(JSON.parse(consensus[column]).clusters).toMatchObject([
    { cluster: cluster.cluster, ineligibleSources: [fam3] },
  ]);
});
