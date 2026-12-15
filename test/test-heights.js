import {readFileSync} from 'node:fs';
import geojsonvt from '@2gis/geojson-vt';
import assert from 'node:assert/strict';
import test from 'node:test';
import GeoJSONVT from '../src/index.js';

const options = {maxZoom: 17, indexMaxZoom: 0, buffer: 0, preservePrecision: true};

test('independent 2D, 3D and 4D indexes keep the same heights across a tile boundary', () => {
    const data = {type: 'LineString', coordinates: [[-45, 10, 10, 100], [45, 10, 30, 200]]};
    const indexes = [2, 3, 4].map(dimensions => new GeoJSONVT(data, {...options, dimensions}));

    for (const x of [0, 1, 0]) {
        for (const [i, index] of indexes.entries()) {
            const line = index.getTile(1, x, 0).features[0].geometry[0];
            const cut = line[x === 0 ? 1 : 0];
            assert.deepEqual(cut, [x === 0 ? 4096 : 0, 3867, 20, 150].slice(0, 2 + i));
        }
    }
});

test('coincident points keep their individual heights', () => {
    const data = {type: 'MultiPoint', coordinates: [[0, 0, -1.5, 200], [0, 0, 7, 208.5]]};
    const index = new GeoJSONVT(data, {...options, dimensions: 4});
    assert.deepEqual(index.getTile(0, 0, 0).features[0].geometry,
        [[2048, 2048, -1.5, 200], [2048, 2048, 7, 208.5]]);
});

test('a polygon clipped on either side of the meridian retains both interpolated heights', () => {
    const data = {type: 'Polygon', coordinates: [[
        [-45, 10, -2, 90], [45, 10, 4, 100], [45, 30, 10, 120],
        [-45, 30, 20, 130], [-45, 10, -2, 90]
    ]]};
    const index = new GeoJSONVT(data, {...options, dimensions: 4});
    for (const x of [0, 1]) {
        const ring = index.getTile(1, x, 0).features[0].geometry[0];
        assert.deepEqual(ring[0], ring[ring.length - 1]);
        const cuts = ring.slice(0, -1).filter(p => p[0] === (x === 0 ? 4096 : 0));
        assert.deepEqual(cuts.map(p => p.slice(2)).sort((a, b) => a[0] - b[0]), [[1, 95], [15, 125]]);
    }
});


function fixture(name) {
    return JSON.parse(readFileSync(new URL(`./fixtures/${  name  }.json`, import.meta.url)));
}

function addHeights(coords, i = 0) {
    if (Array.isArray(coords[0])) coords.forEach(addHeights);
    else coords.push((i + 1) * 10);
}

// Ring starts can move after clipping. Compare each ring's vertices independently,
// retaining duplicates and allowing for floating-point noise in interpolated heights.
function normalize(features) {
    return features.map(({id, type, tags, geometry}) => {
        const points = ring => ring.map(([x, y, h]) => [x || 0, y || 0, Math.round(h * 1e8)]).sort();
        if (type === 1) return {id, type, tags, geometry: points(geometry)};
        return {id, type, tags, geometry: type === 3 ?
            geometry.map(polygon => polygon.map(points)) : geometry.map(points)};
    });
}

for (const [name, indexMaxZoom, indexMaxPoints] of [['us-states', 7, 200], ['dateline', 0, 10000]]) {
    test(`retains the original 3D vertices for ${  name}`, () => {
        const data = fixture(name);
        for (const f of data.features) addHeights(f.geometry.coordinates);
        const expected = fixture(`${name  }-tiles-3d`);
        const index = geojsonvt(data, {dimensions: 3, indexMaxZoom, indexMaxPoints});
        assert.equal(index.tileCoords.length, Object.keys(expected).length);
        for (const {z, x, y} of index.tileCoords) {
            const key = `z${  z  }-${  x  }-${  y}`;
            assert.deepEqual(normalize(index.getTile(z, x, y).features), normalize(expected[key]), key);
        }
    });
}
