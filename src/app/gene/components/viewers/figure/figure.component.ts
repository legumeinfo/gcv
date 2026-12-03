// Angular + dependencies
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { BehaviorSubject, Subject, combineLatest, of } from 'rxjs';
import { debounceTime, map, switchMap, takeUntil } from 'rxjs/operators';
// store
import { Store } from '@ngrx/store';
import { selectGeneViewSummary } from '@gcv/gene/store/selectors/view-summary.selector';
import { familyBase } from '@gcv/core/models/params/source.model';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
// app
import { GCV } from '@gcv-assets/js/gcv';
import type { MeasureText } from '@gcv-assets/js/gcv/visualization/figure/micro-figure';
import { saveFile } from '@gcv/core/utils';
import { GCV_VERSION } from '@gcv/core/version';
import {
  AlignedTrack,
  clusterAlignments,
  sameLocusTracks,
} from '@gcv/gene/alignment';
import { microShim } from '@gcv/gene/components/viewers/micro/micro.shim';
import {
  Colouring,
  FamilyOption,
  FigureManifest,
  NEUTRAL,
  TrackOption,
  figureCaption,
  figureModel,
} from '@gcv/gene/figure';
import {
  FIGURE_LIMITS,
  FigureSpec,
  ParsedFigureSpec,
  serializeFigureSpec,
} from '@gcv/gene/models/params';
import {
  FamilyService,
  GeneService,
  MicroTracksService,
  ParamsService,
} from '@gcv/gene/services';

// text widths from the browser's own font metrics
const measureText: MeasureText = (() => {
  const context = document.createElement('canvas').getContext('2d');
  return (text, size, italic = false) => {
    context.font = `${italic ? 'italic ' : ''}${size}px sans-serif`;
    return context.measureText(text).width;
  };
})();

export const PNG_DPI = 300;

// the preview's zoom: fitted, up to ten times that, by steps of a quarter
const ZOOM_LIMITS = [1, 10] as const;
const ZOOM_STEP = 1.25;
// how far a press moves before it pans rather than clicks, in px
const PAN_THRESHOLD = 4;

const DEFAULT_HINT =
  'Point at a gene to see its family; click it to color the family or not.';
export const PNG_DPI_LIMITS = [72, 1200] as const;

// the figure as last drawn: the spec it was drawn for (as fig), and what it
// claims, or why there is no figure
export type FigureRender = {
  fig: string;
  cluster: number | null;
  manifest?: FigureManifest;
  notes: string[];
  caption?: string;
  // some genes' coordinates are still loading
  loading?: boolean;
  // when the figure's gene is in several clusters, a query gene of each
  choices?: { cluster: number; gene: string }[];
};

