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

// Group query sources in configuration order so a shared link reads the same
// regardless of the order in which its results were selected.
export function queryFamilyGroups(
  ids: string[],
): Map<string | undefined, string[]> {
  const groups = new Map<string | undefined, string[]>();
  for (const server of AppConfig.servers) {
    if (!ids.includes(server.id)) continue;
    const names = groups.get(server.familyBase) ?? [];
    names.push(server.name);
    groups.set(server.familyBase, names);
  }
  return groups;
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

export function sourceOverride(
  selected: string[],
  defaults: string[],
): string | undefined {
  return defaults.length === selected.length &&
    defaults.every((s) => selected.includes(s))
    ? undefined
    : selected.join(',');
}
