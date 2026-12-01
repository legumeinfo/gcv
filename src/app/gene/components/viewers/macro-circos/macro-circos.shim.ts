import { AppConfig, OrganismPlaceholders } from '@gcv/core/models';
import {
  referenceBlockMap,
  genesBySource,
  nameSourceID,
  macroBlocks,
  trackMap,
  trackToInterval,
} from '@gcv/gene/models/shims';

function chromosomeID(track) {
  return track.chromosome;
}

function organismID(track) {
  return `${track.genus} ${track.species}`;
}

// convert pairwise block and gene data into a visualization friendly format
export function macroCircosShim(queries, chromosomes, pairwiseBlocks, genes) {
  const sources = genesBySource(genes);
  // generate data
  const format = AppConfig.macroLegend.format;
  const idFunction = format.includes(OrganismPlaceholders.Chromosome)
    ? chromosomeID
    : organismID;
  const chromosomesMap = trackMap(chromosomes);
  const names = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { name } of Object.values(chromosomesMap)) {
    if (names.has(name)) ambiguous.add(name);
    names.add(name);
  }
  const circosName = (name, source) =>
    ambiguous.has(name) ? nameSourceID(name, source) : name;
  const referenceMap = referenceBlockMap(pairwiseBlocks);
  const data = Object.keys(chromosomesMap).map((referenceID) => {
    const referenceTrack = chromosomesMap[referenceID];
    const referenceBlocks =
      referenceID in referenceMap ? referenceMap[referenceID] : [];
    const chromosomeTracks = macroBlocks(
      referenceTrack,
      referenceBlocks,
      sources[referenceTrack.source] ?? {},
    );
    return {
      ...chromosomeTracks,
      name: referenceTrack.name,
      chromosome: circosName(referenceTrack.name, referenceTrack.source),
      tracks: chromosomeTracks.tracks
        .filter((t) => nameSourceID(t.chromosome, t.source) in chromosomesMap)
        .map((t) => ({ ...t, chromosome: circosName(t.chromosome, t.source) })),
      id: idFunction(chromosomeTracks),
    };
  });
  // generate highlights
  const highlight = queries.map((track) => {
    const interval = trackToInterval(track, sources[track.source] ?? {});
    return {
      chromosome: circosName(track.name, track.source),
      ...interval,
    };
  });
  return { data, highlight };
}