// A tab that makes a publication figure of its micro-synteny cluster. The
// figure's choices live in the URL (fig), so the tab only reads and writes
// them; it draws the figure with the engine's static renderer, which shares
// the viewer's layout, and downloads it as SVG or PNG.
@Component({
  selector: 'gcv-figure',
  styleUrls: ['../golden-viewer.scss'],
  styles: [
    `
      .figure {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
      }
      .figure-preview {
        flex: 3 1 0;
        min-height: 8rem;
        padding: 0.5rem;
        background: #f3f3f3;
        display: flex;
        overflow: hidden;
        /* the figure fits the preview both ways (see its sizing) */
        container-type: size;
      }
      /* zoomed past the fit, the figure scrolls, and drags, in its preview */
      .figure-preview.zoomed {
        overflow: auto;
        cursor: grab;
      }
      .figure-preview.panning {
        cursor: grabbing;
        user-select: none;
      }
      /* the figure is drawn outside the template, so its rules pierce the
         component's style scope */
      .figure-preview ::ng-deep > svg {
        flex: none;
        /* centered while it fits, and scrollable to every edge once not */
        margin: auto;
        background: #fff;
        box-shadow: 0 0 4px rgba(0, 0, 0, 0.2);
      }
      .figure-zoom {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
      }
      .figure-zoom output {
        min-width: 3rem;
        text-align: center;
        font-size: 0.8rem;
      }
      /* drags to divide the height between the figure and its settings,
         and shows itself as the layout's splitters do */
      .figure-splitter {
        flex: none;
        height: 6px;
        border-top: 1px solid #dee2e6;
        cursor: ns-resize;
        touch-action: none;
        user-select: none;
        transition: background 200ms ease;
      }
      .figure-splitter:hover,
      .figure-splitter:focus-visible,
      .figure-splitter.dragging {
        background: #bbbbbb;
        outline: none;
      }
      .figure-form {
        flex: 2 1 0;
        min-height: 6rem;
        overflow-y: auto;
        padding: 0.5rem 0.75rem;
        font-size: 0.875rem;
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        align-content: flex-start;
        gap: 0.5rem 1.25rem;
      }
      /* Tracks and Marks hold lists, so they get twice the width of the
         columns that stack the smaller groups */
      .figure-form > * {
        flex: 1 1 13rem;
        min-width: 0;
      }
      .figure-form > .figure-wide {
        flex: 2 1 26rem;
      }
      /* whitespace between the groups a column stacks */
      .figure-stack {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
      }
      .figure-section h6 {
        font-size: 0.75rem;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: #6c757d;
        border-bottom: 1px solid #dee2e6;
        padding-bottom: 0.2rem;
        margin-bottom: 0.4rem;
      }
      .figure-tracks {
        max-height: 9rem;
        overflow-y: auto;
        border: 1px solid #dee2e6;
        border-radius: 0.25rem;
        padding: 0.25rem 0.25rem 0.25rem 0.5rem;
      }
      /* the figure's genes answer the pointer: a family's genes outline
         together, and a click colors the family or not */
      .figure-preview ::ng-deep [data-gene] {
        cursor: pointer;
      }
      .figure-preview ::ng-deep [data-gene].figure-hovered > :first-child {
        stroke: #000 !important;
        stroke-width: 1.5px !important;
      }
      .figure-hint {
        flex: none;
        margin: 0;
        padding: 0.2rem 0.5rem;
        border-top: 1px solid #dee2e6;
        font-size: 0.8rem;
        color: #495057;
        /* one line, so a hint never resizes the figure under the pointer */
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .figure-callout {
        flex: none;
        margin: 0;
        padding: 0.35rem 0.5rem;
        border-top: 1px solid #e0c36a;
        background: #fff8e1;
        font-size: 0.8rem;
      }
      .figure-swatch {
        display: inline-block;
        width: 0.8rem;
        height: 0.8rem;
        margin-right: 0.3rem;
        vertical-align: -0.1rem;
        border: 1px solid #4d4d4d;
      }
      .figure-notes {
        flex: none;
        margin: 0;
        padding: 0.25rem 0.5rem 0.25rem 1.5rem;
        border-top: 1px solid #dee2e6;
        font-size: 0.8rem;
        max-height: 4.5rem;
        overflow-y: auto;
      }
    `,
  ],
  template: `
    <div class="figure">
      <nav class="navbar navbar-light bg-light border-bottom px-2 py-1">
        <span class="navbar-text">Figure of cluster {{ clusterID }}</span>
        <div class="figure-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            class="btn btn-sm btn-outline-dark"
            aria-label="Zoom out"
            title="Zoom out (−)"
            [disabled]="zoom <= zoomLimits[0]"
            (click)="zoomBy(1 / ZOOM_STEP)"
          >
            −
          </button>
          <output data-figure-zoom aria-live="polite">{{
            zoom === 1 ? 'Fit' : round(zoom * 100) + '%'
          }}</output>
          <button
            type="button"
            class="btn btn-sm btn-outline-dark"
            aria-label="Zoom in"
            title="Zoom in (+)"
            [disabled]="zoom >= zoomLimits[1]"
            (click)="zoomBy(ZOOM_STEP)"
          >
            +
          </button>
          <button
            type="button"
            class="btn btn-sm btn-outline-dark"
            title="Fit the figure to the panel (0)"
            [disabled]="zoom === 1"
            (click)="fit()"
          >
            Fit
          </button>
        </div>
        <div>
          <button
            type="button"
            class="btn btn-sm btn-outline-dark me-1"
            [disabled]="svg === undefined || loading"
            [title]="
              loading ? 'Waiting for genes’ coordinates' : 'Download SVG'
            "
            (click)="downloadSvg()"
          >
            SVG
          </button>
          <button
            type="button"
            class="btn btn-sm btn-outline-dark"
            [disabled]="svg === undefined || loading"
            [title]="
              loading ? 'Waiting for genes’ coordinates' : 'Download PNG'
            "
            (click)="downloadPng(dpi)"
          >
            PNG
          </button>
          <label class="ms-1 small" for="figure-dpi">at</label>
          <input
            id="figure-dpi"
            class="form-control form-control-sm d-inline-block mx-1"
            style="width: 4.5rem"
            type="number"
            step="1"
            [min]="dpiLimits[0]"
            [max]="dpiLimits[1]"
            [value]="dpi"
            (change)="setDpi($event)"
          />
          <label class="small" for="figure-dpi">dpi</label>
        </div>
      </nav>
      @if (clusterID === null) {
        <div class="p-3" data-figure-cluster>
          <p>
            The figure's gene is in no one cluster of this view. Choose a
            cluster:
          </p>
          @for (choice of clusterChoices; track choice.cluster) {
            <button
              type="button"
              class="btn btn-sm btn-outline-dark me-1"
              (click)="update({ cl: choice.gene })"
            >
              Cluster {{ choice.cluster }}
            </button>
          }
        </div>
      } @else {
        <div
          class="figure-preview"
          #preview
          tabindex="0"
          aria-label="The figure: scroll the wheel, or press + and −, to zoom; 0 fits it"
          [class.zoomed]="zoom > 1"
          [class.panning]="panning?.moved"
          [style.flex-grow]="previewShare"
          (wheel)="zoomByWheel($event)"
          (keydown)="zoomByKey($event)"
          (pointerdown)="startPan($event)"
          (pointermove)="pan($event)"
          (pointerup)="endPan()"
          (pointercancel)="endPan()"
          (click)="clickGene($event)"
          (mouseover)="hoverGene($event)"
          (mouseleave)="hoverGene(undefined)"
        ></div>
        <p
          class="figure-hint"
          aria-live="polite"
          data-figure-hint
          [title]="hint"
        >
          {{ hint }}
        </p>
        @if (colouring?.overflow.length > 0) {
          <div class="figure-callout" role="status" data-figure-overflow>
            <strong
              >{{ colouring.chosen.length }} families to color, but
              colorblind-friendly colors and patterns tell only
              {{ colouring.capacity }} apart, so
              {{ colouring.overflow.length }} are grey.</strong
            >
            Click genes to choose which to color, or
            <button
              type="button"
              class="btn btn-link btn-sm p-0 align-baseline"
              (click)="update({ palette: 'view' })"
            >
              use the viewer's colors</button
            >, which aren't colorblind-friendly.
          </div>
        }
        @if (notes.length > 0) {
          <ul class="figure-notes" data-figure-notes>
            @for (note of notes; track note) {
              <li>{{ note }}</li>
            }
          </ul>
        }
        <div
          class="figure-splitter"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize the figure and its settings"
          aria-valuemin="15"
          aria-valuemax="85"
          [attr.aria-valuenow]="round(previewShare * 100)"
          title="Drag to resize; double-click to reset"
          tabindex="0"
          data-figure-splitter
          [class.dragging]="resizing !== undefined"
          (pointerdown)="startResize($event)"
          (pointermove)="resize($event)"
          (pointerup)="resizing = undefined"
          (pointercancel)="resizing = undefined"
          (keydown)="resizeByKey($event)"
          (dblclick)="previewShare = previewDefault"
        ></div>
        <form
          class="figure-form"
          #form
          [style.flex-grow]="1 - previewShare"
          (submit)="$event.preventDefault()"
        >
          <section class="figure-section figure-wide">
            <h6>Tracks</h6>
            <label class="form-label mb-1" for="figure-top"
              >Best result tracks</label
            >
            <input
              id="figure-top"
              class="form-control form-control-sm mb-2"
              type="number"
              min="1"
              placeholder="all"
              [disabled]="spec.tracks !== undefined"
              [value]="spec.top ?? ''"
              (change)="setNumber('top', $event)"
            />
            <label class="form-label mb-1" for="figure-genus"
              >Genera, comma-separated</label
            >
            <input
              id="figure-genus"
              class="form-control form-control-sm mb-2"
              placeholder="all"
              [disabled]="spec.tracks !== undefined"
              [value]="(spec.genus ?? []).join(', ')"
              (change)="setList('genus', $event)"
            />
            <fieldset class="mb-2" data-figure-tracks>
              <legend class="form-label mb-1" style="font-size: inherit">
                Result tracks shown: {{ chosenTracks() }} of
                {{ trackOptions.length }}
              </legend>
              @if (spec.tracks !== undefined) {
                <p class="small text-muted mb-1">
                  Ticked tracks replace the best tracks and genera above.
                  <button
                    type="button"
                    class="btn btn-link btn-sm p-0 align-baseline"
                    (click)="update({ tracks: undefined })"
                  >
                    Use them again
                  </button>
                </p>
              }
              <div class="figure-tracks">
                @for (option of trackOptions; track $index) {
                  <div class="form-check">
                    <input
                      class="form-check-input"
                      type="checkbox"
                      [id]="'figure-track-' + $index"
                      [attr.data-track-gene]="option.gene"
                      [checked]="option.chosen"
                      [disabled]="option.chosen && chosenTracks() === 1"
                      (change)="setTrack(option, $event)"
                    />
                    <label
                      class="form-check-label"
                      [for]="'figure-track-' + $index"
                      >{{ option.label }}
                      <span class="text-muted"
                        >({{ option.score }})</span
                      ></label
                    >
                  </div>
                }
              </div>
            </fieldset>
          </section>
          <section class="figure-section figure-wide" data-figure-families>
            <h6>Families</h6>
            <div class="form-check">
              <input
                id="figure-palette"
                class="form-check-input"
                type="checkbox"
                [checked]="spec.palette !== 'view'"
                (change)="
                  update({ palette: checked($event) ? undefined : 'view' })
                "
              />
              <label class="form-check-label" for="figure-palette"
                >Colorblind-friendly colors and patterns</label
              >
            </div>
            @if (spec.palette === 'view') {
              <p class="small text-muted mb-1">
                The viewer's colors: any number of families, but not
                colorblind-friendly, and a color can repeat.
              </p>
            }
            <fieldset class="mb-1" data-figure-family-list>
              <legend class="form-label mb-1" style="font-size: inherit">
                Families colored: {{ colouring?.coloured ?? 0 }} of
                {{ familyOptions.length }}
              </legend>
              <p class="small text-muted mb-1">
                Click a gene in the figure, or tick its family here, to color it
                or not.
                @if (spec.colour !== undefined) {
                  <button
                    type="button"
                    class="btn btn-link btn-sm p-0 align-baseline"
                    (click)="update({ colour: undefined })"
                  >
                    Color them all again
                  </button>
                }
              </p>
              <div class="figure-tracks">
                @for (option of familyOptions; track option.family) {
                  <div class="form-check">
                    <input
                      class="form-check-input"
                      type="checkbox"
                      [id]="'figure-family-' + $index"
                      [attr.data-family-option]="option.family"
                      [checked]="option.encoding !== undefined"
                      [disabled]="
                        option.encoding !== undefined &&
                        colouring?.chosen.length === 1
                      "
                      (change)="setFamily(option.family, checked($event))"
                    />
                    <label
                      class="form-check-label"
                      [for]="'figure-family-' + $index"
                      ><span
                        class="figure-swatch"
                        [style.background]="swatch(option)"
                      ></span
                      >{{ option.gene }}
                      <span class="text-muted"
                        >{{ option.label }}, {{ option.genes }} genes</span
                      ></label
                    >
                  </div>
                }
              </div>
            </fieldset>
            <div class="form-check">
              <input
                id="figure-famlabels"
                class="form-check-input"
                type="checkbox"
                [checked]="spec.famlabels ?? false"
                (change)="setFlag('famlabels', $event)"
              />
              <label class="form-check-label" for="figure-famlabels"
                >Number the families</label
              >
            </div>
            <div class="form-check mb-2">
              <input
                id="figure-legend"
                class="form-check-input"
                type="checkbox"
                [checked]="spec.legend ?? true"
                (change)="setFlag('legend', $event)"
              />
              <label class="form-check-label" for="figure-legend">Legend</label>
            </div>
          </section>
          <div class="figure-stack">
            <section class="figure-section">
              <h6>Order and merging</h6>
              <label class="form-label mb-1" for="figure-order">Order</label>
              <select
                id="figure-order"
                class="form-select form-select-sm mb-2"
                (change)="setOrder($event)"
              >
                <option value="view" [selected]="orderChoice() === 'view'">
                  As in the view
                </option>
                <option value="score" [selected]="orderChoice() === 'score'">
                  By alignment score
                </option>
                <option value="genus" [selected]="orderChoice() === 'genus'">
                  By genus, as listed
                </option>
              </select>
              @if (orderChoice() === 'genus') {
                <label class="form-label mb-1" for="figure-order-genera"
                  >Genera in order, comma-separated</label
                >
                <input
                  id="figure-order-genera"
                  class="form-control form-control-sm mb-2"
                  [value]="orderGenera().join(', ')"
                  (change)="setOrderGenera($event)"
                />
              }
              <label class="form-label mb-1" for="figure-merge"
                >Merge tracks of one locus</label
              >
              <select
                id="figure-merge"
                class="form-select form-select-sm mb-1"
                (change)="setMerge($event)"
              >
                <option value="none" [selected]="mergeChoice() === 'none'">
                  None
                </option>
                <option value="both" [selected]="mergeChoice() === 'both'">
                  Where names and coordinates both show it
                </option>
                <option value="pairs" [selected]="mergeChoice() === 'pairs'">
                  These pairs
                </option>
              </select>
              @if (mergeChoice() === 'pairs') {
                <label class="form-label mb-1" for="figure-merge-pairs"
                  >Pairs, one per line: gene / gene, a gene of each track</label
                >
                <textarea
                  id="figure-merge-pairs"
                  wrap="off"
                  class="form-control form-control-sm mb-1"
                  rows="2"
                  [value]="mergeLines()"
                  (change)="setMergePairs($event)"
                ></textarea>
                @if (mergeErrors.length > 0) {
                  <ul class="text-danger small ps-3 mb-1" data-merge-errors>
                    @for (error of mergeErrors; track error) {
                      <li>{{ error }}</li>
                    }
                  </ul>
                }
              }
            </section>
            <section class="figure-section">
              <h6>Columns</h6>
              <label class="form-label mb-1" for="figure-crop-from"
                >From gene</label
              >
              <input
                id="figure-crop-from"
                class="form-control form-control-sm mb-1"
                placeholder="first column"
                [value]="spec.crop?.[0] ?? ''"
                (change)="setCrop(0, $event)"
              />
              <label class="form-label mb-1" for="figure-crop-to"
                >To gene</label
              >
              <input
                id="figure-crop-to"
                class="form-control form-control-sm mb-2"
                placeholder="last column"
                [value]="spec.crop?.[1] ?? ''"
                (change)="setCrop(1, $event)"
              />
            </section>
          </div>
          <div class="figure-stack">
            <section class="figure-section">
              <h6>Labels</h6>
              <select
                id="figure-labels"
                class="form-select form-select-sm mb-1"
                (change)="
                  update({
                    labels: value($event) === 'short' ? 'short' : undefined,
                  })
                "
              >
                <option value="full" [selected]="spec.labels !== 'short'">
                  Chromosome and span
                </option>
                <option value="short" [selected]="spec.labels === 'short'">
                  Chromosome only
                </option>
              </select>
              <div class="form-check">
                <input
                  id="figure-names"
                  class="form-check-input"
                  type="checkbox"
                  [checked]="spec.names ?? false"
                  (change)="setFlag('names', $event)"
                />
                <label class="form-check-label" for="figure-names"
                  >Gene names</label
                >
              </div>
              <div class="form-check mb-2">
                <input
                  id="figure-cap"
                  class="form-check-input"
                  type="checkbox"
                  [checked]="spec.cap ?? false"
                  (change)="setFlag('cap', $event)"
                />
                <label class="form-check-label" for="figure-cap"
                  >Print the caption</label
                >
              </div>
            </section>
            <section class="figure-section">
              <h6>Size</h6>
              <label class="form-label mb-1" for="figure-w">Width (mm)</label>
              <input
                id="figure-w"
                class="form-control form-control-sm mb-1"
                type="number"
                list="figure-widths"
                [min]="limits.w[0]"
                [max]="limits.w[1]"
                placeholder="180"
                [value]="spec.w ?? ''"
                (change)="setNumber('w', $event)"
              />
              <datalist id="figure-widths">
                <option value="85"></option>
                <option value="120"></option>
                <option value="180"></option>
              </datalist>
              <label class="form-label mb-1" for="figure-font">Text (pt)</label>
              <input
                id="figure-font"
                class="form-control form-control-sm mb-1"
                type="number"
                step="0.5"
                [min]="limits.font[0]"
                [max]="limits.font[1]"
                placeholder="7"
                [value]="spec.font ?? ''"
                (change)="setNumber('font', $event)"
              />
              <label class="form-label mb-1" for="figure-glyph"
                >Genes (mm)</label
              >
              <input
                id="figure-glyph"
                class="form-control form-control-sm"
                type="number"
                step="0.5"
                [min]="limits.glyph[0]"
                [max]="limits.glyph[1]"
                placeholder="fitted"
                [value]="spec.glyph ?? ''"
                (change)="setNumber('glyph', $event)"
              />
            </section>
          </div>
          <section class="figure-section figure-wide">
            <h6>Marks</h6>
            <label class="form-label mb-1" for="figure-mark-em"
              >Emphasise genes, comma-separated</label
            >
            <input
              id="figure-mark-em"
              class="form-control form-control-sm mb-1"
              placeholder="none"
              [value]="(spec.em ?? []).join(', ')"
              (change)="setEmphasis($event)"
            />
            <label class="form-label mb-1" for="figure-mark-names"
              >Names, one per line: gene = name</label
            >
            <textarea
              id="figure-mark-names"
              wrap="off"
              class="form-control form-control-sm mb-1"
              rows="2"
              placeholder="Glyma.19G194300 = Dt1"
              [value]="markLines('name')"
              (change)="setMarks('name', $event)"
            ></textarea>
            <label class="form-label mb-1" for="figure-mark-spans"
              >Spans, one per line: gene ~ gene = label</label
            >
            <textarea
              id="figure-mark-spans"
              wrap="off"
              class="form-control form-control-sm mb-1"
              rows="2"
              [value]="markLines('span')"
              (change)="setMarks('span', $event)"
            ></textarea>
            <label class="form-label mb-1" for="figure-mark-positions"
              >Positions, one per line: chromosome:position = label</label
            >
            <textarea
              id="figure-mark-positions"
              wrap="off"
              class="form-control form-control-sm mb-1"
              rows="2"
              [value]="markLines('pos')"
              (change)="setMarks('pos', $event)"
            ></textarea>
            @if (markErrors.length > 0) {
              <ul class="text-danger small ps-3 mb-1" data-mark-errors>
                @for (error of markErrors; track error) {
                  <li>{{ error }}</li>
                }
              </ul>
            }
          </section>
        </form>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class FigureComponent implements AfterViewInit, OnDestroy {
  private _store = inject(Store);
  private _cd = inject(ChangeDetectorRef);
  private _familyService = inject(FamilyService);
  private _geneService = inject(GeneService);
  private _microTracksService = inject(MicroTracksService);
  private _paramsService = inject(ParamsService);

  // null when the figure's gene is in no one cluster
  @Input() clusterID: number | null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('preview') preview: ElementRef<HTMLElement>;
  @ViewChild('form') form: ElementRef<HTMLElement>;

  readonly limits = FIGURE_LIMITS;
  spec: ParsedFigureSpec = {};
  svg: SVGSVGElement | undefined;
  manifest: FigureManifest | undefined;
  notes: string[] = [];
  // genes' coordinates are still loading, so the figure isn't final
  loading = false;
  clusterChoices: { cluster: number; gene: string }[] = [];
  // the lines of the marks' fields that couldn't be read
  markErrors: string[] = [];
  // the cluster's result tracks, ticked as the spec chooses them
  trackOptions: TrackOption[] = [];
  // the families the figure can color, ticked as it colors them
  familyOptions: FamilyOption[] = [];
  colouring: Colouring | undefined;
  // what the gene under the pointer is, and what a click on it does
  hint = DEFAULT_HINT;
  // merging named pairs, before any pair is named
  choosingPairs = false;
  mergeErrors: string[] = [];
  // the PNG's resolution, an export choice rather than the figure's
  dpi = PNG_DPI;
  readonly dpiLimits = PNG_DPI_LIMITS;
  // the figure's share of the height it divides with its settings
  readonly previewDefault = 0.6;
  previewShare = this.previewDefault;
  // the drag under way: where it began, the figure's height then, and the
  // height the shares divide
  resizing:
    { y: number; preview: number; padding: number; shared: number } | undefined;
  readonly round = Math.round;
  // the preview's zoom, relative to the figure fitted to it
  zoom = 1;
  readonly zoomLimits = ZOOM_LIMITS;
  readonly ZOOM_STEP = ZOOM_STEP;
  // a drag on the zoomed figure: where it began, and whether it has moved
  // far enough to pan rather than click
  panning:
    | {
        x: number;
        y: number;
        left: number;
        top: number;
        id: number;
        moved: boolean;
      }
    | undefined;
  // each drawing, for agents to wait on and read
  readonly rendered = new BehaviorSubject<FigureRender | null>(null);

  private _destroy = new Subject<void>();

  ngAfterViewInit(): void {
    // the form shows, and changes build on, the URL's spec from the start,
    // not only once the view's data has drawn the figure
    this._paramsService
      .getFigureParams()
      .pipe(takeUntil(this._destroy))
      .subscribe(({ fig }) => {
        this.spec = fig ?? {};
        this._cd.detectChanges();
      });
    const query = this._microTracksService.getQueryAlignment();
    const tracks = this._microTracksService.getAllTracks();
    const cluster = (all: AlignedTrack[]) =>
      all.filter((t) => t.cluster === this.clusterID);
    const genes = tracks.pipe(
      switchMap((all) =>
        this.clusterID === null
          ? of([])
          : this._geneService.getGenesForTracks(cluster(all)),
      ),
    );
    combineLatest([
      query,
      tracks,
      genes,
      this._familyService.selectOmittedFamilies(),
      this._paramsService.getFigureParams().pipe(map(({ fig }) => fig)),
      this._paramsService.getParams(),
      this._store.select(selectGeneViewSummary),
    ])
      .pipe(debounceTime(100), takeUntil(this._destroy))
      .subscribe(([query, all, genes, omitted, fig, params, view]) => {
        this.spec = fig ?? {};
        this.clusterChoices = Array.from(
          new Set(query.tracks.map((t) => t.cluster)),
        ).map((c) => ({
          cluster: c,
          gene: (() => {
            const t = query.tracks.find((t) => t.cluster === c);
            const name = t.genes[0];
            return query.tracks.some(
              (o) => o.cluster !== c && o.genes.includes(name),
            )
              ? t.source + '@' + name
              : name;
          })(),
        }));
        const drawnFor = serializeFigureSpec(this.spec);
        if (this.clusterID === null) {
          this._cd.detectChanges();
          this.rendered.next({
            fig: drawnFor,
            cluster: null,
            notes: [],
            choices: this.clusterChoices,
          });
          return;
        }
        const clusterTracks = cluster(all);
        const { data } = microShim(
          this.clusterID,
          query.tracks,
          all,
          genes,
          omitted,
        );
        const [alignment] = clusterAlignments(
          query.consensuses,
          clusterTracks,
          new Set(query.tracks),
          new Map(genes.map((g) => [geneID(g.name, g.source), g])),
        );
        if (alignment === undefined) {
          this.svg = undefined;
          this.notes = [`The view has no cluster ${this.clusterID}.`];
          this._cd.detectChanges();
          this.rendered.next({
            fig: drawnFor,
            cluster: this.clusterID,
            notes: this.notes,
          });
          return;
        }
        const model = figureModel({
          drawn: data,
          alignment,
          sameLocus: sameLocusTracks([alignment]),
          spec: this.spec,
          // the viewer's color, without assigning one it hasn't drawn
          viewColour: (family) =>
            GCV.common.colors.domain().includes(family)
              ? (GCV.common.colors(family) as string)
              : undefined,
        });
        const clusterStatus = view.clusters.find(
          (c) => c.cluster === this.clusterID,
        );
        if (!clusterStatus) return;
        const references = alignment.tracks.filter((t) => t.role === 'query');
        const queryGenes = view.queryGenes
          .filter((g) =>
            references.some(
              (t) =>
                t.source === g.source &&
                t.genes.some((member) => member.name === g.name),
            ),
          )
          .map(({ name, source }) => ({ name, source }));
        const search = {
          familyBase: familyBase(references[0].source) ?? null,
          queryGenes,
          searches: clusterStatus.searches,
          unavailableSources: clusterStatus.unavailableSources,
          ineligibleSources: clusterStatus.ineligibleSources,
        };
        model.manifest.search = search;
        const url = document.location.href;
        const date = new Date().toISOString().slice(0, 10);
        const caption = figureCaption(model.manifest, {
          queryGenes: queryGenes.map((g) => g.source + '@' + g.name),
          params,
          url,
          version: GCV_VERSION,
          date,
        });
        this.manifest = model.manifest;
        this.trackOptions = model.trackOptions;
        this.familyOptions = model.familyOptions;
        this.colouring = model.colouring;
        this.hint = DEFAULT_HINT;
        // the callout says what the overflow note does
        this.notes = model.notes.filter((n) => n !== model.colouring.note);
        this.loading = model.loading;
        this.svg = GCV.visualization.drawMicroFigure(
          {
            ...model.figure,
            caption,
            metadata: {
              url,
              parameters: params,
              search,
              version: GCV_VERSION,
              date,
            },
          },
          document,
          measureText,
        );
        this._cd.detectChanges();
        this.preview?.nativeElement.replaceChildren(this.svg);
        this._size();
        this.rendered.next({
          fig: drawnFor,
          cluster: this.clusterID,
          manifest: model.manifest,
          notes: model.notes,
          caption,
          loading: model.loading,
        });
      });
  }

  ngOnDestroy(): void {
    this._destroy.next();
    this._destroy.complete();
    this.rendered.complete();
    this.closed.emit();
  }

  // the spec

  update(change: Partial<FigureSpec>): void {
    const spec: FigureSpec = { ...this.spec, ...change };
    delete (spec as ParsedFigureSpec).rejected;
    Object.keys(spec).forEach((k) => {
      if (spec[k] === undefined) delete spec[k];
    });
    this._paramsService.updateFigure(spec);
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value.trim();
  }

  setNumber(key: 'top' | 'w' | 'font' | 'glyph', event: Event): void {
    const value = this.value(event);
    this.update({ [key]: value === '' ? undefined : Number(value) });
  }

  setList(key: 'genus', event: Event): void {
    const items = this.value(event)
      .split(/[,+]/)
      .map((i) => i.trim())
      .filter((i) => i !== '');
    this.update({ [key]: items.length > 0 ? items : undefined });
  }

  // the tracks

  chosenTracks(): number {
    return this.trackOptions.filter((o) => o.chosen).length;
  }

  // ticking a track names every ticked track, which replaces top and genus
  setTrack(option: TrackOption, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const tracks = this.trackOptions
      .filter((o) => (o === option ? checked : o.chosen))
      .map((o) => o.gene);
    this.update({ tracks: tracks.length > 0 ? tracks : undefined });
  }

  // the families

  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  // A family colored or not, by the families chosen as IDs: one colored
  // goes first, so it is colored even past the palette's capacity, at the
  // cost of the last chosen.
  setFamily(family: string, colour: boolean): void {
    const rest = (this.colouring?.chosen ?? []).filter((f) => f !== family);
    const chosen = colour ? [family, ...rest] : rest;
    if (chosen.length > 0) this.update({ colour: chosen });
  }

  // a swatch as the figure draws the family: its color, under its pattern
  swatch(option: FamilyOption): string {
    const fill = option.encoding?.fill ?? NEUTRAL;
    const pattern = option.encoding?.pattern;
    if (pattern === undefined) return fill;
    return pattern.kind === 'stripes'
      ? `repeating-linear-gradient(45deg, ${pattern.ink} 0 1.5px, ${fill} 1.5px 4px)`
      : `radial-gradient(${pattern.ink} 28%, transparent 32%) 0 0 / 4px 4px, ${fill}`;
  }

  private _geneAt(event: Event): Element | null {
    return (event.target as Element).closest?.('[data-gene]') ?? null;
  }

  clickGene(event: MouseEvent): void {
    const gene = this._geneAt(event);
    const style = gene?.getAttribute('data-style');
    if (style === 'colour' || style === 'neutral') {
      this.setFamily(gene.getAttribute('data-family'), style === 'neutral');
    }
  }

  // outlines the family of the gene under the pointer, and says what a click
  // on it does
  hoverGene(event: MouseEvent | undefined): void {
    const preview = this.preview?.nativeElement;
    preview
      ?.querySelectorAll('.figure-hovered')
      .forEach((g) => g.classList.remove('figure-hovered'));
    const gene = event === undefined ? null : this._geneAt(event);
    if (gene === null) {
      this.hint = DEFAULT_HINT;
      return;
    }
    const family = gene.getAttribute('data-family');
    const name = gene.getAttribute('data-gene');
    const style = gene.getAttribute('data-style');
    const option = this.familyOptions.find((o) => o.family === family);
    if (style === 'colour' || style === 'neutral') {
      preview
        .querySelectorAll(`[data-family="${CSS.escape(family)}"]`)
        .forEach((g) => g.classList.add('figure-hovered'));
    }
    this.hint =
      style === 'colour'
        ? `${name}: family ${family}, ${option?.genes} genes in the figure. Click to stop coloring it.`
        : style === 'neutral'
          ? `${name}: family ${family}, ${option?.genes} genes in the figure, grey. Click to color it.`
          : style === 'hollow'
            ? `${name}: the only gene of family ${family} in the figure, so it has no color to share; emphasise it under Marks instead.`
            : `${name} has no family; emphasise it under Marks instead.`;
  }

  orderChoice(): 'view' | 'score' | 'genus' {
    const order = this.spec.order;
    return order === undefined || order === 'view'
      ? 'view'
      : order === 'score'
        ? 'score'
        : 'genus';
  }

  // the genera to order by: the spec's, or else the genera kept, as shown
  orderGenera(): string[] {
    const order = this.spec.order;
    if (order !== undefined && order !== 'view' && order !== 'score') {
      return order.genera;
    }
    return (
      this.spec.genus ??
      Array.from(
        new Set(this.trackOptions.filter((o) => o.chosen).map((o) => o.genus)),
      )
    );
  }

  setOrder(event: Event): void {
    const choice = this.value(event);
    const genera = this.orderGenera();
    this.update({
      order:
        choice === 'score'
          ? 'score'
          : choice === 'genus' && genera.length > 0
            ? { genera }
            : undefined,
    });
  }

  setOrderGenera(event: Event): void {
    const genera = this.value(event)
      .split(/[,+]/)
      .map((g) => g.trim())
      .filter((g) => g !== '');
    this.update({ order: genera.length > 0 ? { genera } : undefined });
  }

  mergeChoice(): 'none' | 'both' | 'pairs' {
    const merge = this.spec.merge;
    return merge === 'both'
      ? 'both'
      : merge !== undefined || this.choosingPairs
        ? 'pairs'
        : 'none';
  }

  setMerge(event: Event): void {
    const choice = this.value(event);
    this.choosingPairs = choice === 'pairs';
    this.mergeErrors = [];
    this.update({ merge: choice === 'both' ? 'both' : undefined });
  }

  mergeLines(): string {
    const merge = this.spec.merge;
    return Array.isArray(merge)
      ? merge.map(([a, b]) => `${a} / ${b}`).join('\n')
      : '';
  }

  setMergePairs(event: Event): void {
    const errors: string[] = [];
    const pairs = (event.target as HTMLTextAreaElement).value
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '')
      .flatMap((line): [string, string][] => {
        const genes = line.split('/').map((g) => g.trim());
        if (genes.length === 2 && genes.every((g) => g !== '')) {
          return [genes as [string, string]];
        }
        errors.push(`Couldn't read “${line}”.`);
        return [];
      });
    this.mergeErrors = errors;
    this.choosingPairs = true;
    this.update({ merge: pairs.length > 0 ? pairs : undefined });
  }

  setCrop(end: 0 | 1, event: Event): void {
    const crop: [string, string] = [...(this.spec.crop ?? ['', ''])] as [
      string,
      string,
    ];
    crop[end] = this.value(event);
    this.update({ crop: crop.every((g) => g !== '') ? crop : undefined });
  }

  // the marks

  setEmphasis(event: Event): void {
    const genes = this.value(event)
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g !== '');
    this.update({ em: genes.length > 0 ? genes : undefined });
  }

  // a kind of mark as its field shows it, one per line
  markLines(kind: 'name' | 'span' | 'pos'): string {
    const label = (text?: string) => (text !== undefined ? ` = ${text}` : '');
    switch (kind) {
      case 'name':
        return (this.spec.name ?? [])
          .map((n) => `${n.gene}${label(n.text)}`)
          .join('\n');
      case 'span':
        return (this.spec.span ?? [])
          .map((sp) => `${sp.from} ~ ${sp.to}${label(sp.text)}`)
          .join('\n');
      case 'pos':
        return (this.spec.pos ?? [])
          .map((p) => `${p.chromosome}:${p.position}${label(p.text)}`)
          .join('\n');
    }
  }

  setMarks(kind: 'name' | 'span' | 'pos', event: Event): void {
    const errors: string[] = [];
    const lines = (event.target as HTMLTextAreaElement).value
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
    // 'head = text', the text optional
    const split = (line: string) => {
      const i = line.indexOf('=');
      return i === -1
        ? { head: line, text: undefined }
        : {
            head: line.slice(0, i).trim(),
            text: line.slice(i + 1).trim() || undefined,
          };
    };
    const marks = lines.flatMap((line): object[] => {
      const { head, text } = split(line);
      if (kind === 'name') {
        if (head !== '' && text !== undefined) return [{ gene: head, text }];
      } else if (kind === 'span') {
        const ends = head.split('~').map((g) => g.trim());
        if (ends.length === 2 && ends.every((g) => g !== '')) {
          return [{ from: ends[0], to: ends[1], ...(text ? { text } : {}) }];
        }
      } else {
        const m = head.match(/^(.+):(\d+)$/);
        if (m !== null && Number(m[2]) >= 1) {
          return [
            {
              chromosome: m[1],
              position: Number(m[2]),
              ...(text ? { text } : {}),
            },
          ];
        }
      }
      errors.push(`Couldn't read “${line}”.`);
      return [];
    });
    this.markErrors = errors;
    this.update({ [kind]: marks.length > 0 ? marks : undefined });
  }

  setFlag(key: 'famlabels' | 'legend' | 'names' | 'cap', event: Event): void {
    this.update({ [key]: (event.target as HTMLInputElement).checked });
  }

  setDpi(event: Event): void {
    const dpi = Number(this.value(event));
    const [min, max] = PNG_DPI_LIMITS;
    this.dpi =
      Number.isInteger(dpi) && dpi >= min && dpi <= max ? dpi : PNG_DPI;
    (event.target as HTMLInputElement).value = String(this.dpi);
  }

  // the split between the figure and its settings

  // each pane keeps its padding and divides the rest by its share
  startResize(event: PointerEvent): void {
    const height = (e: HTMLElement) => e.getBoundingClientRect().height;
    const padding = (e: HTMLElement) => {
      const style = getComputedStyle(e);
      return parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    };
    const [preview, form] = [this.preview, this.form].map(
      (r) => r.nativeElement,
    );
    this.resizing = {
      y: event.clientY,
      preview: height(preview),
      padding: padding(preview),
      shared: height(preview) + height(form) - padding(preview) - padding(form),
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  resize(event: PointerEvent): void {
    if (this.resizing === undefined) return;
    const { y, preview, padding, shared } = this.resizing;
    this._setShare((preview + event.clientY - y - padding) / shared);
  }

  resizeByKey(event: KeyboardEvent): void {
    const step = { ArrowUp: -0.05, ArrowDown: 0.05 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    this._setShare(this.previewShare + step);
  }

  private _setShare(share: number): void {
    this.previewShare = Math.min(0.85, Math.max(0.15, share));
  }

  // zoom

  // The figure's size: as large as fits the preview, in its proportions,
  // times the zoom, so a zoom keeps its meaning as the panel resizes.
  private _size(): void {
    if (this.svg === undefined) return;
    const [, , width, height] = this.svg
      .getAttribute('viewBox')
      .split(' ')
      .map(Number);
    this.svg.style.width = `calc(min(100cqw, 100cqh * ${width / height}) * ${this.zoom})`;
    this.svg.style.height = 'auto';
  }

  // zooms about a point of the preview, by default its middle, keeping the
  // figure's point under it in place
  zoomBy(factor: number, at?: { x: number; y: number }): void {
    const zoom = Math.min(
      this.zoomLimits[1],
      Math.max(this.zoomLimits[0], this.zoom * factor),
    );
    const preview = this.preview?.nativeElement;
    if (zoom === this.zoom || preview === undefined || this.svg === undefined) {
      return;
    }
    const box = preview.getBoundingClientRect();
    const point = at ?? {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    };
    const before = this.svg.getBoundingClientRect();
    const fx = (point.x - before.left) / before.width;
    const fy = (point.y - before.top) / before.height;
    this.zoom = zoom;
    // scrolling needs the overflow the zoomed class allows
    preview.classList.toggle('zoomed', zoom > 1);
    this._size();
    const after = this.svg.getBoundingClientRect();
    preview.scrollLeft += after.left + fx * after.width - point.x;
    preview.scrollTop += after.top + fy * after.height - point.y;
  }

  // fitted, the figure doesn't overflow, so the preview scrolls back too
  fit(): void {
    this.zoom = 1;
    this._size();
  }

  zoomByWheel(event: WheelEvent): void {
    event.preventDefault();
    // lines and pages as pixels, so every wheel zooms at one rate
    const pixels =
      event.deltaY *
      [1, 16, this.preview.nativeElement.clientHeight][event.deltaMode];
    this.zoomBy(Math.exp(-pixels * 0.002), {
      x: event.clientX,
      y: event.clientY,
    });
  }

  zoomByKey(event: KeyboardEvent): void {
    const keys: Record<string, () => void> = {
      '+': () => this.zoomBy(ZOOM_STEP),
      '=': () => this.zoomBy(ZOOM_STEP),
      '-': () => this.zoomBy(1 / ZOOM_STEP),
      '0': () => this.fit(),
    };
    const action = keys[event.key];
    if (action === undefined || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    action();
  }

  // A drag pans a zoomed figure once it moves a few pixels; a shorter one
  // stays a click, which colors a gene's family. A pan captures the pointer,
  // so the click that ends it lands on the preview, not on a gene.
  startPan(event: PointerEvent): void {
    if (this.zoom === 1 || event.button !== 0) return;
    const preview = this.preview.nativeElement;
    this.panning = {
      x: event.clientX,
      y: event.clientY,
      left: preview.scrollLeft,
      top: preview.scrollTop,
      id: event.pointerId,
      moved: false,
    };
  }

  pan(event: PointerEvent): void {
    const panning = this.panning;
    if (panning === undefined || event.pointerId !== panning.id) return;
    const [dx, dy] = [event.clientX - panning.x, event.clientY - panning.y];
    const preview = this.preview.nativeElement;
    if (!panning.moved) {
      if (Math.hypot(dx, dy) < PAN_THRESHOLD) return;
      panning.moved = true;
      preview.setPointerCapture(event.pointerId);
    }
    preview.scrollLeft = panning.left - dx;
    preview.scrollTop = panning.top - dy;
  }

  endPan(): void {
    this.panning = undefined;
  }

  // downloads

  // the figure's SVG as a file holds it; undefined while there is none
  svgText(): string | undefined {
    if (this.svg === undefined) return undefined;
    return new XMLSerializer().serializeToString(this._exported());
  }

  downloadSvg(): { name: string; bytes: number } | undefined {
    if (this.svg === undefined) return undefined;
    return saveFile(
      'micro-synteny-figure-',
      this.svgText(),
      'image/svg+xml',
      'svg',
    );
  }

  async downloadPng(
    dpi = PNG_DPI,
  ): Promise<{ name: string; bytes: number } | undefined> {
    if (this.svg === undefined) return undefined;
    const svg = this._exported();
    const xml = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      const [, , width, height] = svg
        .getAttribute('viewBox')
        .split(' ')
        .map(Number);
      // the viewBox is in px at 96 per inch
      const scale = dpi / 96;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas
        .getContext('2d')
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      return saveFile('micro-synteny-figure-', blob, 'image/png', 'png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // the figure as drawn, without the preview's sizing or hover
  private _exported(): SVGSVGElement {
    const svg = this.svg.cloneNode(true) as SVGSVGElement;
    svg.removeAttribute('style');
    svg
      .querySelectorAll('.figure-hovered')
      .forEach((g) => g.classList.remove('figure-hovered'));
    svg
      .querySelectorAll('[class=""]')
      .forEach((g) => g.removeAttribute('class'));
    return svg;
  }
}
