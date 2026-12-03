// Angular
import { AbstractControl, Validators } from '@angular/forms';
// App
import { AppConfig } from '@gcv/core/models';

export type SourceParams = {
  sources: string[];
};

export const sourceParamMembers = ['sources'];

export const sourcesValidator = (
  sources: AbstractControl,
): { [key: string]: any } => {
  if (!sources || !sources.value || !sources.value.length) {
    return { invalidSources: {} };
  }
  const sourceIDs = AppConfig.getServerIDs();
  if (
    Array.isArray(sources.value) &&
    sources.value.every((id) => sourceIDs.includes(id))
  ) {
    return null;
  }
  return { invalidSources: { sources: sources.value } };
};

export const sourceParamValidators = {
  sources: Validators.compose([Validators.required, sourcesValidator]),
};

export const sourceParamParsers = {
  sources: (value: string | string[]) => [
    ...new Set(
      [value]
        .flat()
        .flatMap((s) => s.split(','))
        .filter(Boolean),
    ),
  ],
};

export function configuredSources(ids: string[]): string[] {
  return AppConfig.getServerIDs().filter((id) => ids.includes(id));
}

// Unannotated standalone configurations retain their operator-defined federation.
export function familyBase(source: string): string | undefined {
  return AppConfig.servers.find((s) => s.id === source)?.familyBase;
}

export function queryFamilyBases(ids: string[]): Set<string | undefined> {
  return new Set(
    AppConfig.servers
      .filter((server) => ids.includes(server.id))
      .map((server) => server.familyBase),
  );
}

export function familyBaseLabel(base: string | undefined): string {
  return base ?? 'Unspecified family base';
}

export function comparisonSources(
  querySources: string[],
  candidates = AppConfig.getServerIDs(),
): string[] {
  if (!querySources.length) return candidates;
  const bases = new Set(querySources.map(familyBase));
  return candidates.filter((id) => bases.has(familyBase(id)));
}

// A configured source may be incompatible with one cluster. A missing
// requested source has unknown compatibility and leaves the search incomplete.
export function sourceCoverage(references: string[], requested: string[]) {
  const configured = AppConfig.getServerIDs();
  const eligibleSources = comparisonSources(references, configured);
  return {
    eligibleSources,
    unavailableSources: requested.filter((id) => !configured.includes(id)),
    ineligibleSources: requested.filter(
      (id) => configured.includes(id) && !eligibleSources.includes(id),
    ),
  };
}
