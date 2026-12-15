import test from 'node:test';
import assert from 'node:assert/strict';
import geojsonvt, {GeoJsonFeatureType} from '@2gis/geojson-vt';

const feature = (geometry, id = 'road') => ({type: 'Feature', geometry, id, properties: {name: 'A'}});
const line = {type: 'LineString', coordinates: [[-45, 10, 10, 100], [45, 10, 30, 200]]};
const opts = {indexMaxZoom: 0, buffer: 0, generateIndex: true};

test('source indexes survive clipping, metrics, collections, empty features and promoteId', () => {
    const data = {type: 'FeatureCollection', features: [
        feature(null),
        feature({type: 'GeometryCollection', geometries: [line, {type: 'Point', coordinates: [-20, 30]}]})
    ]};
    const index = geojsonvt(data, {...opts, promoteId: 'name', lineMetrics: true});
    for (const x of [0, 1, 0]) {
        const {features} = index.getTile(1, x, 0);
        assert.equal(features.length, x ? 1 : 2);
        for (const f of features) {
            assert.equal(f.index, 1);
            assert.equal(f.id, 'A');
        }
        assert.equal(features[0].tags.mapbox_clip_start, x / 2);
    }
});

test('cuts flag follows the extra coordinates and stays off points', () => {
    for (const dimensions of [2, 3, 4]) {
        const geometry = {type: 'GeometryCollection', geometries: [
            line, {type: 'Point', coordinates: [-45, 10, 10, 100]}
        ]};
        const index = geojsonvt(geometry, {...opts, dimensions, cuts: true});
        const [road, point] = index.getTile(1, 0, 0).features;
        assert.equal(road.index, 0);
        assert.equal(road.type, GeoJsonFeatureType.Lines);
        const start = [3072, 3867, 10, 100].slice(0, dimensions);
        assert.deepEqual(point.geometry, [start]);
        assert.deepEqual(road.geometry[0], [
            [...start, 1], [...[4096, 3867, 20, 150].slice(0, dimensions), 0]
        ]);
    }
});

test('MultiPolygon keeps holes with their own outer rings', () => {
    const ring = (x, w) => [[x, 0], [x + w, 0], [x + w, w], [x, w], [x, 0]];
    const hole = ring(-38, 5).map(([x, y]) => [x, y + 2]);
    const data = feature({type: 'MultiPolygon', coordinates: [[ring(-40, 20), hole], [ring(20, 20)]]});
    const index = geojsonvt(data, opts);
    const tile = index.getTile(0, 0, 0);
    assert.equal(tile.features.length, 1);
    const [f] = tile.features;
    assert.equal(f.index, 0);
    assert.equal(f.id, 'road');
    assert.deepEqual(f.geometry.map(polygon => polygon.length), [2, 1]);
    assert.deepEqual(index.getTile(1, 0, 0).features[0].geometry.map(p => p.length), [2]);
    assert.deepEqual(index.getTile(1, 1, 0).features[0].geometry.map(p => p.length), [1]);
});

test('wrapping preserves ids, indexes and fractional heights on both sides of the dateline', () => {
    const data = {type: 'FeatureCollection', features: [
        feature(null),
        feature({type: 'LineString', coordinates: [[179, 10, -3.5], [181, 10, 8]]})
    ]};
    const index = geojsonvt(data, {...opts, dimensions: 3, cuts: true});
    for (const x of [0, 1]) {
        const [f] = index.getTile(1, x, 0).features;
        assert.equal(f.index, 1);
        assert.equal(f.id, 'road');
        const cut = f.geometry[0].find(p => p[3] === 0);
        assert.ok(Math.abs(cut[2] - 2.25) < 1e-9);
    }
});

test('rejects invalid strides', () => {
    for (const dimensions of [-1, 0, 1, 2.5, Infinity]) {
        assert.throws(() => geojsonvt(line, {dimensions}), /dimensions/);
    }
});

test('rounds only after clipping at the equator', () => {
    const data = {type: 'Polygon', coordinates: [[
        [-0.0002, 0], [-0.0005, -0.0003], [-0.0008, 0], [-0.0005, 0.0003], [-0.0002, 0]
    ]]};
    for (const [maxZoom, extent, z, left, middle, right, depth] of [
        [17, 4096, 16, 3499, 3723, 3947, 224],
        [17, 6400, 16, 5468, 5817, 6167, 350],
        [17, 8192, 16, 6999, 7446, 7894, 447],
        [15, 4096, 14, 3947, 4003, 4059, 56],
        [17.5, 4096, 16, 3499, 3723, 3947, 224],
        [20, 4096, 16, 3499, 3723, 3947, 224]
    ]) {
        const index = geojsonvt(data, {maxZoom, extent, indexMaxZoom: 0, buffer: 1});
        const half = 2 ** (z - 1);
        const ring = y => index.getTile(z, half - 1, y).features[0].geometry[0][0];
        assert.deepEqual(ring(half), [[right, 0], [middle, depth], [left, 0],
            [left + 1, -1], [right - 1, -1], [right, 0]]);
        assert.deepEqual(ring(half - 1), [[right, extent], [right - 1, extent + 1],
            [left + 1, extent + 1], [left, extent], [middle, extent - depth], [right, extent]]);
    }
});

test('keeps a collapsed hole in its polygon at full resolution', () => {
    const shell = [[-10, 0], [10, 0], [0, 60], [-10, 0]];
    const hole = [[0, 30], [0, 30], [0, 30], [0, 30]];
    for (const preservePrecision of [true, false]) {
        const index = geojsonvt({type: 'Polygon', coordinates: [shell, hole]}, {maxZoom: 1, preservePrecision});
        const shape = (z, x, y) => index.getTile(z, x, y).features[0].geometry.map(p => p.length);
        assert.deepEqual(shape(0, 0, 0), [1]); // the hole is too small at this zoom
        assert.deepEqual(shape(1, 0, 0), [2]);
        assert.deepEqual(shape(1, 1, 0), [2]);
    }
});

test('missing components stay undefined, including a missing absolute height', () => {
    const index = geojsonvt({type: 'MultiPoint', coordinates: [[0, 0], [0, 0, -8]]}, {dimensions: 4});
    assert.deepEqual(index.getTile(0, 0, 0).features[0].geometry,
        [[2048, 2048, undefined, undefined], [2048, 2048, -8, undefined]]);
});
