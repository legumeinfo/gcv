import { familyBase as baseFor } from '@gcv/core/models/params/source.model';
// Angular
import {
  Component,
  Input,
  OnDestroy,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
// App
import { AppConfig } from '@gcv/core/models';
import { MicroTracksService } from '@gcv/gene/services';

@Component({
  selector: 'gcv-family-detail',
  styleUrls: ['../details.scss'],
  template: `
    <div class="details">
      <h4>{{ family.name }}</h4>
      <p>
        <a [routerLink]="['/gene', geneMatrix]" queryParamsHandling="merge"
          >View genes in multi-alignment view</a
        >
      </p>
      <p>
        Phylograms:
        @if (familyTreeLinks.length === 0) {
          <span>none</span>
        }
      </p>
      @if (familyTreeLinks.length > 0) {
        <ul>
          @for (link of familyTreeLinks; track link) {
            <li>
              <a href="{{ link.url }}">{{ link.text }}</a>
            </li>
          }
        </ul>
      }
      <p>Genes:</p>
      <ul>
        @for (gene of genes; track gene) {
          <li>{{ gene }}</li>
        }
      </ul>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class FamilyDetailComponent implements OnDestroy, OnInit {
  private _appConfig = inject(AppConfig);
  private _microTracksService = inject(MicroTracksService);

  @Input() family: { id: string; name: string; familyBase: string | null };

  private _serverIDs: string[];
  private _destroy: Subject<boolean> = new Subject();

  genes: string[] = [];
  geneMatrix = {};
  familyTreeLinks: any[] = [];

  constructor() {
    const _appConfig = this._appConfig;

    this._serverIDs = _appConfig.getServerIDs();
  }

  // Angular hooks

  ngOnDestroy() {
    this._destroy.next(true);
    this._destroy.complete();
  }

  ngOnInit() {
    const tracks = this._microTracksService.getAllTracks();
    tracks
      .pipe(takeUntil(this._destroy))
      .subscribe((tracks) => this._process(tracks));
  }

  // private

  private _process(tracks) {
    this.geneMatrix = {};
    this.genes = [];
    const { id } = this.family;

    const selectedFamilies = new Set(id.split(','));
    tracks.forEach(({ source, families, genes }) => {
      if ((baseFor(source) ?? null) !== this.family.familyBase) return;
      const familyGenes = genes.filter((g, i) =>
        selectedFamilies.has(families[i]),
      );
      if (familyGenes.length > 0) {
        if (!(source in this.geneMatrix)) {
          this.geneMatrix[source] = [];
        }
        this.geneMatrix[source].push(...familyGenes);
        this.genes.push(...familyGenes);
      }
    });

    // TODO: this is a source specific feature and should be provided via a
    // service from the config file (see gene links service)
    this.familyTreeLinks = [];
    if (id.split(',').length === 1 && id !== '') {
      Object.keys(this.geneMatrix).forEach((s) => {
        const server = this._appConfig.getServer(s);
        if (server?.familyTreeLink) {
          const familyTreeLink = {
            url:
              server.familyTreeLink.url +
              encodeURIComponent(id) +
              '&gene_name=' +
              [...new Set<string>(this.geneMatrix[s])]
                .map(encodeURIComponent)
                .join(','),
            text: server.name,
          };
          this.familyTreeLinks.push(familyTreeLink);
        }
      });
    }
  }
}
