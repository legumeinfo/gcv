// Angular
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
// App
import { QueryParamsGuard } from '@gcv/core/guards';
import { SearchComponent } from '@gcv/search/components';
import {
  paramMembers,
  paramParsers,
  paramValidators,
} from '@gcv/search/models/params';
import { initialState } from '@gcv/search/store/reducers/params.reducer';

export const routes: Routes = [
  {
    canActivate: [QueryParamsGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    path: '',
    component: SearchComponent,
    data: {
      paramMembers,
      paramParsers,
      paramValidators,
      defaults: initialState,
      search: true,
    },
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SearchRoutingModule {}
