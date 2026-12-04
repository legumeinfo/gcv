import { Component } from '@angular/core';
import guides from '../../../../doc/guides/navigation.json';

@Component({
  selector: 'gcv-docs-links',
  standalone: false,
  template: ` <div class="row g-4 pt-4 text-center">
    @for (guide of guides; track guide.slug) {
      <section class="col-lg-4 d-flex flex-column">
        <h2>
          <i class="fas {{ guide.icon }}" aria-hidden="true"></i>
          {{ guide.heading }}
        </h2>
        <p class="flex-grow-1">{{ guide.description }}</p>
        <p>
          <a
            class="btn btn-outline-primary"
            [routerLink]="['/docs', guide.slug]"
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
  template: `<h1 class="display-5 fw-bold">Documentation</h1>
    <gcv-docs-links></gcv-docs-links>`,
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
        <div class="list-group sticky-lg-top gcv-guide-nav">
          @for (guide of guides; track guide.slug) {
            <a
              class="list-group-item list-group-item-action"
              [routerLink]="['/docs', guide.slug]"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
            >
              <i class="fas {{ guide.icon }} me-2" aria-hidden="true"></i
              >{{ guide.title }}
            </a>
            @for (section of guide.sections; track section.id) {
              <a
                class="list-group-item list-group-item-action ps-4 py-1 small"
                [routerLink]="['/docs', guide.slug]"
                [fragment]="section.id"
                routerLinkActive="active"
                [routerLinkActiveOptions]="sectionMatch"
                ariaCurrentWhenActive="location"
                >{{ section.title }}</a
              >
            }
          }
        </div>
      </nav>
      <article class="col-lg-9 col-xl-8 gcv-guide">
        <router-outlet></router-outlet>
      </article>
    </div>
  </main>`,
})
export class GuideLayoutComponent {
  readonly sectionMatch = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'exact',
  } as const;
  readonly guides = guides;
}

@Component({
  selector: 'gcv-user-guide',
  standalone: false,
  templateUrl: './generated/users.html',
})
export class UserGuideComponent {}

@Component({
  selector: 'gcv-developer-guide',
  standalone: false,
  templateUrl: './generated/developers.html',
})
export class DeveloperGuideComponent {}

@Component({
  selector: 'gcv-agent-guide',
  standalone: false,
  templateUrl: './generated/agents.html',
})
export class AgentGuideComponent {}
