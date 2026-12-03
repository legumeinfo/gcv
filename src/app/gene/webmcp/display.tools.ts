import { familyBase as baseFor } from '@gcv/core/models/params/source.model';
import { familyKey, familyBasesFor } from '@gcv/gene/models/family-scope';
import { geneSourceInView } from './lookup';
// WebMCP tools that change what the user sees in the gene view without
// changing its analysis: highlighting, panels, family emphasis and downloads.
import { Injectable, OnDestroy, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
// store
import * as fromFamily from '@gcv/gene/store/selectors/family';
// app
import { GCV } from '@gcv-assets/js/gcv';
import { saveFile } from '@gcv/core/utils';
import {
  GcvWebMcpTools,
  WebMcpToolError,
  defineGcvWebMcpTool,
  waitFor,
} from '@gcv/core/webmcp/webmcp';
import { ClusterAlignment } from '@gcv/gene/alignment';
import { PanelService } from '@gcv/gene/components/panel.service';
import { FIGURE_ID } from '@gcv/gene/components/viewers/figure';
import { MicroComponent } from '@gcv/gene/components/viewers/micro/micro.component';
import { FamilyService } from '@gcv/gene/services';
import { clusterAlignmentTsv } from './alignment.report';
import {
  SETTLE_TIMEOUT_MS,
  ViewContext,
  alignments,
  settledView,
  viewContext,
  viewTracks,
} from './gene-view.context';
import { AgentHighlight } from './highlight';
import { viewLayout } from './layout.report';
import { matchGeneName, resolveTrack } from './lookup';
import { AlignedTrack } from '@gcv/gene/alignment';

// the panel types as agents know them, by layout component type
const PANEL_TYPES: Record<string, string> = {
  micro: 'microsynteny',
  microlegend: 'microsynteny-legend',
  macro: 'macrosynteny',
  macrolegend: 'macrosynteny-legend',
  macrocircos: 'circos',
  plot: 'dot-plot',
  gene: 'gene',
  track: 'track',
  family: 'family',
  figure: 'figure',
};

function panelList(panels: PanelService) {
  return panels.panels().map(({ id, componentType, title, instance }) => ({
    id,
    type: PANEL_TYPES[componentType] ?? componentType,
    title,
    exportable:
      typeof instance?.saveImage === 'function' || componentType === 'figure',
  }));
}

function attachedPanels(panels: PanelService): PanelService {
  if (!panels.attached) {
    throw new WebMcpToolError(
      'The gene view has not finished opening; try again shortly.',
    );
  }
  return panels;
}

// the cluster the agent names, or the view's only cluster
function chooseCluster(tracks: AlignedTrack[], cluster?: number): number {
  const clusters = Array.from(new Set(tracks.map((t) => t.cluster)));
  if (cluster === undefined && clusters.length === 1) {
    return clusters[0];
  }
  if (cluster === undefined || !clusters.includes(cluster)) {
    throw new WebMcpToolError(
      `${cluster === undefined ? 'Name a cluster' : `No cluster ${cluster}`}; the view has clusters ${clusters.join(', ')}.`,
    );
  }
  return cluster;
}

// the full name of a gene in the tracks, or an error naming the candidates
function resolveGene(tracks: AlignedTrack[], gene: string): string {
  const matches = matchGeneName(
    tracks.flatMap((t) => t.genes),
    gene,
  );
  if (matches.length !== 1) {
    throw new WebMcpToolError(
      matches.length > 1
        ? `${gene} is ambiguous in this view: ${matches.join(', ')}. Pass the full name.`
        : `${gene} is not in the current view.`,
    );
  }
  return matches[0];
}

const viewFamilies = (tracks: AlignedTrack[]) =>
  new Set(tracks.flatMap((t) => t.families));

// the agent's highlight in a gene view, cleared when the view closes
@Injectable()
export class GeneViewHighlight extends AgentHighlight implements OnDestroy {
  constructor() {
    super(GCV.common.eventBus);
  }

  ngOnDestroy(): void {
    this.clear();
  }
}

const familyBaseInput = {
  type: 'string' as const,
  description:
    'Family base to inspect when family IDs repeat across annotations.',
};

function resolveFamilyBase(
  family: string,
  tracks: AlignedTrack[],
): string | null {
  const bases = familyBasesFor(family, tracks);
  if (bases.length !== 1)
    throw new WebMcpToolError(
      bases.length
        ? `Family ${family} occurs in multiple family bases. Specify a source from ${[...new Set(tracks.filter((t) => t.families.includes(family)).map((t) => t.source))].join(', ')}.`
        : `No gene of family ${family} is in the selected scope.`,
    );
  return bases[0];
}

const highlightInView = defineGcvWebMcpTool({
  name: 'highlight_in_view',
  title: 'Highlight genes in the view',
  description:
    "Points the user at genes or gene families in the gene view's viewers, as hovering over them would: everything else fades. Use it to show the user what you are describing. A new highlight replaces the previous one; it ends when the user moves the pointer off something in the view or a viewer redraws. Returns which genes and families the viewers now mark.",
  inputSchema: {
    type: 'object',
    properties: {
      familyBase: familyBaseInput,
      source: {
        type: 'string',
        description:
          'Source for gene records and for resolving the family base.',
      },
      genes: {
        type: 'array',
        items: { type: 'string' },
        description: 'Gene names; unprefixed names work when unambiguous.',
      },
      families: {
        type: 'array',
        items: { type: 'string' },
        description: 'Gene family IDs.',
      },
      clear: {
        type: 'boolean',
        description: 'Remove the highlight instead.',
      },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
  execute: async (
    { genes = [], families = [], clear, source, familyBase },
    { signal },
  ) => {
    const context = viewContext();
    const highlight = inject(GeneViewHighlight);
    if (clear) {
      highlight.clear();
      return { cleared: true };
    }
    if (genes.length === 0 && families.length === 0) {
      throw new WebMcpToolError('Name genes or families to highlight.');
    }
    await settledView(context, signal);
    // the viewers redraw as gene positions load, which ends a highlight
    const clusters = await alignments(context, signal);
    const tracks = clusters.flatMap((c) => c.tracks);
    const scoped = tracks.filter(
      (t) =>
        (source === undefined || t.source === source) &&
        (familyBase === undefined || baseFor(t.source) === familyBase),
    );
    const names = scoped.flatMap((t) => t.genes.map((g) => g.name));
    const resolved: string[] = [],
      knownFamilies: string[] = [],
      notInView: string[] = [];
    const ambiguous: Record<string, string[]> = {};
    const targets: { source: string; genes?: string[]; family?: string }[] = [];
    for (const gene of genes) {
      const matches = matchGeneName(names, gene);
      const holders = scoped.flatMap((t) =>
        t.genes
          .filter((g) => matches.includes(g.name))
          .map((g) => ({ gene: g.name, source: t.source })),
      );
      const choices = [...new Set(holders.map((h) => h.source + '@' + h.gene))];
      if (choices.length > 1) ambiguous[gene] = choices;
      else if (!choices.length) notInView.push(gene);
      else {
        resolved.push(holders[0].gene);
        targets.push({ source: holders[0].source, genes: [holders[0].gene] });
      }
    }
    for (const family of families) {
      const holders = scoped.filter(
        (t) => family && t.genes.some((g) => g.family === family),
      );
      const bases = [...new Set(holders.map((t) => baseFor(t.source) ?? null))];
      if (bases.length > 1)
        ambiguous[family] = [
          ...new Set(holders.map((t) => t.source + '@' + family)),
        ];
      else if (!bases.length) notInView.push(family);
      else {
        knownFamilies.push(family);
        for (const id of new Set(
          tracks
            .filter((t) => (baseFor(t.source) ?? null) === bases[0])
            .map((t) => t.source),
        ))
          targets.push({ source: id, family });
      }
    }
    highlight.showTargets(targets);
    // what the viewers mark now, which is what the user sees
    const marked = Array.from(
      context.document.querySelectorAll('.GCV.hovering .active'),
    );
    const markedValues = (attribute: string) =>
      new Set(marked.map((e) => e.getAttribute(attribute)));
    const markedGenes = markedValues('data-gene');
    const markedFamilies = markedValues('data-family');
    return {
      geneRecords: targets
        .filter(
          (t) =>
            t.genes &&
            marked.some(
              (e) =>
                e.getAttribute('data-source') === t.source &&
                e.getAttribute('data-gene') === t.genes[0],
            ),
        )
        .map((t) => ({ source: t.source, gene: t.genes[0] })),
      highlighted: {
        genes: resolved.filter((g) => markedGenes.has(g)),
        families: knownFamilies.filter((f) => markedFamilies.has(f)),
      },
      notDrawn: [
        ...resolved.filter((g) => !markedGenes.has(g)),
        ...knownFamilies.filter((f) => !markedFamilies.has(f)),
      ],
      notInView,
      ambiguous,
    };
  },
});

const openPanel = defineGcvWebMcpTool({
  name: 'open_panel',
  title: 'Open a gene view panel',
  description:
    "Opens a panel in the gene view for the user, or brings it to the front if it is open: 'gene' (a gene's details and links), 'track' (a micro-synteny track's genes and region links), 'family' (a family's genes in the view and phylogram links), 'macrosynteny' (the macro-synteny blocks of a query chromosome against every genome), 'circos' (a cluster's query chromosomes and their blocks), or 'dot-plot' (a track against each query track, 'local', or each query chromosome, 'global'). Name tracks by chromosome, adding cluster, a gene on the track, or source when needed. Returns the opened panels and every open panel; export_figure saves a panel's figure.",
  inputSchema: {
    type: 'object',
    properties: {
      panel: {
        type: 'string',
        enum: ['gene', 'track', 'family', 'macrosynteny', 'circos', 'dot-plot'],
      },
      gene: {
        type: 'string',
        description:
          "For 'gene': the gene. For 'track' and 'dot-plot': a gene on the track.",
      },
      chromosome: {
        type: 'string',
        description:
          "For 'track', 'dot-plot' and 'macrosynteny' (a query chromosome): the track's chromosome.",
      },
      cluster: {
        type: 'integer',
        minimum: 0,
        description:
          "For 'circos', and to choose among tracks (default: the only cluster).",
      },
      familyBase: familyBaseInput,
      source: { type: 'string' },
      family: {
        type: 'string',
        description: "For 'family': the family ID.",
      },
      plotType: {
        type: 'string',
        enum: ['local', 'global'],
        description: "For 'dot-plot' (default 'local').",
      },
    },
    required: ['panel'],
    additionalProperties: false,
  },
  execute: async (
    {
      panel,
      gene,
      chromosome,
      cluster,
      source,
      family,
      familyBase,
      plotType = 'local',
    },
    { signal },
  ) => {
    const context = viewContext();
    const panels = inject(PanelService);
    await settledView(context, signal);
    attachedPanels(panels);
    const { queryTracks, tracks: allTracks } = await viewTracks(context);
    const tracks = allTracks.filter(
      (t) => source === undefined || t.source === source,
    );
    const requireArg = (value: unknown, name: string) => {
      if (value === undefined) {
        throw new WebMcpToolError(`'${panel}' needs ${name}.`);
      }
    };
    const track = (candidates: AlignedTrack[]) => {
      requireArg(chromosome, 'chromosome');
      return resolveTrack(candidates, { chromosome, cluster, gene, source });
    };
    const before = new Set(panels.panels().map((p) => p.id));
    let ids: string[];
    switch (panel) {
      case 'gene': {
        requireArg(gene, 'gene');
        const name = resolveGene(tracks, gene);
        const owner = geneSourceInView(name, tracks);
        const holder = tracks.find(
          (t) => t.source === owner && t.genes.includes(name),
        );
        const i = holder.genes.indexOf(name);
        const stack = panels.microViewerID(holder.cluster);
        ids = [
          panels.openGeneDetail(stack, name, holder.families[i], holder.source),
        ];
        break;
      }
      case 'track': {
        const t = track(tracks);
        ids = [panels.openTrackDetail(panels.microViewerID(t.cluster), t)];
        break;
      }
      case 'family': {
        requireArg(family, 'family');
        if (family === '' || !viewFamilies(tracks).has(family)) {
          throw new WebMcpToolError(
            `No gene of family ${family} is in the view.`,
          );
        }
        const stack = panels.microLegendID();
        const base = resolveFamilyBase(
          family,
          tracks.filter(
            (t) =>
              (cluster === undefined || t.cluster === cluster) &&
              (familyBase === undefined || baseFor(t.source) === familyBase),
          ),
        );
        ids = [
          panels.openFamilyDetail(stack, {
            id: family,
            name:
              familyBasesFor(family, allTracks).length > 1
                ? family + ' · ' + (base ?? 'unspecified')
                : family,
            familyBase: base,
          }),
        ];
        break;
      }
      case 'macrosynteny': {
        const t = track(queryTracks);
        const stack = panels.microViewerID(t.cluster);
        ids = [panels.openReference(stack, t.name, t.source, t.cluster)];
        break;
      }
      case 'circos': {
        const c = chooseCluster(allTracks, cluster);
        ids = [panels.openCircos(panels.microViewerID(c), c)];
        break;
      }
      case 'dot-plot': {
        const t = track(tracks);
        const stack = panels.microViewerID(t.cluster);
        const references = queryTracks.filter((q) => q.cluster === t.cluster);
        ids = panels.openPlots(stack, t, references, plotType);
        break;
      }
    }
    const open = panelList(panels);
    const missing = ids.filter((id) => !open.some((p) => p.id === id));
    if (missing.length > 0) {
      throw new WebMcpToolError(
        `The view did not open ${missing.join(', ')}; its viewer may have closed.`,
      );
    }
    return {
      opened: ids.map((id) => ({ id, alreadyOpen: before.has(id) })),
      panels: open,
    };
  },
});

const setFamilyEmphasis = defineGcvWebMcpTool({
  name: 'set_family_emphasis',
  title: 'De-emphasize gene families',
  description:
    "De-emphasizes gene families in the micro-synteny viewers: their genes are drawn as plain circles, without the arrows that show strand, so the remaining families' order and orientation stand out. Use the family ID '' for genes without a family (orphans), as the legend's checkbox does. The setting is not part of the URL, so a shared link doesn't keep it, and it resets when the query genes change.",
  inputSchema: {
    type: 'object',
    properties: {
      familyBase: familyBaseInput,
      source: {
        type: 'string',
        description:
          'Source identifying the family base when IDs are ambiguous.',
      },
      deemphasize: {
        type: 'array',
        items: { type: 'string' },
        description: 'Family IDs to draw as circles.',
      },
      restore: {
        type: 'array',
        items: { type: 'string' },
        description: 'Family IDs to draw normally again.',
      },
      restoreAll: {
        type: 'boolean',
        description: 'Draw every family normally.',
      },
    },
    additionalProperties: false,
  },
  execute: async (
    { deemphasize = [], restore = [], restoreAll, source, familyBase },
    { signal },
  ) => {
    const context = viewContext();
    const familyService = inject(FamilyService);
    await settledView(context, signal);
    const { tracks } = await viewTracks(context);
    const scoped = tracks.filter(
      (t) => source === undefined || source === t.source,
    );
    const key = (f: string) => familyKey(resolveFamilyBase(f, scoped), f);
    const omit = deemphasize.map(key);
    const restoreKeys = restore.map(key);
    const omitted$ = context.store.select(fromFamily.selectOmittedFamilies);
    const current = await firstValueFrom(omitted$);
    if (familyBase !== undefined && !scoped.length)
      throw new WebMcpToolError(
        `No tracks for family base ${familyBase} in the selected scope.`,
      );
    if (source !== undefined && !scoped.length)
      throw new WebMcpToolError(`Source ${source} is not in this view.`);
    const include = restoreAll
      ? current.filter(
          (k) =>
            (source === undefined && familyBase === undefined) ||
            JSON.parse(k)[0] === (familyBase ?? baseFor(source) ?? null),
        )
      : restoreKeys;
    familyService.includeFamilies(include);
    familyService.omitFamilies(omit);
    const expected = new Set(
      [...current, ...omit].filter(
        (f) => !include.includes(f) || omit.includes(f),
      ),
    );
    const applied = await waitFor(
      omitted$,
      (omitted) =>
        omitted.length === expected.size &&
        omitted.every((f) => expected.has(f)),
      { signal, timeoutMs: SETTLE_TIMEOUT_MS },
    );
    return {
      deemphasized: [
        ...new Set((applied.value ?? current).map((k) => JSON.parse(k)[1])),
      ],
      familiesByBase: (applied.value ?? current).map((k) => {
        const [familyBase, family] = JSON.parse(k);
        return { familyBase, family };
      }),
    };
  },
});

// waits until a panel's viewer has drawn and saved, for at most two seconds
async function saveDrawn(
  instance: { saveImage(): boolean },
  signal: AbortSignal,
): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    if (instance.saveImage()) {
      return true;
    }
    signal.throwIfAborted();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

// waits until a micro-synteny viewer has drawn the cluster's alignment, for
// at most two seconds
async function drawnLayout(
  instance: MicroComponent,
  id: string,
  alignment: ClusterAlignment,
  signal: AbortSignal,
) {
  for (let i = 0; i < 20; i++) {
    const drawn = instance.layout();
    const layout =
      drawn && viewLayout(id, drawn.layout, alignment, drawn.visible);
    if (layout) return layout;
    signal.throwIfAborted();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

const getViewLayout = defineGcvWebMcpTool({
  name: 'get_view_layout',
  title: 'Locate what the viewer drew',
  description:
    "Returns where a cluster's micro-synteny viewer drew things, in the page's viewport coordinates (CSS pixels, as a screenshot of the page shows them): each consensus column's center x and family, each track's role, chromosome, source, first and last genes, the y of its first row, its extent and its label's box, and the box around each annotation's marks. Use it to point at the view in a screenshot without measuring. It brings the viewer to the front of its stack, since a viewer behind another tab isn't drawn; what lies outside visible is scrolled out of view.",
  inputSchema: {
    type: 'object',
    properties: {
      cluster: {
        type: 'integer',
        minimum: 0,
        description: 'The cluster (default: the only cluster).',
      },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
  execute: async ({ cluster }, { signal }) => {
    const context = viewContext();
    const panels = inject(PanelService);
    await settledView(context, signal);
    attachedPanels(panels);
    const { tracks } = await viewTracks(context);
    const c = chooseCluster(tracks, cluster);
    const [alignment] = await alignments(context, signal, c);
    const id = panels.microViewerID(c);
    const target = panels.panels().find((p) => p.id === id);
    if (target === undefined) {
      throw new WebMcpToolError(
        `Cluster ${c}'s micro-synteny panel (${id}) is closed; reload the view to reopen it.`,
      );
    }
    panels.activate(id);
    const layout = await drawnLayout(
      target.instance as MicroComponent,
      id,
      alignment,
      signal,
    );
    if (layout === undefined) {
      throw new WebMcpToolError(
        `Panel ${id} has not drawn; it may be too small to draw in. Try again once it has.`,
      );
    }
    return layout;
  },
});

async function exportTsv(
  context: ViewContext,
  signal: AbortSignal,
  cluster?: number,
) {
  const { tracks } = await viewTracks(context);
  const c = chooseCluster(tracks, cluster);
  const [alignment] = await alignments(context, signal, c);
  const tsv = clusterAlignmentTsv(alignment);
  saveFile(
    `micro-synteny-alignment-cluster${c}-`,
    tsv,
    'text/tab-separated-values',
    'tsv',
  );
  return {
    downloaded: 'tsv',
    cluster: c,
    tracks: alignment.tracks.length,
    columns: tsv.split('\n')[0].split('\t').length,
  };
}

const exportPanel = defineGcvWebMcpTool({
  name: 'export_panel',
  title: 'Download a panel',
  description:
    "Downloads a panel of the gene view to the user's computer, as its 'Save image' menu does: 'svg' saves a panel's drawing (a micro-synteny viewer, legend, macro-synteny viewer, circos or dot plot) as drawn, with styles inlined; 'tsv' saves a cluster's whole micro-synteny alignment, one row per track and one column per consensus position (the format of get_microsynteny_alignment). Name the panel by its ID from open_panel, or give a cluster for its micro-synteny viewer. The figure tab's publication figure is saved by save_figure. Ask the user before downloading files they didn't request.",
  inputSchema: {
    type: 'object',
    properties: {
      format: {
        type: 'string',
        enum: ['svg', 'tsv'],
        description:
          "Default 'svg'. The figure tab's figure is saved as SVG or PNG by save_figure.",
      },
      panel: {
        type: 'string',
        description: "For 'svg': the panel ID (e.g. 'micro0').",
      },
      cluster: {
        type: 'integer',
        minimum: 0,
        description:
          "For 'tsv', or 'svg' without a panel: the cluster (default: the only cluster).",
      },
    },
    additionalProperties: false,
  },
  execute: async ({ format = 'svg', panel, cluster }, { signal }) => {
    const context = viewContext();
    const panels = inject(PanelService);
    await settledView(context, signal);
    attachedPanels(panels);
    if (panel === FIGURE_ID) {
      throw new WebMcpToolError(
        "The figure tab's figure is saved by save_figure, as SVG or PNG.",
      );
    }
    if (format === 'tsv') {
      return exportTsv(context, signal, cluster);
    }
    let id = panel;
    if (id === undefined) {
      const { tracks } = await viewTracks(context);
      id = panels.microViewerID(chooseCluster(tracks, cluster));
    }
    const target = panels.panels().find((p) => p.id === id);
    if (typeof target?.instance?.saveImage !== 'function') {
      const exportable = panelList(panels).filter((p) => p.exportable);
      throw new WebMcpToolError(
        `${target === undefined ? `No open panel ${id}` : `Panel ${id} has no figure`}; panels with figures: ${JSON.stringify(exportable.map(({ id, title }) => ({ id, title })))}. open_panel opens others.`,
      );
    }
    // a panel behind another tab isn't drawn until it is in front
    panels.activate(id);
    if (!(await saveDrawn(target.instance, signal))) {
      throw new WebMcpToolError(
        `Panel ${id} has not drawn; it may be too small to draw in. Try again once it has.`,
      );
    }
    return {
      downloaded: 'svg',
      panel: id,
      title: target.title,
    };
  },
});

// the tools that change what the user sees, in the order agents use them
export const displayWebMcpTools = (): GcvWebMcpTools => [
  highlightInView,
  openPanel,
  setFamilyEmphasis,
  getViewLayout,
  exportPanel,
];
