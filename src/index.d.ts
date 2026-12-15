// Public types for geojson-vt

import type {GeoJSON} from 'geojson';

// Constructor input: every field is optional and falls back to its default. The resolved set of
// options, with defaults filled in, is what `GeoJSONVT.options` exposes.
export interface Options {
    dimensions?: number;
    generateIndex?: boolean;
    cuts?: boolean;
    preservePrecision?: boolean;
    groupPolygons?: boolean;
    maxZoom?: number;
    indexMaxZoom?: number;
    indexMaxPoints?: number;
    tolerance?: number;
    extent?: number;
    buffer?: number;
    lineMetrics?: boolean;
    promoteId?: string | null;
    generateId?: boolean;
    debug?: 0 | 1 | 2;
}

export interface TileCoord { z: number; x: number; y: number; }

// Legacy nested envelope returned by getTile(). Coords are extent-scaled ints
// in tile space. `tags` (not `properties`) matches Supercluster and gl-js's
// geojson_rt.ts for cross-library envelope consistency.
export type Position = [number, number, ...(number | undefined)[]];
export type LegacyFeature = {
    index?: number;
    id?: number | string;
    tags: Record<string, unknown> | null;
} & ({
    type: 1;
    geometry: Position[];
} | {
    type: 2 | 3;
    geometry: Position[][] | Position[][][];
});

export interface LegacyTile {
    transformed?: boolean;
    features: LegacyFeature[];
}

// Zero-copy view of the tile as stored: flat [x, y, x, y, …] typed arrays, one per ring. Point features
// come in two shapes — a lone point keeps its coords inline (type 4), a multi-point gets one array.
export type RawFeature = {
    index?: number;
    id?: number | string;
    tags: Record<string, unknown> | null | undefined;
} & ({
    type: 4;
    x: number;
    y: number;
} | {
    type: 1;
    geometry: Int16Array | Int32Array | Float32Array | Float64Array;
} | {
    type: 2 | 3;
    geometry: (Int16Array | Int32Array | Float32Array | Float64Array)[];
});

export interface RawTile {
    readonly features: readonly RawFeature[];
}

export default class GeoJSONVT {
    constructor(data: GeoJSON, options?: Options);
    options: Readonly<Required<Options>>;
    tileCoords: TileCoord[];
    getTile(z: number | string, x: number | string, y: number | string): LegacyTile | null;
    getTileRaw(z: number | string, x: number | string, y: number | string): RawTile | null;
}
