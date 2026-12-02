// LIS chromosome names carry the organism, accession and assembly version.
export function lisAssembly(chromosome: string): string | undefined {
  return /^([^.]+\.[^.]+\.gnm\d+)\..+$/.exec(chromosome)?.[1];
}
