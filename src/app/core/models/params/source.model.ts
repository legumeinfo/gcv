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
  // TODO: is there a way to make sure the param is always an array or string,
  // not either?
  sources: (s) => (Array.isArray(s) ? s : s.split(',')),
};

// Keep applicable sources when a shared URL mentions a retired dataset.
export function configuredSources(ids: string[]): string[] {
  const all = AppConfig.getServerIDs();
  const available = all.filter((id) => ids.includes(id));
  return available.length ? available : all;
}
