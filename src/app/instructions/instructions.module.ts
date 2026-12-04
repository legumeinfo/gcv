// Angular
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
// App
import * as fromComponents from '@gcv/instructions/components';
import { InstructionsRoutingModule } from '@gcv/instructions/instructions-routing.module';
import { WidgetsModule } from '@gcv/widgets/widgets.module';

import {
  DocsLinksComponent,
  DocsIndexComponent,
  GuideLayoutComponent,
  UserGuideComponent,
  DeveloperGuideComponent,
  AgentGuideComponent,
} from './docs/docs.components';

@NgModule({
  declarations: [
    ...fromComponents.components,
    DocsLinksComponent,
    DocsIndexComponent,
    GuideLayoutComponent,
    UserGuideComponent,
    DeveloperGuideComponent,
    AgentGuideComponent,
  ],
  imports: [CommonModule, InstructionsRoutingModule, WidgetsModule],
})
export class InstructionsModule {}
