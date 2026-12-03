import { FamilyDetailComponent } from './family-detail.component';

export const familyDetailLayoutComponent = {
  component: FamilyDetailComponent,
  name: 'family',
};

export function familyDetailConfigFactory(family: {
  id: string;
  name: string;
  familyBase: string | null;
}) {
  const id = `family:${JSON.stringify([family.familyBase, family.id])}`;
  return {
    type: 'component',
    componentType: 'family',
    id,
    title: `Family: ${family.name}`,
    componentState: { inputs: { family } },
  };
}
