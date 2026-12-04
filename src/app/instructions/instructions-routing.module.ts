// Angular
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
// App
import { InstructionsComponent } from '@gcv/instructions/components';

import {
  DocsIndexComponent,
  GuideLayoutComponent,
  UserGuideComponent,
  DeveloperGuideComponent,
  AgentGuideComponent,
} from './docs/docs.components';

import guides from '../../../doc/guides/navigation.json';

const guideComponents = {
  users: UserGuideComponent,
  developers: DeveloperGuideComponent,
  agents: AgentGuideComponent,
};

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Genome Context Viewer',
    component: InstructionsComponent,
  },
  {
    path: 'docs',
    component: GuideLayoutComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Documentation - Genome Context Viewer',
        component: DocsIndexComponent,
      },
      ...guides.map(({ slug, title }) => ({
        path: slug,
        title: title + ' - Genome Context Viewer',
        component: guideComponents[slug],
      })),
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class InstructionsRoutingModule {}
