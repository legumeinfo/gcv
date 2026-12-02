// The gene families of the micro-synteny view: how many copies of each the
// tracks hold, per track and per species, and how many are in tandem arrays.
// A track's genes are in chromosome order, so adjacent members of a family
// on one track form a tandem array. A track aligned several times counts
// once.
import { WebMcpToolError } from '@gcv/core/webmcp/webmcp';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
import { Gene, trackID } from '@gcv/gene/models';
import { AlignedTrack } from '@gcv/gene/alignment';

type FamilyIdentity = { family: string; familyBase: string | null };

type ReportOptions = {
  omitted: string[];
  color: (family: string) => string | null;
  records?: Record<string, Gene>;
  baseForSource: (source: string) => string | undefined;
};

export type FamilyReport = FamilyIdentity & {
  genes: number;
  tracks: number;
  maxCopiesPerTrack: number;
  // runs of two or more adjacent members on one track
  tandemArrays: number;
  // genes per species, 'Genus species'
  bySpecies: Record<string, number>;
  recordsBySource: Record<string, number>;
  distinctAnnotatedLoci: number | null;
  onQueryTrack: boolean;
  // the color the viewers draw the family in; null when they draw it white,
  // as they do a family with one gene in the view
  color: string | null;
  deemphasized: boolean;
};

type FamilyMembers = FamilyIdentity & {
  tracks: {
    role: 'query' | 'result';
    cluster: number;
    species: string;
    chromosome: string;
    source: string;
    genes: string[];
  }[];
};

export type FamiliesReport = {
  tracks: number;
  species: { species: string; tracks: number }[];
  families: number;
  familyReports: FamilyReport[];
  // families with one gene in the view
  singletons: string[];
  singletonFamilies: FamilyIdentity[];
  // genes without a family
  orphans: number;
};

const speciesName = (t: AlignedTrack) => `${t.genus} ${t.species}`;

function uniqueTracks(tracks: AlignedTrack[]): AlignedTrack[] {
  const unique = new Map<string, AlignedTrack>();
  tracks.forEach((t) => {
    const id = trackID(t);
    if (!unique.has(id)) {
      unique.set(id, t);
    }
  });
  return Array.from(unique.values());
}

// lengths of the runs of adjacent genes of the family on a track
function runs(track: AlignedTrack, family: string): number[] {
  const lengths: number[] = [];
  let length = 0;
  track.families.forEach((f) => {
    if (f === family) {
      length += 1;
    } else if (length > 0) {
      lengths.push(length);
      length = 0;
    }
  });
  if (length > 0) {
    lengths.push(length);
  }
  return lengths;
}

export function familiesReport(
  tracks: AlignedTrack[],
  queryTracks: AlignedTrack[],
  options: ReportOptions,
): FamiliesReport {
  const unique = uniqueTracks(tracks);
  const queryIDs = new Set(queryTracks.map((t) => trackID(t)));
  const omitted = new Set(options.omitted);
  const members = new Map<
    string,
    FamilyIdentity & { tracks: Set<AlignedTrack> }
  >();
  let orphans = 0;
  for (const track of unique) {
    const familyBase = options.baseForSource(track.source) ?? null;
    for (const family of track.families) {
      if (family === '') {
        orphans++;
        continue;
      }
      const key = JSON.stringify([familyBase, family]);
      if (!members.has(key)) {
        members.set(key, { family, familyBase, tracks: new Set() });
      }
      members.get(key).tracks.add(track);
    }
  }
  const familyReports: FamilyReport[] = [];
  const singletonFamilies: FamilyIdentity[] = [];
  members.forEach(({ family, familyBase, tracks }) => {
    const familyTracks = Array.from(tracks);
    const copies = familyTracks.map(
      (t) => t.families.filter((f) => f === family).length,
    );
    const seen = new Set<string>();
    const loci = new Set<string>();
    let fullyLocated = true;
    const bySpecies: Record<string, number> = {};
    const recordsBySource: Record<string, number> = {};
    for (const t of familyTracks) {
      t.genes.forEach((name, i) => {
        if (t.families[i] !== family) return;
        const id = geneID(name, t.source);
        if (seen.has(id)) return;
        seen.add(id);
        const species = speciesName(t);
        bySpecies[species] = (bySpecies[species] ?? 0) + 1;
        recordsBySource[t.source] = (recordsBySource[t.source] ?? 0) + 1;
        const g = options.records?.[id];
        // LIS fully qualified names carry assembly and annotation identity.
        if (
          !g ||
          !/^[^.]+\.[^.]+\.gnm[^.]+\.ann[^.]+\./.test(name) ||
          !Number.isFinite(g.fmin) ||
          !Number.isFinite(g.fmax) ||
          !Number.isFinite(g.strand) ||
          g.chromosome !== t.name
        ) {
          fullyLocated = false;
        } else {
          loci.add(
            JSON.stringify([
              species,
              g.chromosome,
              name,
              g.fmin,
              g.fmax,
              g.strand,
            ]),
          );
        }
      });
    }
    const genes = seen.size;
    if (genes === 1) {
      singletonFamilies.push({ family, familyBase });
      return;
    }
    familyReports.push({
      family,
      familyBase,
      genes,
      tracks: familyTracks.length,
      maxCopiesPerTrack: Math.max(...copies),
      tandemArrays: familyTracks
        .flatMap((t) => runs(t, family))
        .filter((l) => l > 1).length,
      bySpecies,
      recordsBySource,
      distinctAnnotatedLoci: fullyLocated ? loci.size : null,
      onQueryTrack: familyTracks.some((t) => queryIDs.has(trackID(t))),
      color: options.color(family),
      deemphasized: omitted.has(family),
    });
  });
  const byFamily = (a: FamilyIdentity, b: FamilyIdentity) =>
    a.family.localeCompare(b.family) ||
    (a.familyBase ?? '').localeCompare(b.familyBase ?? '');
  familyReports.sort((a, b) => b.genes - a.genes || byFamily(a, b));
  singletonFamilies.sort(byFamily);
  const speciesTracks = new Map<string, number>();
  unique.forEach((t) =>
    speciesTracks.set(
      speciesName(t),
      (speciesTracks.get(speciesName(t)) ?? 0) + 1,
    ),
  );
  return {
    tracks: unique.length,
    species: Array.from(speciesTracks, ([species, tracks]) => ({
      species,
      tracks,
    })),
    families: members.size,
    familyReports,
    singletons: singletonFamilies.map((s) => s.family),
    singletonFamilies,
    orphans,
  };
}

