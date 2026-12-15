import GeoJSONVT from './index.js';
import {POINT, LINE, POLYGON} from './feature.js';

export const GeoJsonFeatureType = {Points: POINT, Lines: LINE, Polygons: POLYGON};

// Keep the 2GIS factory and polygon nesting. Round only when projecting into a tile.
/** @param {import('geojson').GeoJSON} data @param {import('./index.js').Options} [options] */
export default function geojsonvt(data, options) {
    return new GeoJSONVT(data, {preservePrecision: true, ...options, groupPolygons: true});
}
