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

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    component: InstructionsComponent,
  },
  { path: 'docs', pathMatch: 'full', component: DocsIndexComponent },
  {
    path: 'docs',
    component: GuideLayoutComponent,
    children: [
      { path: 'users', component: UserGuideComponent },
      { path: 'developers', component: DeveloperGuideComponent },
      { path: 'agents', component: AgentGuideComponent },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class InstructionsRoutingModule {}