// the genes of one family on each track that holds it
function familyMembers(
  tracks: AlignedTrack[],
  queryTracks: AlignedTrack[],
  { family, familyBase }: FamilyIdentity,
): FamilyMembers {
  const queryIDs = new Set(queryTracks.map((t) => trackID(t)));
  return {
    family,
    familyBase,
    tracks: uniqueTracks(tracks)
      .map((t) => ({
        role: queryIDs.has(trackID(t))
          ? ('query' as const)
          : ('result' as const),
        cluster: t.cluster,
        species: speciesName(t),
        chromosome: t.name,
        source: t.source,
        genes: t.genes.filter((g, i) => t.families[i] === family),
      }))
      .filter((t) => t.genes.length > 0),
  };
}

export function familySummary(
  tracks: AlignedTrack[],
  queryTracks: AlignedTrack[],
  options: ReportOptions,
  {
    family,
    familyBase,
    cluster,
    maxFamilies = 100,
  }: {
    family?: string;
    familyBase?: string | null;
    cluster?: number;
    maxFamilies?: number;
  },
) {
  const inScope = (t: AlignedTrack) =>
    (cluster === undefined || t.cluster === cluster) &&
    (familyBase === undefined ||
      (options.baseForSource(t.source) ?? null) === familyBase);
  const scoped = tracks.filter(inScope);
  const queries = queryTracks.filter(inScope);
  const report = familiesReport(scoped, queries, options);
  if (family === undefined) {
    const { familyReports, ...rest } = report;
    return {
      ...rest,
      familyReports: familyReports.slice(0, maxFamilies),
      omittedFamilyReports: Math.max(0, familyReports.length - maxFamilies),
    };
  }
  const matches = [...report.familyReports, ...report.singletonFamilies].filter(
    (r) => r.family === family,
  );
  if (matches.length === 0) {
    const scope = cluster === undefined ? 'view' : `cluster ${cluster}`;
    const base =
      familyBase === undefined
        ? ''
        : ` for familyBase ${JSON.stringify(familyBase)}`;
    throw new WebMcpToolError(
      `No gene of family ${family} is in the ${scope}${base}.`,
    );
  }
  if (matches.length > 1) {
    const bases = matches.map((m) => JSON.stringify(m.familyBase)).join(', ');
    throw new WebMcpToolError(
      `Family ${family} occurs in multiple family bases. Specify familyBase (${bases}) or select a cluster.`,
    );
  }
  const [match] = matches;
  const familyTracks = scoped.filter(
    (t) => (options.baseForSource(t.source) ?? null) === match.familyBase,
  );
  return {
    ...familyMembers(familyTracks, queries, match),
    summary: 'genes' in match ? match : { singleton: true },
  };
}
