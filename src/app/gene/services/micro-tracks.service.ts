// Angular
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, from, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
// store
import { Store } from '@ngrx/store';
import * as fromRoot from '@gcv/store/reducers';
import * as fromMicroTracks from '@gcv/gene/store/selectors/micro-tracks/';
// app
import { Track } from '@gcv/gene/models';
import { QueryParams } from '@gcv/gene/models/params';
import { AlignmentMixin, ClusterMixin } from '@gcv/gene/models/mixins';
import { AppConfig, ConfigError, GET, POST, GRPC } from '@gcv/core/models';
import { HttpService } from '@gcv/core/services/http.service';
import { grpcTrackToModel } from './shims';
// api
import {
  MicroSyntenySearchReply,
  MicroSyntenySearchRequest,
  MicroSyntenySearchPromiseClient,
} from 'legumeinfo-microservices/dist/microsyntenysearch_service/v1';

@Injectable()
export class MicroTracksService extends HttpService {
  private _appConfig = inject(AppConfig);
  private _http: HttpClient;
  private _store = inject<Store<fromRoot.State>>(Store);

  constructor() {
    const _http = inject(HttpClient);

    super(_http);

    this._http = _http;
  }

  microTracksSearch(
    families: string[],
    params: QueryParams,
    serverID: string,
  ): Observable<Track[]> {
    const request = this._appConfig.getServerRequest(serverID, 'microSearch');
    if (request.type === GET || request.type === POST) {
      const body = {
        intermediate: String(params.intermediate),
        matched: String(params.matched),
        query: families,
      };
      return this._makeHttpRequest<{ tracks: Track[] }>(request, body).pipe(
        map(({ tracks }) => tracks),
        catchError((error) => throwError(error)),
      );
    } else if (request.type === GRPC) {
      const client = new MicroSyntenySearchPromiseClient(request.url);
      const grpcRequest = new MicroSyntenySearchRequest();
      grpcRequest.setQueryList(families);
      grpcRequest.setMatched(params.matched);
      grpcRequest.setIntermediate(params.intermediate);
      const clientRequest = client.search(grpcRequest, {});
      return from(clientRequest).pipe(
        map((result: MicroSyntenySearchReply) => {
          const tracks = result
            .getTracksList()
            .map((t) => grpcTrackToModel(t.getTrack(), t.getName(), serverID));
          return tracks;
        }),
        catchError((error) => throwError(error)),
      );
    }
    const error = new ConfigError(
      "Unsupported request type '" + request.type + "'",
    );
    return throwError(error);
  }

  getSelectedTracks(): Observable<Track[]> {
    return this._store.select(fromMicroTracks.getSelectedMicroTracks);
  }

  getClusterTabs(): Observable<ReadonlyMap<number, string | undefined>> {
    return this._store.select(fromMicroTracks.selectClusterTabs);
  }

  // returns all the aligned micro-tracks (selected and search result) belonging
  // to the given cluster
  getCluster(
    id: number,
  ): Observable<(Track & ClusterMixin & AlignmentMixin)[]> {
    return this._store.select(fromMicroTracks.getAlignedMicroTrackCluster(id));
  }

  getSelectedClusterTracks(
    id: number,
  ): Observable<(Track & ClusterMixin & AlignmentMixin)[]> {
    return this._store.select(
      fromMicroTracks.getSelectedMicroTracksForCluster(id),
    );
  }

  // the clusters' consensuses and their aligned query tracks
  getQueryAlignment(): Observable<{
    consensuses: string[][];
    tracks: (Track & ClusterMixin & AlignmentMixin)[];
  }> {
    return this._store.select(
      fromMicroTracks.getClusteredAndAlignedSelectedMicroTracks,
    );
  }

  getAllTracks(): Observable<(Track & ClusterMixin & AlignmentMixin)[]> {
    return this._store.select(
      fromMicroTracks.getAllClusteredAndAlignedMicroTracks,
    );
  }
}
