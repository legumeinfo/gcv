import { Component, inject } from '@angular/core';
import { AppConfig } from '@gcv/core/models';
import { TOOL_GUIDE } from '@gcv/webmcp/guide';

const guides = [
  {
    path: '/docs/users',
    name: 'User guide',
    heading: 'Read the Docs',
    icon: 'fa-book',
    description:
      'Learn to read synteny tracks, explore gene families, and compare chromosome regions.',
    action: 'Start reading',
  },
  {
    path: '/docs/developers',
    name: 'Developer guide',
    heading: 'Developer Zone',
    icon: 'fa-code',
    description:
      'Set up GCV data services, configure the client, and connect other applications.',
    action: 'View details',
  },
  {
    path: '/docs/agents',
    name: 'AI agents',
    heading: 'AI Agents',
    icon: 'fa-robot',
    description:
      'Use a language model with GCV’s WebMCP tools to search genes, inspect alignments, and prepare figures.',
    action: 'Explore agent tools',
  },
];

@Component({
  selector: 'gcv-docs-links',
  standalone: false,
  template: ` <div class="row g-4 pt-4 text-center">
    @for (guide of guides; track guide.path) {
      <section class="col-lg-4 d-flex flex-column">
        <h2>
          <i class="fas {{ guide.icon }}" aria-hidden="true"></i>
          {{ guide.heading }}
        </h2>
        <p class="flex-grow-1">{{ guide.description }}</p>
        <p>
          <a class="btn btn-outline-primary" [routerLink]="guide.path"
            >{{ guide.action }} &raquo;</a
          >
        </p>
      </section>
    }
  </div>`,
})
export class DocsLinksComponent {
  readonly guides = guides;
}

@Component({
  selector: 'gcv-docs-index',
  standalone: false,
  template: ` <main class="container py-5">
    <nav aria-label="Breadcrumb">
      <ol class="breadcrumb">
        <li class="breadcrumb-item"><a routerLink="/">Home</a></li>
        <li class="breadcrumb-item active" aria-current="page">
          Documentation
        </li>
      </ol>
    </nav>
    <h1 class="display-5 fw-bold">Documentation</h1>
    <gcv-docs-links></gcv-docs-links>
  </main>`,
})
export class DocsIndexComponent {}

@Component({
  selector: 'gcv-guide-layout',
  standalone: false,
  template: ` <main class="container py-4 py-lg-5">
    <nav aria-label="Breadcrumb">
      <ol class="breadcrumb mb-4">
        <li class="breadcrumb-item"><a routerLink="/">Home</a></li>
        <li class="breadcrumb-item"><a routerLink="/docs">Documentation</a></li>
      </ol>
    </nav>
    <div class="row g-4 g-lg-5">
      <nav class="col-lg-3" aria-label="Guides">
        <div class="list-group">
          @for (guide of guides; track guide.path) {
            <a
              class="list-group-item list-group-item-action"
              [routerLink]="guide.path"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
            >
              <i class="fas {{ guide.icon }} me-2" aria-hidden="true"></i
              >{{ guide.name }}
            </a>
          }
        </div>
      </nav>
      <article class="col-lg-9 col-xl-8">
        <router-outlet></router-outlet>
      </article>
    </div>
  </main>`,
})
export class GuideLayoutComponent {
  readonly guides = guides;
}

@Component({
  selector: 'gcv-user-guide',
  standalone: false,
  templateUrl: './users.component.html',
})
export class UserGuideComponent {
  readonly dashboard = inject(AppConfig).dashboard;
}

@Component({
  selector: 'gcv-developer-guide',
  standalone: false,
  templateUrl: './developers.component.html',
})
export class DeveloperGuideComponent {}

@Component({
  selector: 'gcv-agent-guide',
  standalone: false,
  templateUrl: './agents.component.html',
})
export class AgentGuideComponent {
  readonly groups = TOOL_GUIDE;
}
