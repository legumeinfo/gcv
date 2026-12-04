// Angular
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
// app
import {
  AppConfig,
  ConfigError,
  Brand,
  isBrand,
  Communication,
  isCommunication,
  Dashboard,
  isDashboard,
  DefaultParameters,
  isDefaultParameters,
  MacroLegend,
  isMacroLegend,
  Miscellaneous,
  isMiscellaneous,
  Server,
  isServer,
} from '@gcv/core/models';
import { objectMergeDeep } from '@gcv/core/utils';

const defaultConfig = {
  brand: {
    shortTitle: 'Genome Context Viewer',
    hide: true,
  },
  communication: {},
  dashboard: {
    gcvScreenshot: {
      img: '/config/img/instructions-gcv.png',
    },
    trackScreenshot: {
      img: '/config/img/instructions-track.png',
    },
    microsyntenyScreenshot: {
      img: '/config/img/instructions-microsynteny.png',
    },
    dotplotsScreenshot: {
      img: '/config/img/instructions-dotplots.png',
    },
    macrosyntenyScreenshot: {
      img: '/config/img/instructions-macrosynteny.png',
    },
    examples: [],
  },
  macroLegend: {
    format: '{GENUS} {SPECIES}',
  },
  defaultParameters: {
    gene: {
      macroSynteny: {
        matched: 20,
        intermediate: 10,
        mask: 10,
        minChromosomeGenes: 1,
        minChromosomeLength: 100000,
      },
      macroSyntenyOrder: 'distance',
      microSynteny: {
        neighbors: 10,
        matched: 4,
        intermediate: 5,
      },
      microSyntenyAlignment: {
        algorithm: 'repeat',
        match: 10,
        mismatch: -1,
        gap: -1,
        score: 30,
        threshold: 25,
      },
      microSyntenyClustering: {
        linkage: 'average',
        cthreshold: 20,
      },
      microSyntenyOrder: 'distance',
    },
  },
  miscellaneous: {},
};

@Injectable()
export class AppConfigService extends AppConfig {
  private http = inject(HttpClient);

  public load(): Promise<any> {
    return this.http
      .get<AppConfig>('config/config.json')
      .toPromise()
      .then((config) => {
        // parse and save configurations
        this.brand = this._parseBrand(config);
        this.communication = this._parseCommunication(config);
        this.dashboard = this._parseDashboard(config);
        this.defaultParameters = this._parseDefaultParameters(config);
        this.macroLegend = this._parseMacroLegend(config);
        this.miscellaneous = this._parseMiscellaneous(config);
        this.servers = this._parseServers(config);
        // recursively freeze all configurations
        this._freezeObject(this.brand);
        this._freezeObject(this.communication);
        this._freezeObject(this.dashboard);
        this._freezeObject(this.defaultParameters);
        this._freezeObject(this.miscellaneous);
        this._freezeObject(this.servers);
        Object.freeze(this);
      });
  }

  // helpers

  private _parseError(entry: string): void {
    throw new ConfigError(`Config "${entry}" entry is invalid`);
  }

  // parsers

  private _parseBrand(config: AppConfig): Brand {
    const brand = objectMergeDeep(
      {},
      defaultConfig.brand || {},
      config.brand || {},
    );
    if (!isBrand(brand)) {
      this._parseError('brand');
    }
    const { favicon, url, img, name, shortTitle, slogan, hide } = brand;
    return {
      favicon,
      url,
      img,
      name,
      shortTitle: shortTitle.trim() || defaultConfig.brand.shortTitle,
      slogan,
      hide,
    };
  }

  private _parseCommunication(config: AppConfig): Communication {
    const communication = objectMergeDeep(
      {},
      defaultConfig.communication || {},
      config.communication || {},
    );
    if (!isCommunication(communication)) {
      this._parseError('communication');
    }
    const { communicate, channel } = communication;
    return { communicate, channel } as Communication;
  }

  private _parseDashboard(config: AppConfig): Dashboard {
    // TODO: merged defaults are computed but not yet applied (see the TODO
    // below); kept for the pending fix, hence the underscore.
    const _dashboard = objectMergeDeep(
      {},
      defaultConfig.dashboard || {},
      config.dashboard || {},
    );
    if (!isDashboard(config.dashboard)) {
      this._parseError('dashboard');
    }
    const {
      gcvScreenshot,
      trackScreenshot,
      microsyntenyScreenshot,
      dotplotsScreenshot,
      macrosyntenyScreenshot,
      examples,
    } = config.dashboard;
    // TODO: set defaults
    return {
      gcvScreenshot,
      trackScreenshot,
      microsyntenyScreenshot,
      dotplotsScreenshot,
      macrosyntenyScreenshot,
      examples,
    } as Dashboard;
  }

  private _parseDefaultParameters(config: AppConfig): DefaultParameters {
    const defaultParameters = objectMergeDeep(
      {},
      defaultConfig.defaultParameters || {},
      config.defaultParameters || {},
    );
    if (!isDefaultParameters(defaultParameters)) {
      this._parseError('defaultParameters');
    }
    const { gene } = defaultParameters;
    return { gene } as DefaultParameters;
  }

  private _parseMacroLegend(config: AppConfig): MacroLegend {
    const macroLegend = objectMergeDeep(
      {},
      defaultConfig.macroLegend || {},
      config.macroLegend || {},
    );
    if (!isMacroLegend(macroLegend)) {
      this._parseError('macroLegend');
    }
    const { format, colors } = macroLegend;
    return { format, colors } as MacroLegend;
  }

  private _parseMiscellaneous(config: AppConfig): Miscellaneous {
    const miscellaneous = objectMergeDeep(
      {},
      defaultConfig.miscellaneous || {},
      config.miscellaneous || {},
    );
    if (!isMiscellaneous(miscellaneous)) {
      this._parseError('miscellaneous');
    }
    const { searchHelpText } = miscellaneous;
    return { searchHelpText } as Miscellaneous;
  }

  private _parseServers(config: AppConfig): Server[] {
    if (
      config.servers === undefined ||
      !Array.isArray(config.servers) ||
      !config.servers.every((s) => isServer(s))
    ) {
      this._parseError('servers');
    }
    const servers: Server[] = config.servers.map((s): Server => {
      const {
        id,
        name,
        familyBase,
        genes,
        chromosome,
        microSearch,
        blocks,
        search,
        region,
        geneLinks,
        regionLinks,
        familyTreeLink,
      } = s;
      return {
        id,
        name,
        familyBase,
        genes,
        chromosome,
        microSearch,
        blocks,
        search,
        region,
        geneLinks,
        regionLinks,
        familyTreeLink,
      } as Server;
    });
    return servers;
  }

  private _freezeObject(target): void {
    Object.freeze(target);
    for (const property in target) {
      if (Object.prototype.hasOwnProperty.call(target, property)) {
        const value = target[property];
        if (typeof value === 'object' && value !== null) {
          this._freezeObject(value);
        }
      }
    }
  }
}
