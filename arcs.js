import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { MeshBVH } from 'three-mesh-bvh';

const TAU = Math.PI * 2;
const MAX_ARCS = 64;
const SIDES = ['left', 'right'];
const NEIGHBOR_OFFSETS = [-1, 0, 1];
const SCAN_OFFSETS = [-1, -.5, .5, 1];
const TRIANGLE_EDGES = [[0, 1], [1, 2], [2, 0]];

const REMOVED_IDS = new Set([
  'leftExtension', 'rightExtension', 'leftTempleFollow', 'rightTempleFollow',
  'templeFrontBlend', 'templeEarBlend', 'templeFlatness', 'templeFlatTransition',
  'lowerBottomRound', 'lowerJunctionRound', 'lowerRoundSpread'
]);

const INTEGER_IDS = new Set([
  'count', 'segments', 'rows', 'lowerRows', 'lowerCount', 'templeRibCount',
  'lowerRoundQuality', 'holeQuality', 'holeMax'
]);

const DEFAULTS = {
  unitScale: 1,
  horizontalArcScale: 100,
  thickness: 5,
  outerSmooth: 5,
  wallThickness: 1.2,
  endWall: 4.9,
  cutPosition: 54.5,
  cutAngle: 0,
  cutGap: .5,
  frontRim: 14,
  backRim: 14,
  holeDiameter: 8.25,
  holePitch: 22,
  holeWeb: 3.75,
  holeMargin: 12.75,
  holePhase: 0,
  holeQuality: 12,
  holeMax: 20,
  diagonalA: 34,
  diagonalB: 100,
  bottomHeight: 37,
  frontTilt: 4,
  topHeight: 80,
  lowerGap: 0,
  blendHeight: 32,
  rearHeight: 5,
  leftHeight: 5,
  rightHeight: 5,
  rearWidth: 35,
  templeAngle: 76,
  templeWidth: 14,
  lowerArcSmooth: 100,
  lowerScanTrim: 40,
  count: 6,
  segments: 128,
  rows: 40,
  lowerRows: 14,
  lowerCount: 3,
  templeRoundness: 80,
  leftTempleConvergence: 8,
  rightTempleConvergence: 8,
  templeRibCount: 5,
  templeBottomRound: 14,
  templeFlareWidth: 180,
  templeFlareHeight: 42,
  upperEarLookAbove: 22,
  upperEarTolerance: 2.5,
  scanContinuation: 12,
  rearBottomWidth: 37,
  rearFlare: 5,
  neckArcBend: 4,
  neckArcFollow: 0,
  neckTransition: 20,
  neckLowerExtension: 12,
  neckArcStep: 0,
  neckContourSmooth: 14,
  neckProfileSmooth: 100,
  neckEdgeRound: 18,
  leftSurfaceBend: 0,
  rightSurfaceBend: 0,
  neckSurfaceBend: 0,
  neckTiltX: 0,
  lowerSurfaceBendStart: 20,
  lowerSurfaceBendSoftness: 16,
  lowerEarCornerRound: 16,
  lowerRoundQuality: 2,
  edgeBevel: 1.5,
  neckArc1Y: 1,
  neckArc1Radius: -1.5,
  neckArc1Width: 72,
  neckArc1HorizontalWidth: 100,
  neckArc1TiltX: 0,
  neckArc1Follow: 35,
  neckArc2Z: -2,
  neckArc2Y: -1,
  neckArc2Radius: -5,
  neckArc2Width: 100,
  neckArc2HorizontalWidth: 100,
  neckArc2TiltX: 0,
  neckArc3Z: -1,
  neckArc3Y: -1,
  neckArc3Radius: -3,
  neckArc3Bend: 2,
  neckArc3Width: 145,
  neckArc3HorizontalWidth: 100,
  neckArc3TiltX: 0
};

const DEFAULT_FLAGS = {
  lowerEnabled: true,
  sources: false,
  wireframe: true,
  showHead: false,
  showArcs: true
};

const PARAMETERS = [
  ['horizontalArcScale', 'Горизонтальный масштаб всех дуг', 70, 130, 100, .1, '%', 'horizontalArcParams'],
  ['upperLowerRingShiftY', 'Сдвиг нижнего кольца верхнего элемента по Y', -60, 60, 0, .5, 'мм', 'upperParams'],
  ['upperEarLookAbove', 'Высота опорных сечений над нижним кольцом: 0 — выкл.', 0, 65, 22, .5, 'мм', 'upperParams'],
  ['upperEarTolerance', 'Допуск выступа над профилем черепа', .5, 10, 2.5, .25, 'мм', 'upperParams'],
  ['templeRoundness', 'Округлость контура висков', 0, 100, 80, 1, '%', 'lowerParams'],
  ['leftTempleConvergence', 'Сведение нижней дуги слева', -30, 40, 8, .5, 'мм', 'lowerParams'],
  ['rightTempleConvergence', 'Сведение нижней дуги справа', -30, 40, 8, .5, 'мм', 'lowerParams'],
  ['templeRibCount', 'Количество горизонтальных рёбер виска', 2, 24, 5, 1, '', 'lowerParams'],
  ['templeBottomRound', 'Скругление нижнего контура виска', 0, 35, 14, .5, 'мм', 'lowerParams'],
  ['templeFlareWidth', 'Ширина расширения низа висков: 0 — выкл.', 0, 400, 180, 1, '%', 'lowerParams'],
  ['templeFlareHeight', 'Высота зоны расширения от низа висков', 10, 65, 42, 1, '%', 'lowerParams'],
  ['scanContinuation', 'Длина продолжения профиля', 2, 80, 12, .5, 'мм', 'lowerParams'],
  ['rearBottomWidth', 'Дополнительный угол обхвата шеи', 0, 65, 37, 1, '°', 'lowerParams'],
  ['rearFlare', 'Раскрытие нижней шейной дуги', -35, 35, 5, .5, 'мм', 'lowerParams'],
  ['neckArcBend', 'Общий изгиб шейных дуг в плане', -40, 40, 4, .5, 'мм', 'lowerParams'],
  ['neckArcFollow', 'Общее следование шейных дуг скану', 0, 100, 0, 1, '%', 'lowerParams'],
  ['neckTransition', 'Ширина бокового участка ушного выреза', 3, 45, 20, .5, '°', 'lowerParams'],
  ['neckLowerExtension', 'Дополнительный вынос шеи вниз', 0, 150, 12, .5, 'мм', 'lowerParams'],
  ['neckArcStep', 'Шаг шейных дуг: 0 — автоматически', 0, 50, 0, .5, 'мм', 'lowerParams'],
  ['neckEarCenterSpacing', 'Расстояние между боковыми участками по X', -60, 100, 0, .5, 'мм', 'lowerParams'],
  ['neckEarOutward', 'Выпуклость ушного перехода: минус — внутрь', -30, 25, 0, .25, 'мм', 'lowerParams'],
  ['neckContourSmooth', 'Радиус сглаживания всех шейных дуг', 2, 35, 14, .5, 'мм', 'lowerParams'],
  ['neckProfileSmooth', 'Плавность бокового шейного профиля', 0, 100, 100, 1, '%', 'lowerParams'],
  ['neckEdgeRound', 'Подворот нижнего края шеи', 0, 40, 18, .5, 'мм', 'lowerParams'],
  ['lowerEarCornerRound', 'Скругление контура выреза у шеи', 0, 35, 16, .5, 'мм', 'lowerParams'],
  ['lowerRoundQuality', 'Плотность сетки скруглений', 1, 4, 2, 1, '', 'meshParams'],
  ['leftTempleTwist', 'Поворот нижнего края левого виска', -90, 90, 0, .5, '°', 'lowerParams'],
  ['rightTempleTwist', 'Поворот нижнего края правого виска', -90, 90, 0, .5, '°', 'lowerParams'],
  ['edgeBevel', 'Радиус скругления торца', 0, 4, 1.5, .1, 'мм', 'solidParams']
];

const BEND_PARAMETERS = [
  ['leftSurfaceBend', 'Наклон нижней части левого виска', -45, 45, 0, .5, '°'],
  ['rightSurfaceBend', 'Наклон нижней части правого виска', -45, 45, 0, .5, '°'],
  ['neckSurfaceBend', 'Изгиб шейного элемента внутрь', -75, 75, 0, .5, '°'],
  ['neckTiltX', 'Общий наклон шейных дуг по красной оси X', -60, 60, 0, .5, '°'],
  ['lowerSurfaceBendStart', 'Начало наклона от верхнего края', 0, 80, 20, 1, '%'],
  ['lowerSurfaceBendSoftness', 'Мягкость начала наклона', 0, 50, 16, 1, '%']
];

const ARC_PARAMETERS = [
  ['Spacing', 'Отступ вниз: 0 — общий шаг', 0, 100, 0, .5, 'мм'],
  ['Z', 'Поправка высоты', -80, 80, 0, .5, 'мм'],
  ['X', 'Смещение влево / вправо', -60, 60, 0, .5, 'мм'],
  ['Y', 'Смещение назад / вперёд', -60, 60, 0, .5, 'мм'],
  ['Radius', 'Радиальный отступ', -50, 60, 0, .5, 'мм'],
  ['Bend', 'Изгиб в плоскости дуги', -50, 50, 0, .5, 'мм'],
  ['Width', 'Длина обхвата дуги', 40, 180, 100, 1, '%'],
  ['HorizontalWidth', 'Ширина между концами по горизонтали X', 20, 220, 100, .5, '%'],
  ['TiltX', 'Наклон дуги по красной оси X', -60, 60, 0, .5, '°'],
  ['Follow', 'Повторение скана: -1 — общее', -1, 100, -1, 1, '%']
];

const SCAN_MARKS = {
  '1467-25150302-59c6e2d8': [
    5223,
    [-20.0250678779562, 95.80442715758626, 6.284548461257312],
    [-6.119330430025436, 3.7152168195598563, 74.6908242164593],
    [66.7027181028671, -11.924004970077876, -12.456390245267869]
  ],
  '249ed-dd8f76b8-3f2e2edc': [
    149997,
    [-4.372232255002997, 94.75021208994549, 2.0634300175142326],
    [.026566066008658525, -15.928028592623114, 67.50815885108375],
    [73.55182947723559, .36379153466791087, -9.796624788609652]
  ]
};

const arcId = (index, key) => `neckArc${index}${key}`;
const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
const finitePoint = ({ x, y, z }) =>
  Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
const replaceArray = (array, items) => array.splice(0, array.length, ...items);

function compatibleStep(min, step, fallback) {
  if (!Number.isFinite(step) || step <= 0) return 1;

  const scale = 1e8;
  let a = Math.abs(Math.round(step * scale));
  let b = Math.abs(Math.round((fallback - min) * scale));

  while (b) [a, b] = [b, a % b];

  return a / scale || step;
}

function median(values) {
  if (!values.length) return null;

  const sorted = values.slice().sort((a, b) => a - b);
  const middle = sorted.length >> 1;

  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function signedAngularDistance(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function angularDistance(a, b) {
  return Math.abs(signedAngularDistance(a, b));
}

function registry(tolerance) {
  if (!(tolerance > 0) || !Number.isFinite(tolerance)) {
    throw Error('Некорректный допуск сетки.');
  }

  const points = [];
  const cells = new Map();
  const squared = tolerance * tolerance;
  const key = (x, y, z) => `${x},${y},${z}`;

  function add(point) {
    const x = Math.floor(point.x / tolerance);
    const y = Math.floor(point.y / tolerance);
    const z = Math.floor(point.z / tolerance);

    for (const dx of NEIGHBOR_OFFSETS) {
      for (const dy of NEIGHBOR_OFFSETS) {
        for (const dz of NEIGHBOR_OFFSETS) {
          const cell = cells.get(key(x + dx, y + dy, z + dz));
          if (!cell) continue;

          for (const index of cell) {
            if (points[index].distanceToSquared(point) <= squared) return index;
          }
        }
      }
    }

    const index = points.length;
    const id = key(x, y, z);
    const cell = cells.get(id);
    points.push(point.clone());
    if (cell) cell.push(index);
    else cells.set(id, [index]);

    return index;
  }

  return { points, add };
}

function forEachHullEdge(face, visit) {
  let edge = face.edge;

  do {
    visit(edge);
    edge = edge.next;
  } while (edge !== face.edge);
}

function makeInterpolation(clamp, lerp) {
  function intervals(values, knots, error) {
    const h = [];
    const delta = [];

    for (let i = 0; i < values.length - 1; i++) {
      h[i] = knots ? knots[i + 1] - knots[i] : 1;
      if (!(h[i] > 0)) throw Error(error);
      delta[i] = (values[i + 1] - values[i]) / h[i];
    }

    return { h, delta };
  }

  function endpoint(h0, h1, d0, d1) {
    const slope = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (slope * d0 <= 0) return 0;
    return d0 * d1 < 0 && Math.abs(slope) > 3 * Math.abs(d0)
      ? 3 * d0
      : slope;
  }

  function monotoneSlopes(values, knots = null) {
    const n = values.length;
    const slopes = new Array(n).fill(0);
    if (n < 2) return slopes;

    const { h, delta } = intervals(
      values, knots, 'Узлы интерполяции должны возрастать.'
    );

    if (n === 2) {
      slopes[0] = slopes[1] = delta[0];
      return slopes;
    }

    slopes[0] = endpoint(h[0], h[1], delta[0], delta[1]);
    slopes[n - 1] = endpoint(h[n - 2], h[n - 3], delta[n - 2], delta[n - 3]);

    for (let i = 1; i < n - 1; i++) {
      const a = delta[i - 1];
      const b = delta[i];
      if (a * b <= 0) continue;

      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      slopes[i] = (w1 + w2) / (w1 / a + w2 / b);
    }

    return slopes;
  }

  function segment(knots, position) {
    let low = 0;
    let high = knots.length - 1;

    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (knots[middle] <= position) low = middle;
      else high = middle;
    }

    return Math.min(low, knots.length - 2);
  }

  function hermite(values, slopes, i, h, t) {
    const t2 = t * t;
    const t3 = t2 * t;

    return (2 * t3 - 3 * t2 + 1) * values[i] +
      (t3 - 2 * t2 + t) * h * slopes[i] +
      (-2 * t3 + 3 * t2) * values[i + 1] +
      (t3 - t2) * h * slopes[i + 1];
  }

  function interpolateSeries(values, slopes, position, knots = null) {
    if (values.length <= 1) return values[0];

    const p = knots
      ? clamp(position, knots[0], knots.at(-1))
      : clamp(position, 0, values.length - 1);
    const i = knots ? segment(knots, p) : Math.min(Math.floor(p), values.length - 2);
    const start = knots ? knots[i] : i;
    const h = knots ? knots[i + 1] - start : 1;

    return hermite(values, slopes, i, h, clamp((p - start) / h, 0, 1));
  }

  function cubicSpline(values, knots, startSlope = null, endSlope = null) {
    const n = values.length;
    const second = new Array(n).fill(0);
    const result = {
      values: values.slice(),
      knots: knots.slice(),
      second,
      startSlope: 0,
      endSlope: 0
    };

    if (n < 2) return result;

    const { h, delta } = intervals(values, knots, 'Некорректные узлы гладкого профиля.');
    const lower = new Array(n).fill(0);
    const diagonal = new Array(n).fill(0);
    const upper = new Array(n).fill(0);
    const rhs = new Array(n).fill(0);
    const last = n - 1;

    if (startSlope === null) {
      diagonal[0] = 1;
    } else {
      diagonal[0] = 2 * h[0];
      upper[0] = h[0];
      rhs[0] = 6 * (delta[0] - startSlope);
    }

    for (let i = 1; i < last; i++) {
      lower[i] = h[i - 1];
      diagonal[i] = 2 * (h[i - 1] + h[i]);
      upper[i] = h[i];
      rhs[i] = 6 * (delta[i] - delta[i - 1]);
    }

    if (endSlope === null) {
      diagonal[last] = 1;
    } else {
      lower[last] = h[last - 1];
      diagonal[last] = 2 * h[last - 1];
      rhs[last] = 6 * (endSlope - delta[last - 1]);
    }

    for (let i = 1; i < n; i++) {
      const factor = lower[i] / diagonal[i - 1];
      diagonal[i] -= factor * upper[i - 1];
      rhs[i] -= factor * rhs[i - 1];
    }

    second[last] = rhs[last] / diagonal[last];

    for (let i = last - 1; i >= 0; i--) {
      second[i] = (rhs[i] - upper[i] * second[i + 1]) / diagonal[i];
    }

    result.startSlope = delta[0] - h[0] * (2 * second[0] + second[1]) / 6;
    result.endSlope = delta[last - 1] +
      h[last - 1] * (second[last - 1] + 2 * second[last]) / 6;

    return result;
  }

  function evaluateSpline(spline, position) {
    const { values, knots, second } = spline;
    if (values.length <= 1) return values[0];
    if (position < knots[0]) return values[0] + (position - knots[0]) * spline.startSlope;

    if (position > knots.at(-1)) {
      return values.at(-1) + (position - knots.at(-1)) * spline.endSlope;
    }

    const i = segment(knots, position);
    const h = knots[i + 1] - knots[i];
    const a = (knots[i + 1] - position) / h;
    const b = (position - knots[i]) / h;

    return a * values[i] + b * values[i + 1] +
      ((a * a * a - a) * second[i] + (b * b * b - b) * second[i + 1]) * h * h / 6;
  }

  function splineDerivatives(spline, position) {
    const { values, knots, second } = spline;
    if (values.length < 2) return { first: 0, second: 0 };

    const p = clamp(position, knots[0], knots.at(-1));
    const i = segment(knots, p);
    const h = knots[i + 1] - knots[i];
    const a = clamp((knots[i + 1] - position) / h, 0, 1);
    const b = 1 - a;

    return {
      first: (values[i + 1] - values[i]) / h +
        h * ((1 - 3 * a * a) * second[i] + (3 * b * b - 1) * second[i + 1]) / 6,
      second: a * second[i] + b * second[i + 1]
    };
  }

  function limitSeriesSlopes(values, knots, input) {
    const slopes = input.slice();

    for (let i = 0; i < values.length - 1; i++) {
      const delta = (values[i + 1] - values[i]) / (knots[i + 1] - knots[i]);

      if (Math.abs(delta) < 1e-12) {
        slopes[i] = slopes[i + 1] = 0;
        continue;
      }

      if (slopes[i] * delta < 0) slopes[i] = 0;
      if (slopes[i + 1] * delta < 0) slopes[i + 1] = 0;

      const length = Math.hypot(slopes[i] / delta, slopes[i + 1] / delta);
      if (length > 3) {
        const factor = 3 / length;
        slopes[i] *= factor;
        slopes[i + 1] *= factor;
      }
    }

    return slopes;
  }

  function boundedSeries(values, knots, amount = 1, startSlope = null) {
    const monotone = monotoneSlopes(values, knots);
    const spline = cubicSpline(values, knots, startSlope);
    const blend = clamp(amount, 0, 1);
    const candidates = knots.map((p, i) =>
      lerp(monotone[i], splineDerivatives(spline, p).first, blend)
    );

    if (startSlope !== null) candidates[0] = startSlope;

    return {
      values: values.slice(),
      knots: knots.slice(),
      slopes: limitSeriesSlopes(values, knots, candidates)
    };
  }

  function evaluateBoundedSeries({ values, knots, slopes }, position) {
    if (position <= knots[0]) return values[0];
    if (position >= knots.at(-1)) return values.at(-1);

    const i = segment(knots, position);
    const h = knots[i + 1] - knots[i];
    const t = clamp((position - knots[i]) / h, 0, 1);

    return clamp(
      hermite(values, slopes, i, h, t),
      Math.min(values[i], values[i + 1]),
      Math.max(values[i], values[i + 1])
    );
  }

  return {
    monotoneSlopes, interpolateSeries, cubicSpline, evaluateSpline,
    splineDerivatives, limitSeriesSlopes, boundedSeries, evaluateBoundedSeries
  };
}

function createFields(app, controller) {
  const { $, config: C, api: A } = app;
  const { clamp } = app.utils;
  const definitions = new Map();
  const fieldState = new Map();
  const existingValues = new Map();
  const existingFlags = new Map();
  const isBusy = () => !!A.busy?.();

  for (const key of ['definitions', 'numericIds', 'flagIds', 'lowerIds', 'solidIds']) {
    C[key] ??= [];
  }

  for (const key of ['defaults', 'preset', 'initialFlags', 'presetFlags']) {
    C[key] ??= {};
  }

  for (const id of REMOVED_IDS) {
    $(id)?.closest('.param')?.remove();
    $(`${id}Number`)?.closest('.param')?.remove();
    delete C.defaults[id];
    delete C.preset[id];
  }

  replaceArray(C.definitions, C.definitions.filter(([id]) => !REMOVED_IDS.has(id)));

  for (const list of Object.values(C)) {
    if (Array.isArray(list) && list.every(item => typeof item === 'string')) {
      replaceArray(list, [...new Set(list.filter(id => !REMOVED_IDS.has(id)))]);
    }
  }

  for (const definition of C.definitions) definitions.set(definition[0], definition);

  for (const id of C.numericIds) {
    const field = $(id);
    if (!field) continue;

    const current = Number(field.value);
    if (Number.isFinite(current) && (
      app.arcsInitialized ||
      field.dataset.arcsEdited === 'true' ||
      current !== Number(field.defaultValue)
    )) existingValues.set(id, current);
  }

  for (const id of C.flagIds) {
    const field = $(id);
    if (field && (app.arcsInitialized || field.checked !== field.defaultChecked)) {
      existingFlags.set(id, field.checked);
    }
  }

  const numericIds = new Set(C.numericIds);
  const lowerIds = new Set(C.lowerIds);
  const solidIds = new Set(C.solidIds);
  const relabeled = new Set();

  function host(id) {
    const element = $(id);
    if (!element) throw Error(`Не найдена группа параметров ${id}.`);
    return element;
  }

  function normalize(id, entered, commit = true) {
    const definition = definitions.get(id);
    if (!definition || !Number.isFinite(entered)) return null;

    const min = Number(definition[2]);
    const max = Number(definition[3]);
    const step = Number(definition[5]);

    if (![min, max, step].every(Number.isFinite) || min > max || step <= 0) return null;

    let next = clamp(entered, min, max);
    if (INTEGER_IDS.has(id)) {
      if (!commit && next !== Math.round(next)) return null;
      next = Math.round(next);
    }

    next = min + Math.round((next - min) / step) * step;
    return Number(clamp(next, min, max).toFixed(10));
  }

  function value(id, fallback = 0) {
    const field = $(id);
    if (!field || field.value === '') return fallback;

    const next = Number(field.value);
    return Number.isFinite(next) ? next : fallback;
  }

  function num(id) {
    return value(id, C.defaults[id] ?? 0);
  }

  function setPair(id, next, range = $(id), number = $(`${id}Number`)) {
    const text = String(next);
    if (range) range.value = text;
    if (number) number.value = text;
    fieldState.set(id, next);
  }

  function setFields(settings) {
    for (const [id, entered] of Object.entries(settings)) {
      const next = normalize(id, entered);
      if (next !== null) setPair(id, next);
    }
  }

  function addParameter(definition, override = null) {
    const [id, label, min, max, fallback, requestedStep, unit, parent] = definition;
    const defaultValue = clamp(Number(DEFAULTS[id] ?? C.preset[id] ?? fallback), min, max);
    const step = INTEGER_IDS.has(id)
      ? Math.max(1, requestedStep)
      : compatibleStep(min, requestedStep, defaultValue);
    const entry = [id, label, min, max, defaultValue, step, unit, parent];
    const previous = definitions.get(id);

    if (previous) replaceArray(previous, entry);
    else {
      C.definitions.push(entry);
      definitions.set(id, entry);
    }

    numericIds.add(id);
    if (parent === 'lowerParams') lowerIds.add(id);
    if (parent === 'solidParams') solidIds.add(id);

    let element = $(id)?.closest('.param');

    if (!element) {
      element = document.createElement('div');
      element.className = 'param';
      element.innerHTML = `
        <div class="param-head">
          <label for="${id}Number">${label}</label>
          <span class="value">
            <input id="${id}Number" type="number" aria-label="${label}">
            <span>${unit}</span>
          </span>
        </div>
        <input id="${id}" type="range" aria-label="${label}">
      `;
      (override ?? host(parent)).appendChild(element);
    } else if (override) {
      override.appendChild(element);
    }

    const labelElement = element.querySelector('label');
    if (labelElement) {
      labelElement.textContent = label;
      labelElement.htmlFor = `${id}Number`;
    }

    relabeled.add(id);
    C.defaults[id] = defaultValue;
  }

  function finish() {
    for (const definition of C.definitions) {
      const [id, label] = definition;

      if (id === 'unitScale') {
        definition[2] = definition[3] = definition[4] = definition[5] = 1;
      } else {
        const min = Number(definition[2]);
        const max = Number(definition[3]);
        const fallback = Number(DEFAULTS[id] ?? C.defaults[id] ?? definition[4]);
        definition[4] = clamp(Number.isFinite(fallback) ? fallback : min, min, max);
        definition[5] = INTEGER_IDS.has(id)
          ? Math.max(1, Number(definition[5]) || 1)
          : compatibleStep(min, Number(definition[5]), definition[4]);
      }

      const [, , min, max, fallback, step] = definition;
      C.defaults[id] = C.preset[id] = fallback;
      numericIds.add(id);

      const next = normalize(id, id === 'unitScale' ? 1 : existingValues.get(id) ?? fallback)
        ?? fallback;
      const range = $(id);
      const number = $(`${id}Number`);

      for (const field of [range, number]) {
        if (!field) continue;
        field.min = String(min);
        field.max = String(max);
        field.step = String(step);
        field.defaultValue = String(fallback);
        if (relabeled.has(id)) field.setAttribute('aria-label', label);
      }

      setPair(id, next, range, number);
    }

    replaceArray(C.numericIds, numericIds);
    replaceArray(C.lowerIds, lowerIds);
    replaceArray(C.solidIds, solidIds);

    for (const [id, next] of Object.entries(DEFAULT_FLAGS)) {
      C.presetFlags[id] = C.initialFlags[id] = next;
      const field = $(id);
      if (!field) continue;

      field.defaultChecked = next;
      field.checked = existingFlags.get(id) ?? next;
      if (!C.flagIds.includes(id)) C.flagIds.push(id);
    }
  }

  function sync() {
    for (const id of C.numericIds) {
      const field = $(id);
      if (!field) continue;

      const next = Number(field.value);
      if (Number.isFinite(next)) fieldState.set(id, next);
    }
  }

  function inputId(field) {
    if (!(field instanceof HTMLInputElement)) return '';
    if (field.type === 'range') return field.id;
    return field.type === 'number' && field.id.endsWith('Number')
      ? field.id.slice(0, -6)
      : '';
  }

  function parameterInput(event) {
    const field = event.target;
    const id = inputId(field);
    if (!definitions.has(id) || id === 'unitScale') return;

    const range = $(id);
    const number = $(`${id}Number`);
    if (!range || !number) return;

    event.stopImmediatePropagation();
    if (isBusy() || field.disabled || field.readOnly) return;

    const isNumber = field.type === 'number';
    const commit = event.type === 'change';
    const entered = isNumber ? field.valueAsNumber : Number(field.value);
    const [, , min, max] = definitions.get(id);

    if (isNumber && !commit && (entered < min || entered > max)) return;

    const next = normalize(id, entered, commit);
    if (next === null) {
      if (commit) number.value = range.value;
      return;
    }

    const previous = isNumber ? Number(range.value) : fieldState.get(id);
    range.value = String(next);
    if (!isNumber || commit) number.value = String(next);
    range.dataset.arcsEdited = number.dataset.arcsEdited = 'true';
    fieldState.set(id, next);

    if (previous !== next) A.parameterChanged?.(id);
  }

  const options = { capture: true, signal: controller.signal };
  document.addEventListener('input', parameterInput, options);
  document.addEventListener('change', parameterInput, options);
  document.addEventListener('keydown', event => {
    const field = event.target;
    if (field?.type !== 'number') return;

    const id = inputId(field);
    if (!definitions.has(id) || id === 'unitScale') return;

    if (event.key === 'Enter') {
      event.preventDefault();
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.blur();
    } else if (event.key === 'Escape') {
      field.value = $(id)?.value ?? field.value;
      field.blur();
    }
  }, options);

  function preserveDraft() {
    const field = document.activeElement;
    const id = inputId(field);

    if (field?.type !== 'number' || !definitions.has(id) ||
      fieldState.get(id) !== Number($(id)?.value)) return null;

    const draft = field.value;
    return () => {
      if (document.activeElement === field) field.value = draft;
    };
  }

  return {
    definitions, host, isBusy, value, num, normalize, setPair, setFields,
    addParameter, finish, sync, preserveDraft
  };
}

function createEditors(app, fields, controller) {
  const { $, state: S, api: A, config: C } = app;
  const { clamp } = app.utils;
  const { value, isBusy, setFields, host, addParameter } = fields;
  const contents = [];

  let selectedArc = 1;
  let visibleArc = null;

  if (!$('horizontalArcParams')) {
    const group = document.createElement('div');
    group.id = 'horizontalArcParams';
    host('upperParams').before(group);
  }

  for (const definition of PARAMETERS) addParameter(definition);

  function section(id, title, content) {
    $(id)?.remove();

    const element = document.createElement('details');
    element.id = id;
    element.className = 'section';
    element.open = true;
    element.innerHTML = `<summary>${title}</summary><div class="content">${content}</div>`;
    host('lowerParams').appendChild(element);
  }

  section('lowerSurfaceBendEditor', 'Наклон нижних элементов', `
    <div id="lowerSurfaceBendFields"></div>
    <div class="row" style="margin-top:12px">
      <button id="resetLowerSurfaceBend" type="button">Без наклона</button>
      <button id="restoreLowerSurfaceBend" type="button">По умолчанию</button>
    </div>
    <output id="lowerSurfaceBendInfo" class="note" aria-live="polite"></output>
  `);

  const bendHost = host('lowerSurfaceBendFields');
  for (const definition of BEND_PARAMETERS) {
    addParameter([...definition, 'lowerParams'], bendHost);
  }

  const countDefinition = fields.definitions.get('lowerCount');
  const countLabel = 'Количество шейных дуг';

  if (countDefinition) {
    countDefinition[1] = countLabel;
    countDefinition[2] = 2;
    countDefinition[3] = MAX_ARCS;
    countDefinition[5] = 1;

    const label = document.querySelector('label[for="lowerCountNumber"]');
    if (label) label.textContent = countLabel;
  } else {
    addParameter(['lowerCount', countLabel, 2, MAX_ARCS, 3, 1, '', 'lowerParams']);
  }

  section('neckArcEditor', 'Управляющие шейные дуги', `
    <div class="row" style="margin-top:8px">
      <button id="neckAddArc" type="button">Добавить дугу</button>
      <button id="neckRemoveArc" type="button">Удалить выбранную</button>
    </div>
    <label class="select-label" for="neckSelectedArc">Управляющая дуга</label>
    <select id="neckSelectedArc"></select>
    <div id="neckArcFields"></div>
    <button id="neckResetArc" class="compact-reset" type="button">Сбросить выбранную дугу</button>
    <button id="resetNeckArcSettings" class="compact-reset" type="button">Сбросить все шейные дуги</button>
    <output id="neckArcInfo" class="note" aria-live="polite"></output>
  `);

  const arcHost = host('neckArcFields');

  for (let index = 1; index <= MAX_ARCS; index++) {
    const content = document.createElement('div');
    content.id = `neckArcContent${index}`;
    content.hidden = true;
    arcHost.appendChild(content);
    contents[index] = content;

    for (const [key, ...definition] of ARC_PARAMETERS) {
      addParameter([arcId(index, key), ...definition, 'lowerParams'], content);
    }
  }

  fields.finish();

  const select = host('neckSelectedArc');
  const add = host('neckAddArc');
  const remove = host('neckRemoveArc');
  const resetArc = host('neckResetArc');
  const resetAll = host('resetNeckArcSettings');
  const resetBend = host('resetLowerSurfaceBend');
  const restoreBend = host('restoreLowerSurfaceBend');
  const arcInfo = host('neckArcInfo');
  const bendInfo = host('lowerSurfaceBendInfo');

  bendInfo.textContent = [
    'Височные рёбра расположены горизонтально.',
    'Красная ось X задаёт наклон шейных дуг вперёд / назад.',
    'Общий наклон складывается с индивидуальным наклоном каждой дуги.',
    'Горизонтальная ширина дуги изменяется только по X.',
    'Верхний край шейного элемента остаётся закреплённым.'
  ].join('\n');

  function neckArcCount() {
    return clamp(Math.round(value('lowerCount', 3)), 2, MAX_ARCS);
  }

  function readArc(index) {
    const settings = { index };

    for (const [key, , , , fallback] of ARC_PARAMETERS) {
      settings[key] = value(arcId(index, key), fallback);
    }

    return settings;
  }

  function writeArc(index, settings) {
    for (const [key, , , , fallback] of ARC_PARAMETERS) {
      const id = arcId(index, key);
      const next = fields.normalize(id, settings?.[key] ?? C.defaults[id] ?? fallback);
      if (next === null) throw Error(`Некорректный параметр ${id}.`);

      fields.setPair(id, next);
    }
  }

  function collectNeckArcSettings() {
    return Array.from({ length: neckArcCount() }, (_, i) => readArc(i + 1));
  }

  function updateNeckArcEditor() {
    if ($('neckSelectedArc') !== select) return;

    const count = neckArcCount();
    selectedArc = clamp(selectedArc, 1, count);

    if (select.options.length !== count) {
      const options = document.createDocumentFragment();
      for (let index = 1; index <= count; index++) {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = `Дуга ${index}${index === count ? ' · нижний край' : ''}`;
        options.appendChild(option);
      }
      select.replaceChildren(options);
    }

    select.value = String(selectedArc);
    const content = contents[selectedArc];

    if (visibleArc !== content) {
      if (visibleArc) visibleArc.hidden = true;
      if (content) content.hidden = false;
      visibleArc = content;
    }

    const active = isBusy();
    add.disabled = active || count >= MAX_ARCS;
    remove.disabled = active || count <= 2;
    resetArc.disabled = resetAll.disabled = select.disabled = active;

    const step = value('neckArcStep', 0);
    const arc = readArc(selectedArc);
    const lines = [
      `Шейных дуг: ${count}.`,
      step > 0 ? `Общий шаг: ${step.toFixed(1)} мм.` : 'Автоматический шаг по заданной высоте.',
      `Дополнительный вынос вниз: ${value('neckLowerExtension', 12).toFixed(1)} мм.`,
      'Длина обхвата и горизонтальная ширина регулируются отдельно.',
      `Ширина выбранной дуги по X: ${arc.HorizontalWidth.toFixed(1)}%.`,
      `Наклон выбранной дуги по X: ${arc.TiltX.toFixed(1)}°.`,
      `Общий наклон шейных дуг по X: ${value('neckTiltX', 0).toFixed(1)}°.`,
      'Шейные дуги продолжаются до фактической границы выреза.',
      `Радиус сглаживания дуг: ${value('neckContourSmooth', 14).toFixed(1)} мм.`
    ];

    if (S.meshData && !S.arcsDirty) {
      const { neckElementDepth, neckArcMeasuredWidths } = S.meshData;
      const width = neckArcMeasuredWidths?.[selectedArc - 1];

      if (Number.isFinite(neckElementDepth)) {
        lines.push(`Номинальная глубина шейного элемента: ${neckElementDepth.toFixed(1)} мм.`);
      }

      if (Number.isFinite(width)) {
        lines.push(`Фактическое расстояние между концами по X: ${width.toFixed(1)} мм.`);
      }
    }

    arcInfo.textContent = lines.join('\n');
  }

  function updateSurfaceBendEditor() {
    if ($('lowerSurfaceBendInfo') === bendInfo) {
      resetBend.disabled = restoreBend.disabled = isBusy();
    }
  }

  function setBendPreset(reset) {
    const settings = {
      leftSurfaceBend: 0,
      rightSurfaceBend: 0,
      neckSurfaceBend: 0,
      neckTiltX: 0,
      leftTempleConvergence: reset ? 0 : 8,
      rightTempleConvergence: reset ? 0 : 8,
      lowerSurfaceBendStart: 20,
      leftTempleTwist: 0,
      rightTempleTwist: 0,
      lowerSurfaceBendSoftness: 16
    };

    for (let i = 1; i <= MAX_ARCS; i++) settings[arcId(i, 'TiltX')] = 0;

    setFields(settings);
    A.parameterChanged?.('leftSurfaceBend');
  }

  function changedNeck() {
    A.labels?.();
    updateNeckArcEditor();
    A.parameterChanged?.('lowerCount');
  }

  function action(element, handler) {
    element.addEventListener('click', () => {
      if (!isBusy()) handler();
    }, { signal: controller.signal });
  }

  select.addEventListener('change', () => {
    selectedArc = Number(select.value);
    updateNeckArcEditor();
  }, { signal: controller.signal });

  action(resetBend, () => setBendPreset(true));
  action(restoreBend, () => setBendPreset(false));
  action(add, () => {
    const count = neckArcCount();
    if (count >= MAX_ARCS) return;

    writeArc(count + 1, { ...readArc(count), Spacing: 0, Z: 0 });
    setFields({ lowerCount: count + 1 });
    selectedArc = count + 1;
    changedNeck();
  });

  action(remove, () => {
    const count = neckArcCount();
    if (count <= 2) return;

    for (let i = selectedArc; i < count; i++) writeArc(i, readArc(i + 1));
    writeArc(count);
    setFields({ lowerCount: count - 1 });
    selectedArc = Math.min(selectedArc, count - 1);
    changedNeck();
  });

  action(resetArc, () => {
    writeArc(selectedArc);
    changedNeck();
  });

  action(resetAll, () => {
    for (let i = 1; i <= MAX_ARCS; i++) writeArc(i);
    changedNeck();
  });

  function updateEditors() {
    updateNeckArcEditor();
    updateSurfaceBendEditor();
  }

  return {
    neckArcCount, collectNeckArcSettings, updateNeckArcEditor,
    updateSurfaceBendEditor, updateEditors
  };
}

export function initArcs(app) {
  const { THREE, $, state: S, api: A, root } = app;
  const { V, clamp, lerp, rad, deg } = app.utils;

  app.arcsInputController?.abort();
  app.arcsCleanup?.();

  const controller = new AbortController();
  app.arcsInputController = controller;

  const fields = createFields(app, controller);
  const editors = createEditors(app, fields, controller);
  const { value, num, isBusy } = fields;
  const {
    neckArcCount, collectNeckArcSettings, updateNeckArcEditor,
    updateSurfaceBendEditor, updateEditors
  } = editors;

  const interpolation = makeInterpolation(clamp, lerp);
  const { boundedSeries, evaluateBoundedSeries } = interpolation;

  let orientationSignature = '';
  let normalizedGeometry = null;
  let normalizedSignature = '';
  let rebuilding = false;
  const scanPointsCache = new WeakMap();

  function smooth(t) {
    const x = clamp(t, 0, 1);
    return x * x * x * (10 + x * (-15 + 6 * x));
  }

  const previousLabels = A.labels;
  const previousControls = A.updateControls;

  const labelsWrapper = function (...args) {
    const restore = fields.preserveDraft();
    fields.sync();
    const result = previousLabels?.apply(this, args);
    restore?.();
    updateEditors();
    return result;
  };

  const controlsWrapper = function (...args) {
    const result = previousControls?.apply(this, args);
    updateEditors();
    return result;
  };

  A.labels = labelsWrapper;
  A.updateControls = controlsWrapper;

  app.arcsCleanup = () => {
    controller.abort();
    if (A.labels === labelsWrapper) A.labels = previousLabels;
    if (A.updateControls === controlsWrapper) A.updateControls = previousControls;
  };

  function defaultMarks() {
    const known = SCAN_MARKS[S.scanInfo?.fingerprint];
    if (known?.[0] === S.scanInfo?.vertexCount && known) {
      return { top: V(...known[1]), face: V(...known[2]), left: V(...known[3]) };
    }

    return {
      top: S.center.clone().add(V(0, 0, S.size)),
      face: S.center.clone().add(V(0, -S.size, 0)),
      left: S.center.clone().add(V(S.size, 0, 0))
    };
  }

  function rotationMatrix({pitch,roll,yaw}){
    return new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(rad(pitch),rad(roll),rad(yaw),'XYZ')
    );
  }
  
  function orientationFromMarks(marks,legacyOffsets=null){
    if(!marks?.top||!marks.face||!marks.left){
      throw Error('Не заданы ориентиры.');
    }
  
    const up=marks.top.clone().sub(S.center);
    if(up.length()<S.size*1e-4){
      throw Error('Уточните точку макушки.');
    }
    up.normalize();
  
    const front=marks.face.clone().sub(S.center);
    front.addScaledVector(up,-front.dot(up));
    if(front.length()<S.size*1e-4){
      throw Error('Уточните направление лица.');
    }
    front.normalize();
  
    const left=up.clone().cross(front).normalize();
    if(marks.left.clone().sub(S.center).dot(left)<-S.size*1e-4){
      throw Error('Проверьте левую сторону.');
    }
  
    const matrix=new THREE.Matrix4().makeBasis(left,front.negate(),up);
    if(legacyOffsets)matrix.multiply(rotationMatrix(legacyOffsets));
  
    const m=matrix.elements;
    const cosY=Math.hypot(m[0],m[4]);
    const singular=cosY<1e-12;
  
    return {
      pitch:clamp(
        deg(singular?Math.atan2(m[6],m[5]):Math.atan2(-m[9],m[10])),
        -180,180
      ),
      roll:deg(Math.atan2(m[8],cosY)),
      yaw:singular?0:clamp(deg(Math.atan2(-m[4],m[0])),-180,180)
    };
  }
  
  function basisSignature(){
    const {pitch,roll,yaw}=S.orientationAngles;
    return [
      pitch,roll,yaw,
      ...(S.center?.toArray()??[]),
      S.scanInfo?.fingerprint??''
    ].join('|');
  }
  
  function updateBasis({fitView=true}={}){
    const basis=rotationMatrix(S.orientationAngles).setPosition(S.center);

    const signature = basisSignature();
    const changed = orientationSignature !== signature;
    let overlayWorld = null;

    if (changed && S.overlay) {
      S.overlay.updateWorldMatrix(true, false);
      overlayWorld = S.overlay.matrixWorld.clone();
    }

    S.basis = basis;
    orientationSignature = signature;

    root.matrixAutoUpdate = true;
    root.quaternion.setFromRotationMatrix(basis).invert();
    root.scale.set(1, 1, 1);
    root.position.copy(S.center).negate().applyQuaternion(root.quaternion);
    root.updateMatrix();
    root.updateMatrixWorld(true);

    if (overlayWorld && S.overlay) {
      S.overlay.matrix.copy(root.matrixWorld).invert().multiply(overlayWorld);
      S.overlay.matrixAutoUpdate = false;
      S.overlay.matrixWorldNeedsUpdate = true;
      S.overlay.updateMatrixWorld(true);
    }

    A.dispose?.(S.arrows);
    S.arrows = new THREE.Group();
    root.add(S.arrows);

    for (const [column, sign, color] of [[2, 1, 0x83aaff], [1, -1, 0xffb454], [0, 1, 0xff7b91]]) {
      const direction = V().setFromMatrixColumn(basis, column).normalize().multiplyScalar(sign);
      S.arrows.add(new THREE.ArrowHelper(
        direction, S.center.clone(), S.size * .65, color, S.size * .05, S.size * .025
      ));
    }

    if (changed) {
      S.hullData = null;
      if (S.meshData && !rebuilding) S.arcsDirty = true;
    }

    A.updateClipping?.();
    A.updateArcsState?.();
    if (fitView) A.fit?.();
  }

  function normalizeScan() {
    if (!S.model || !S.basis) throw Error('Нет скана или ориентации.');

    S.localGeometry?.dispose();
    S.localGeometry = S.bvh = null;

    const signature = basisSignature();
    const inverse = S.basis.clone().invert();
    const geometry = S.model.geometry;
    const position = geometry.getAttribute('position');
    const index = geometry.index;
    const count = index ? index.count : position.count;

    if (count % 3) throw Error('Некорректная триангуляция скана.');

    const array = new Float32Array(count * 3);
    S.sourcePoints = [];
    S.bounds = new THREE.Box3();

    for (let i = 0; i < count; i++) {
      const vertex = index ? index.getX(i) : i;
      const point = V().fromBufferAttribute(position, vertex).applyMatrix4(inverse);
      S.sourcePoints.push(point);
      S.bounds.expandByPoint(point);
      point.toArray(array, i * 3);
    }

    const localGeometry = new THREE.BufferGeometry();

    try {
      localGeometry.setAttribute('position', new THREE.BufferAttribute(array, 3));
      S.bvh = new MeshBVH(localGeometry, { maxLeafTris: 12 });
      S.localGeometry = localGeometry;
      normalizedGeometry = geometry;
      normalizedSignature = signature;
    } catch (error) {
      localGeometry.dispose();
      throw error;
    }
  }

  function hullGeometry(hull) {
    const positions = [];

    for (const face of hull.faces) {
      const polygon = [];
      forEachHullEdge(face, edge => polygon.push(edge.head().point));

      for (let i = 1; i < polygon.length - 1; i++) {
        for (const { x, y, z } of [polygon[0], polygon[i], polygon[i + 1]]) {
          positions.push(x, y, z);
        }
      }
    }

    return new THREE.BufferGeometry().setAttribute(
      'position', new THREE.Float32BufferAttribute(positions, 3)
    );
  }

  function envelopePoints(
    symmetryX,
    diagonalA = num('diagonalA'),
    diagonalB = num('diagonalB')
  ) {
    const tolerance = S.size * 1e-7;
    const a = clamp(diagonalA, 0, 100) / 100;
    const b = clamp(diagonalB, 0, 100) / 100;
    const mirrorOf = point => V(2 * symmetryX - point.x, point.y, point.z);
    const geometryKey = S.localGeometry;

    let cached = geometryKey && scanPointsCache.get(geometryKey);
    if (!cached) {
      const actual = registry(tolerance);
      for (const point of S.sourcePoints) actual.add(point);

      cached = { points: actual.points, hull: null };
      if (geometryKey) scanPointsCache.set(geometryKey, cached);
    }

    const actual = cached.points;
    if (a === 1 && b === 1) return actual;

    const result = registry(tolerance);
    for (const point of actual) result.add(point);

    if (a === 0 && b === 0) {
      for (const point of actual) result.add(mirrorOf(point));
      return result.points;
    }

    const hull = cached.hull ??= new ConvexHull().setFromPoints(actual);
    const geometry = hullGeometry(hull);

    try {
      const tree = new MeshBVH(geometry, { maxLeafTris: 12 });
      const cy = cached.centerY ??= actual.reduce((sum, point) => sum + point.y, 0) / actual.length;
      const target = {};

      for (const point of actual) {
        const mirror = mirrorOf(point);
        const dx = mirror.x - symmetryX;
        const dy = mirror.y - cy;
        const r2 = dx * dx + dy * dy;
        const weight = r2 > S.size * S.size * 1e-16
          ? clamp((1 - 2 * dx * dy / r2) / 2, 0, 1)
          : .5;
        const amount = a * weight + b * (1 - weight);

        if (amount > 0 && !hull.containsPoint(mirror)) {
          const nearest = tree.closestPointToPoint(mirror, target);
          if (!nearest) throw Error('Ошибка диагональной компенсации.');
          mirror.lerp(nearest.point, amount);
        }

        result.add(mirror);
      }
    } finally {
      geometry.dispose();
    }

    return result.points;
  }

  function buildHull({ diagonalA, diagonalB } = {}) {
    const symmetryX = (S.bounds.min.x + S.bounds.max.x) / 2;
    const points = envelopePoints(symmetryX, diagonalA, diagonalB);
    if (points.length < 4) throw Error('Недостаточно точек.');

    const hull = new ConvexHull().setFromPoints(points);
    const center = points.reduce((sum, point) => sum.add(point), V())
      .multiplyScalar(1 / points.length);

    let minDistance = Infinity;
    for (const face of hull.faces) {
      minDistance = Math.min(minDistance, face.constant - face.normal.dot(center));
    }

    if (!(minDistance > S.size * 1e-8)) throw Error('Скан не образует объём.');

    const padding = S.size * 4e-7;
    const planes = hull.faces.map(face => ({
      normal: face.normal.clone(), constant: face.constant + padding
    }));

    const nodes = new Map();
    const bounds = new THREE.Box3();

    function node(vertex) {
      let entry = nodes.get(vertex);
      if (!entry) {
        entry = { point: vertex.point.clone(), neighbors: new Set() };
        nodes.set(vertex, entry);
        bounds.expandByPoint(entry.point);
      }
      return entry;
    }

    for (const face of hull.faces) {
      forEachHullEdge(face, edge => {
        const a = node(edge.tail());
        const b = node(edge.head());
        a.neighbors.add(b);
        b.neighbors.add(a);
      });
    }

    bounds.expandByScalar(padding);

    let supportNode = nodes.values().next().value;

    function support(normal) {
      const origin = normal.dot(center);
      let current = supportNode;
      let best = normal.dot(current.point) - origin;

      while (true) {
        let next = current;
        let maximum = best;

        for (const neighbor of current.neighbors) {
          const distance = normal.dot(neighbor.point) - origin;
          if (distance > maximum) {
            maximum = distance;
            next = neighbor;
          }
        }

        if (next === current) break;
        current = next;
        best = maximum;
      }

      supportNode = current;
      return best;
    }

    S.hullData = { center, planes, support, bounds, symmetryX, clearance: 0 };
  }

  function upperSettings() {
    const { center, planes, bounds } = S.hullData;
    let low = -Infinity;
    let high = Infinity;

    for (const { normal, constant } of planes) {
      const rhs = constant - normal.x * center.x - normal.y * center.y;

      if (Math.abs(normal.z) < 1e-12) {
        if (rhs <= 0) throw Error('Рабочая ось вне поверхности.');
      } else if (normal.z > 0) {
        high = Math.min(high, rhs / normal.z);
      } else {
        low = Math.max(low, rhs / normal.z);
      }
    }

    if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) {
      throw Error('Не определена высота.');
    }

    const headHeight = S.bounds.max.z - S.bounds.min.z;
    const safeLow = lerp(low, high, .025);
    const safeHigh = lerp(low, high, .975);
    const minGap = Math.min(headHeight * .08, (safeHigh - safeLow) * .3);
    const height = id => lerp(S.bounds.min.z, S.bounds.max.z, num(id) / 100);
    const topZ = clamp(height('topHeight'), safeLow + minGap, safeHigh);
    const bottomZ = clamp(height('bottomHeight'), safeLow, topZ - minGap);
    const maxY = Math.max(Math.abs(bounds.min.y - center.y), Math.abs(bounds.max.y - center.y));
    const allowed = Math.max(0, topZ - bottomZ - minGap * .35) / Math.max(maxY, S.size * 1e-9);
    const slope = clamp(-Math.tan(rad(num('frontTilt'))), -allowed, allowed);
    const count = Math.max(2, Math.round(num('count')));
    const per = Math.max(1, Math.ceil(num('rows') / (count - 1)));
    const requestedColumns = Math.max(64, Math.round(num('segments')));
    const density = clamp(Math.round(value('lowerRoundQuality', 2)), 1, 4);
    const columns = Math.max(256, requestedColumns * Math.min(3, Math.max(2, density)));

    return { headHeight, topZ, bottomZ, slope, columns, requestedColumns, rows: per * (count - 1), per, count };
  }

  function rayToHull(origin, direction) {
    let distance = Infinity;

    for (const { normal, constant } of S.hullData.planes) {
      const denominator = normal.dot(direction);
      if (denominator > 1e-12) {
        distance = Math.min(distance, (constant - normal.dot(origin)) / denominator);
      }
    }

    if (!(distance > S.size * 1e-10) || !Number.isFinite(distance)) {
      throw Error('Измените высоты контуров.');
    }

    return origin.clone().addScaledVector(direction, distance);
  }

  function triangleNormal(a, b, c, target = V(), scratch = V()) {
    return target.subVectors(b, a).cross(scratch.subVectors(c, a));
  }

  function quality(a, b, c) {
    const area = triangleNormal(a, b, c).length();
    const sum = a.distanceToSquared(b) + b.distanceToSquared(c) + c.distanceToSquared(a);
    return sum ? 2 * Math.sqrt(3) * area / sum : 0;
  }

  function appendTriangle(points, indices, a, b, c, error, reverse = false) {
    const area = triangleNormal(points[a], points[b], points[c]).length();
    if (!Number.isFinite(area) || area <= S.size * S.size * 1e-18) throw Error(error);

    if (reverse) indices.push(a, c, b);
    else indices.push(a, b, c);
  }

  function appendCell(points, indices, a, b, d, e, reverse = false) {
    const add = (i, j, k) => appendTriangle(
      points, indices, i, j, k, 'Вырожденный участок сетки.', reverse
    );

    if (a === b || a === d || a === e || b === d || b === e || d === e) {
      const unique = [...new Set([a, b, e, d])];
      if (unique.length === 3) add(...unique);
      return;
    }

    const qa = Math.min(quality(points[a], points[b], points[e]), quality(points[a], points[e], points[d]));
    const qb = Math.min(quality(points[a], points[b], points[d]), quality(points[b], points[e], points[d]));

    if (qa >= qb) {
      add(a, b, e);
      add(a, e, d);
    } else {
      add(a, b, d);
      add(b, e, d);
    }
  }

  function circularKernel(count, radiusMM, referenceRadius) {
    if (count < 3 || !(radiusMM > 0)) return null;

    const step = TAU / count;
    const sigma = Math.max(.6, radiusMM / Math.max(referenceRadius, S.size * .02) / step);
    const reach = Math.min(Math.floor((count - 1) / 2), Math.max(2, Math.ceil(sigma * 3)));
    const weights = [];
    let total = 0;

    for (let offset = -reach; offset <= reach; offset++) {
      const weight = Math.exp(-.5 * (offset / sigma) ** 2);
      weights.push(weight);
      total += weight;
    }

    return { step, reach, weights, total };
  }

  function filterCircular(values, kernel) {
    if (!kernel) return values.slice();

    const { reach, weights, total } = kernel;
    const count = values.length;

    return values.map((_, index) => {
      let sum = 0;
      for (let offset = -reach; offset <= reach; offset++) {
        sum += values[(index + offset + count) % count] * weights[offset + reach];
      }
      return sum / total;
    });
  }

  function gaussianCircular(values, radiusMM, referenceRadius) {
    return filterCircular(values, circularKernel(values.length, radiusMM, referenceRadius));
  }

  function filterControlRing(ring, kernel) {
    if (!kernel) return ring.map(point => point.clone());

    const { step, reach, weights, total } = kernel;
    const count = ring.length;
    let harmonic = 0;

    for (let offset = -reach; offset <= reach; offset++) {
      harmonic += weights[offset + reach] * Math.cos(offset * step);
    }

    const gain = Math.max(harmonic / total, .25);
    const cx = ring.reduce((sum, point) => sum + point.x, 0) / count;
    const cy = ring.reduce((sum, point) => sum + point.y, 0) / count;

    return ring.map((point, index) => {
      let x = 0;
      let y = 0;

      for (let offset = -reach; offset <= reach; offset++) {
        const sample = ring[(index + offset + count) % count];
        const weight = weights[offset + reach];
        x += (sample.x - cx) * weight;
        y += (sample.y - cy) * weight;
      }

      return V(cx + x / total / gain, cy + y / total / gain, point.z);
    });
  }

  function smoothControlRing(ring, radiusMM, referenceRadius) {
    return filterControlRing(ring, circularKernel(ring.length, radiusMM, referenceRadius));
  }

  function upperScanRay(z, slope, dx, dy, center) {
    const far = S.size * 4;
    const direction = V(dx, dy, slope * dy);
    const length = direction.length();
    const origin = V(center.x, center.y, z).addScaledVector(direction, far);
    const ray = new THREE.Ray(origin, direction.multiplyScalar(-1 / length));
    const minimum = Math.max(S.size * .003, 1e-4);

    return { ray, farDistance: (far - minimum) * length, toRadius: distance => far - distance / length };
  }

  function upperOuterSkinRadius(query) {
    const hit = S.bvh.raycastFirst(query.ray, THREE.DoubleSide, 0, query.farDistance);
    if (!hit) return null;

    const radius = query.toRadius(hit.distance);
    return Number.isFinite(radius) && radius > 0 ? radius : null;
  }

  function upperSkullReference(s, dx, dy, center, lookAbove) {
    const step = clamp(lookAbove * .22, 2, 8);
    const highest = S.bounds.max.z - Math.max(5, S.size * .035);
    const samples = [];

    for (let i = 0; i < 5; i++) {
      const z = s.bottomZ + lookAbove + i * step;
      if (z > highest) break;

      const radius = upperOuterSkinRadius(upperScanRay(z, s.slope, dx, dy, center));
      if (radius !== null) samples.push({ z: z + s.slope * dy * radius, radius });
    }

    if (samples.length < 3) return null;

    const slopes = [];

    for (let a = 0; a < samples.length - 1; a++) {
      for (let b = a + 1; b < samples.length; b++) {
        const span = samples[b].z - samples[a].z;
        if (span >= step * .5) slopes.push((samples[b].radius - samples[a].radius) / span);
      }
    }

    if (!slopes.length) return null;

    const slope = clamp(median(slopes), -.45, .45);
    const anchorZ = median(samples.map(sample => sample.z));
    const radius = median(samples.map(sample => sample.radius - slope * (sample.z - anchorZ)));

    return { anchorZ, radius, slope };
  }

  function upperCranialRadius(query, outer, estimate, tolerance) {
    if (estimate === null) return outer;
    if (outer === null) return estimate;

    const excess = outer - estimate;
    if (excess <= tolerance) return outer;

    const min = estimate - Math.max(4, tolerance * 2);
    const max = estimate + tolerance;
    let candidate = null;

    for (const hit of S.bvh.raycast(query.ray, THREE.DoubleSide, 0, query.farDistance)) {
      const radius = query.toRadius(hit.distance);
      if (radius < min || radius > max) continue;
      if (candidate === null || radius > candidate) candidate = radius;
    }

    return lerp(outer, candidate ?? estimate, smooth((excess - tolerance) / Math.max(1, tolerance * .75)));
  }

  function fitUpperRingsToSkull(points, s, center, directions, requestedRows) {
    const lookAbove = value('upperEarLookAbove', 22);
    if (!S.bvh || lookAbove <= 0) return;

    const tolerance = value('upperEarTolerance', 2.5);
    const fadeHeight = Math.max(12, lookAbove * 1.65);
    const rowStep = (s.topZ - s.bottomZ) / s.rows;
    const lastRow = Math.min(s.rows - 1, Math.floor(fadeHeight / rowStep));
    const affectedRows = requestedRows.filter(row => row <= lastRow);
    if (!affectedRows.length) return;

    const neededRows = new Set();

    for (const row of affectedRows) {
      neededRows.add(row);
      if (row > 0) {
        neededRows.add(row - 1);
        if (row < lastRow) neededRows.add(row + 1);
      }
    }

    const referenceRadius = median(points.slice(0, s.columns).map(
      point => Math.hypot(point.x - center.x, point.y - center.y)
    ));
    const kernel = circularKernel(s.columns, 1.6, referenceRadius);
    const profiles = directions.map(({ dx, dy }) => {
      const sideWeight = 1 - smooth((Math.abs(dy) - .22) / .50);
      return {
        dx, dy, sideWeight,
        reference: sideWeight > 0 ? upperSkullReference(s, dx, dy, center, lookAbove) : null
      };
    });

    const changes = [];

    for (const row of neededRows) {
      const t = row / s.rows;
      const z = lerp(s.bottomZ, s.topZ, t);
      const slope = s.slope * (1 - t);
      const weight = 1 - smooth((z - s.bottomZ) / fadeHeight);

      const ring = profiles.map(({ dx, dy, sideWeight, reference }, col) => {
        if (sideWeight <= 0 || weight <= 0) return 0;

        const point = points[row * s.columns + col];
        const hullRadius = Math.hypot(point.x - center.x, point.y - center.y);
        const query = upperScanRay(z, slope, dx, dy, center);
        const outer = upperOuterSkinRadius(query);
        let estimate = null;

        if (reference) {
          const denominator = 1 - reference.slope * slope * dy;

          if (denominator > .5) {
            const radius = (reference.radius + reference.slope * (z - reference.anchorZ)) / denominator;
            if (Number.isFinite(radius) && radius > S.size * .02) estimate = Math.min(radius, hullRadius);
          }
        }

        const radius = upperCranialRadius(query, outer, estimate, tolerance);
        if (radius === null || radius < S.size * .02) return 0;

        return Math.min(0, radius - hullRadius) * sideWeight * weight;
      });

      changes[row] = filterCircular(ring, kernel);
    }

    for (const row of affectedRows) {
      const slope = s.slope * (1 - row / s.rows);

      for (let col = 0; col < s.columns; col++) {
        const { dx, dy, sideWeight } = profiles[col];
        if (sideWeight <= 0) continue;

        const current = changes[row][col];
        const delta = row === 0
          ? current
          : current * .6 + changes[row - 1][col] * .2 + (changes[row + 1]?.[col] ?? 0) * .2;
        if (Math.abs(delta) <= S.size * 1e-10) continue;

        const point = points[row * s.columns + col];
        point.x += dx * delta;
        point.y += dy * delta;
        point.z += slope * dy * delta;
      }
    }
  }

  function makeUpper({ preview = false, triangulate = true } = {}) {
    const s = upperSettings();
    const points = new Array((s.rows + 1) * s.columns);
    const indices = [];
    const rows = preview
      ? [...new Set([0, 1, ...Array.from({ length: s.count }, (_, i) => i * s.per)])].sort((a, b) => a - b)
      : Array.from({ length: s.rows + 1 }, (_, i) => i);
    const center = S.hullData.center;
    const directions = Array.from({ length: s.columns }, (_, col) => {
      const angle = col / s.columns * TAU;
      return { dx: Math.cos(angle), dy: Math.sin(angle) };
    });
    const direction = V();
    const sampled = new Uint8Array(s.rows + 1);

    function sample(row) {
      if (sampled[row]) return;
      sampled[row] = 1;

      const t = row / s.rows;
      const origin = V(center.x, center.y, lerp(s.bottomZ, s.topZ, t));
      const slope = s.slope * (1 - t);
      let index = row * s.columns;

      for (const { dx, dy } of directions) {
        points[index++] = rayToHull(origin, direction.set(dx, dy, slope * dy));
      }
    }

    for (const row of rows) {
      sample(row);
      if (preview && row > 0) {
        sample(row - 1);
        if (row < s.rows) sample(row + 1);
      }
    }

    fitUpperRingsToSkull(points, s, center, directions, rows);

    if (preview) {
      const keep = new Set(rows);

      for (let row = 0; row <= s.rows; row++) {
        if (!sampled[row] || keep.has(row)) continue;
        const start = row * s.columns;
        for (let col = 0; col < s.columns; col++) delete points[start + col];
      }
    } else if (triangulate) {
      for (let row = 0; row < s.rows; row++) {
        const start = row * s.columns;
        const below = start + s.columns;

        for (let col = 0; col < s.columns; col++) {
          const next = (col + 1) % s.columns;
          appendCell(points, indices, start + col, start + next, below + col, below + next);
        }
      }

      validateUpperArcFaces(points, indices, center);
    }

    return {
      points, indices, s, preview, upperSampleRows: rows,
      correction: 1,
      automaticScaleCorrection: false,
      basis: S.basis.clone(),
      hullCenter: center.clone(),
      orientationSignature: basisSignature(),
      upperVertexCount: points.length,
      upperIndexCount: indices.length,
      lowerGrid: [],
      lowerChains: [],
      lowerDepths: [],
      lowerIntervals: 0,
      lowerActive: false,
      neckArcGenerated: true,
      neckArcRows: [],
      neckArcSettings: [],
      neckArcColumns: [],
      neckArcLevels: [],
      neckArcPlanes: [],
      neckArcMeasuredWidths: [],
      templeArcLevels: [],
      lowerFaceRegions: [],
      extrapolatedVertices: 0,
      calibratedUnitScale: 1,
      horizontalArcScale: 100
    };
  }

  function validateUpperArcFaces(points, indices, center) {
    const normal = V();
    const scratch = V();
    const minimum = S.size * 1e-9;

    for (let offset = 0; offset < indices.length; offset += 3) {
      const a = points[indices[offset]];
      const b = points[indices[offset + 1]];
      const c = points[indices[offset + 2]];
      triangleNormal(a, b, c, normal, scratch).normalize();

      if (normal.dot(scratch.subVectors(a, center)) <= minimum) {
        throw Error('Складка верхней сетки.');
      }
    }
  }

  function applyUpperLowerRingShiftY(data) {
    const shift = value('upperLowerRingShiftY', 0);
    const delta = shift - (data.appliedUpperLowerRingShiftY ?? 0);
    const { points, s } = data;

    if (!Number.isFinite(delta)) throw Error('Некорректный сдвиг нижнего кольца по Y.');

    if (Math.abs(delta) > 1e-12) {
      if (points.length !== data.upperVertexCount || data.lowerActive) {
        throw Error('Сдвиг нижнего кольца должен применяться до построения нижних элементов.');
      }

      const rows = data.upperSampleRows ?? Array.from({ length: s.rows + 1 }, (_, i) => i);

      for (const row of rows) {
        const offset = delta * smooth(1 - row / s.rows);
        const start = row * s.columns;

        for (let col = 0; col < s.columns; col++) points[start + col].y += offset;
      }
    }

    Object.assign(data, {
      upperLowerRingShiftY: shift,
      appliedUpperLowerRingShiftY: shift,
      upperLowerRingShiftPreservesZ: true,
      upperLowerRingShiftTopLocked: true,
      paramNormals: null
    });

    return data;
  }

  function applyHorizontalArcScale(data) {
    const percent = clamp(value('horizontalArcScale', 100), 70, 130);
    const factor = percent / 100;
    const ratio = factor / (data.appliedHorizontalArcScale ?? 1);
    const center = data.hullCenter;

    if (!center || !Number.isFinite(ratio) || ratio <= 0) {
      throw Error('Некорректный горизонтальный масштаб.');
    }

    if (Math.abs(ratio - 1) > 1e-12) {
      const scalePoint = point => {
        point.x = center.x + (point.x - center.x) * ratio;
        point.y = center.y + (point.y - center.y) * ratio;
      };

      data.points.forEach(scalePoint);

      for (const entry of data.previewLowerCurves ?? []) {
        for (const curve of entry.curves) curve.forEach(scalePoint);
      }

      for (const frame of Object.values(data.templeFrames ?? {})) {
        if (!frame?.anchor) continue;
        scalePoint(frame.anchor);
        if (frame.normal) frame.plane = frame.normal.dot(frame.anchor);
        frame.convergence *= ratio;
        if (Number.isFinite(frame.radius)) frame.radius *= ratio;
      }

      for (const plane of data.neckArcPlanes ?? []) {
        scalePoint(plane.point);
        plane.normal.x /= ratio;
        plane.normal.y /= ratio;
        plane.normal.normalize();
        plane.constant = plane.normal.dot(plane.point);
        plane.horizontal = Math.abs(plane.normal.x) < 1e-10 && Math.abs(plane.normal.y) < 1e-10;
      }

      if (data.neckArcPivotYs) {
        data.neckArcPivotYs = data.neckArcPivotYs.map(y => center.y + (y - center.y) * ratio);
      }

      if (data.neckArcMeasuredWidths) {
        data.neckArcMeasuredWidths = data.neckArcMeasuredWidths.map(
          width => Number.isFinite(width) ? width * ratio : width
        );
      }

      for (const anchor of data.continuationAnchors ?? []) {
        if (!anchor) continue;
        anchor.radius *= ratio;
        anchor.slope *= ratio;
      }

      if (data.surfaceBend) data.surfaceBend.maximumInset *= ratio;
    }

    Object.assign(data, {
      horizontalArcScale: percent,
      appliedHorizontalArcScale: factor,
      horizontalArcScaleCenter: center.clone(),
      horizontalArcScalePreservesZ: true,
      paramNormals: null
    });

    return data;
  }

  function rawSkinRadius(z, dx, dy) {
    if (!S.bvh || !S.hullData) return null;

    const center = S.hullData.center;
    const far = S.size * 4;
    const ray = new THREE.Ray(V(center.x + dx * far, center.y + dy * far, z), V(-dx, -dy, 0));
    const hit = S.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far + S.size * .01);
    if (!hit) return null;

    const radius = far - hit.distance;
    return radius > S.size * 1e-6 ? radius : null;
  }

  function skinFilterSettings() {
    return {
      trimZ: S.bounds.min.z + value('lowerScanTrim', 40),
      amount: clamp(value('lowerArcSmooth', 100) / 100, 0, 1),
      window: Math.max(1, Math.min(5, value('scanContinuation', 12) * .15))
    };
  }

  function sampleFilteredSkin(z, dx, dy, { trimZ, amount, window }) {
    if (z < trimZ) return null;

    const raw = rawSkinRadius(z, dx, dy);
    if (raw === null || amount <= 0) return raw;

    const samples = [raw];

    for (const factor of SCAN_OFFSETS) {
      const sampleZ = z + factor * window;
      if (sampleZ < trimZ) continue;

      const sample = rawSkinRadius(sampleZ, dx, dy);
      if (sample !== null) samples.push(sample);
    }

    return lerp(raw, median(samples), amount);
  }

  function filteredSkinRadius(z, dx, dy) {
    return sampleFilteredSkin(z, dx, dy, skinFilterSettings());
  }

  function skinRadius(z, dx, dy) {
    const result = filteredSkinRadius(z, dx, dy);
    if (result === null) throw Error('На этой высоте нет надёжного сечения скана.');
    return result;
  }

  function continuationRadius(base, slope, distance, length) {
    return base - slope * length * (1 - Math.exp(-distance / length));
  }

  function makeSkinContinuation(topZ, dx, dy, fallbackRadius = null, fallbackSlope = 0) {
    const length = Math.max(value('scanContinuation', 12), S.size * .01);
    const base = fallbackRadius ?? rawSkinRadius(topZ, dx, dy) ?? S.size * .3;
    const slope = clamp(fallbackSlope, -.45, .45);

    const sampler = z => {
      const scanned = filteredSkinRadius(z, dx, dy);
      const estimate = Math.max(S.size * .01, continuationRadius(base, slope, Math.max(0, topZ - z), length));

      return {
        radius: scanned ?? estimate,
        extrapolated: scanned === null,
        reliable: scanned !== null,
        anchorZ: topZ
      };
    };

    return Object.assign(sampler, {
      anchorZ: topZ,
      anchorRadius: base,
      slope,
      trim: value('lowerScanTrim', 40),
      hasScan: filteredSkinRadius(topZ, dx, dy) !== null
    });
  }

  function fitClearance(radius, z, dx, dy, gap) {
    if (gap <= S.size * 1e-8) return radius;

    const center = S.hullData.center;
    const epsilon = Math.max(S.size * 2e-7, gap * 1e-5);

    for (let i = 0; i < 20; i++) {
      const point = V(center.x + radius * dx, center.y + radius * dy, z);
      const nearest = S.bvh.closestPointToPoint(point, {}, 0, gap + epsilon);
      if (!nearest || nearest.distance >= gap - epsilon) return radius;

      const delta = point.sub(nearest.point);
      const distance = delta.length();
      const cosine = distance > epsilon ? Math.max(.15, (delta.x * dx + delta.y * dy) / distance) : .25;
      radius += (gap - distance + epsilon) / cosine;
    }

    throw Error('Не выдерживается зазор по скану.');
  }

  function relaxedTempleRadius(originalRadius) {
    return originalRadius;
  }

  function lobe(phi, location, width) {
    const distance = angularDistance(phi, location);
    const inner = width * .42;
    if (distance >= width) return 0;
    if (distance <= inner) return 1;
    return 1 - smooth((distance - inner) / (width - inner));
  }

  function baseTempleProfile(distance, width, roundness = value('templeRoundness', 80) / 100) {
    const u = Math.abs(distance) / Math.max(width, 1e-9);
    return u >= 1 ? 0 : lerp(lobe(u, 0, 1), (1 - u * u) ** 3, roundness);
  }

  function makeTempleShoulder(location, width, radius, requested, front) {
    if (requested <= 0) return null;

    const join = width * .5;
    const limit = front
      ? Math.max(join, Math.abs(location) - rad(2))
      : Math.max(join, Math.min(rad(55), Math.PI - Math.abs(location) - rad(4)));
    const available = limit - join;
    if (available <= width * 1e-4) return null;

    let span = Math.min(available, Math.max(width - join, requested / Math.max(radius, S.size * .01)));
    const h = width * .001;
    const y = baseTempleProfile(join, width);
    const plus = baseTempleProfile(join + h, width);
    const minus = baseTempleProfile(join - h, width);
    const first = (plus - minus) / (2 * h);
    const second = (plus - 2 * y + minus) / (h * h);

    for (let i = 0; i < 48; i++) {
      const endFirst = -first * span;
      const endSecond = second * span * span;
      const p4 = y - endFirst / 5;
      const p3 = y - 2 * endFirst / 5 + endSecond / 20;

      if (Number.isFinite(p3) && Number.isFinite(p4) && p3 >= 0 && p4 >= p3 && y >= p4) {
        return { join, span, outer: join + span, p3, p4, p5: y };
      }

      span *= .9;
    }

    return null;
  }

  function makeTempleFrontProfile(location, width, radius) {
    return makeTempleShoulder(location, width, radius, 26, true);
  }

  function shoulderValue(distance, width, profile, roundness) {
    if (!profile || distance <= profile.join) return baseTempleProfile(distance, width, roundness);
    if (distance >= profile.outer) return 0;

    const t = clamp((profile.outer - distance) / profile.span, 0, 1);
    const u = 1 - t;

    return 10 * u * u * t * t * t * profile.p3 +
      5 * u * t * t * t * t * profile.p4 + t * t * t * t * t * profile.p5;
  }

  function templeLobe(phi, location, width, front = null, ear = null, roundness) {
    const delta = signedAngularDistance(phi, location);
    const distance = -(location >= 0 ? 1 : -1) * delta;
    return distance >= 0
      ? shoulderValue(distance, width, front, roundness)
      : shoulderValue(-distance, width, ear, roundness);
  }

  function templeArcOffset() {
    return 0;
  }

  function surfaceBendSettings() {
    return {
      left: rad(value('leftSurfaceBend', 0)),
      right: rad(value('rightSurfaceBend', 0)),
      neck: rad(value('neckSurfaceBend', 0)),
      tiltX: rad(value('neckTiltX', 0)),
      leftTwist: rad(value('leftTempleTwist', 0)),
      rightTwist: rad(value('rightTempleTwist', 0)),
      start: clamp(value('lowerSurfaceBendStart', 20) / 100, 0, .8),
      softness: clamp(value('lowerSurfaceBendSoftness', 16) / 100, 0, .5)
    };
  }

  function templeConvergenceSettings() {
    return {
      leftConvergence: value('leftTempleConvergence', 8),
      rightConvergence: value('rightTempleConvergence', 8),
      leftBend: value('leftSurfaceBend', 0),
      rightBend: value('rightSurfaceBend', 0),
      start: clamp(value('lowerSurfaceBendStart', 20) / 100, 0, .8),
      horizontalRibs: true,
      planarProjection: false
    };
  }

  function linearBendInset(distance, depth, angle, start, softness) {
    if (!(depth > 0) || Math.abs(angle) < 1e-10) return 0;

    const x = Math.max(0, distance - depth * start);
    if (x <= 0) return 0;

    const transition = Math.min(depth * (1 - start), Math.max(0, depth * softness));
    let effective = x;

    if (transition > 1e-9) {
      if (x < transition) {
        const u = x / transition;
        effective = transition * (2.5 * u ** 4 - 3 * u ** 5 + u ** 6);
      } else {
        effective = x - transition * .5;
      }
    }

    return Math.tan(clamp(angle, -rad(75), rad(75))) * effective;
  }

  function circularSurfaceInset(t, depth, angle, start = 0, softness = 0) {
    if (!(depth > 0) || Math.abs(angle) < 1e-9) return 0;

    const beginning = clamp(start, 0, .95);
    const u = clamp((t - beginning) / Math.max(1 - beginning, 1e-6), 0, 1);
    if (u <= 0) return 0;

    const sine = Math.sin(clamp(Math.abs(angle), 0, rad(75)));
    if (sine < 1e-9) return 0;

    const radius = depth * (1 - beginning) / sine;
    const q = u * sine;
    let inset = radius * q * q / (1 + Math.sqrt(Math.max(0, 1 - q * q)));
    if (softness > 1e-6) inset *= smooth(u / clamp(softness, 1e-6, .95));

    return Math.sign(angle) * inset;
  }

  function applyLowerSurfaceBend(point, column, top, bottomZ, center, settings) {
    const weight = column.surfaceNeckWeight ?? column.neckWeight;
    if (weight <= 0) return point;

    const reference = Number.isFinite(column.neckReferenceBottom)
      ? column.neckReferenceBottom
      : bottomZ;
    const depth = top.z - reference;
    if (depth <= S.size * 1e-9) return point;

    const inset = circularSurfaceInset(
      clamp((top.z - point.z) / depth, 0, 1),
      depth, settings.neck, settings.start, settings.softness
    ) * weight;

    if (Math.abs(inset) < 1e-10) return point;

    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const radius = Math.hypot(dx, dy);
    const target = radius - inset;

    if (!Number.isFinite(target) || radius <= S.size * 1e-9 ||
      target <= Math.max(2, S.size * .015) || target > S.size * 3) {
      throw Error('Слишком большой изгиб шейной поверхности.');
    }

    point.x = center.x + dx * target / radius;
    point.y = center.y + dy * target / radius;

    return point;
  }

  function applyTempleTwist(point, column, frames, settings) {
    const left = Math.max(0, column.leftWeight ?? 0);
    const right = Math.max(0, column.rightWeight ?? 0);
    const total = left + right;
    if (total <= 1e-12) return point;

    const { x, y } = point;
    let offsetX = 0;
    let offsetY = 0;

    for (const side of SIDES) {
      const weight = (side === 'left' ? left : right) / total;
      if (weight <= 1e-12) continue;

      const frame = frames[side];
      const requested = settings[`${side}Twist`] ?? 0;
      if (!frame?.anchor || Math.abs(requested) < 1e-12) continue;

      const depth = Math.max(frame.depth, 1e-9);
      const fraction = clamp((frame.topZ - point.z) / depth, 0, 1);
      const start = clamp(settings.start ?? 0, 0, .95);
      const progress = clamp((fraction - start) / Math.max(1 - start, 1e-9), 0, 1);
      const angle = requested * smooth(progress);
      if (Math.abs(angle) < 1e-12) continue;

      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const dx = x - frame.anchor.x;
      const dy = y - frame.anchor.y;
      const rotatedX = frame.anchor.x + dx * cosine - dy * sine;
      const rotatedY = frame.anchor.y + dx * sine + dy * cosine;
      offsetX += (rotatedX - x) * weight;
      offsetY += (rotatedY - y) * weight;
    }

    point.x = x + offsetX;
    point.y = y + offsetY;

    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw Error('Некорректный поворот нижнего края височного элемента.');
    }

    return point;
  }

  function neckTiltModel(data) {
    const { neckSeamLevel: seam, neckArcLevels: levels } = data;
    const knots = [0, ...levels.map(z => seam - z)];
    const angles = [0, ...data.neckArcSettings.map(arc => rad(clamp(data.neckTiltX + arc.TiltX, -75, 75)))];
    const amount = data.neckProfileSmooth / 100;
    const angleSeries = boundedSeries(angles, knots, amount, 0);
    const pivotSeries = boundedSeries(data.neckArcPivotYs, knots, amount, 0);

    function transform(point, weight) {
      if (weight <= 0) return point;

      const depth = Math.max(0, seam - point.z);
      const angle = evaluateBoundedSeries(angleSeries, depth);
      if (Math.abs(angle) < 1e-12) return point;

      const pivotY = evaluateBoundedSeries(pivotSeries, depth);
      const dy = point.y - pivotY;
      point.y = pivotY + dy * Math.cos(angle);
      point.z += dy * Math.sin(angle);

      if (!finitePoint(point)) throw Error('Некорректный наклон шейного профиля по оси X.');
      return point;
    }

    data.neckArcPlanes = levels.map((z, i) => {
      const angle = angles[i + 1];
      const point = V(data.hullCenter.x, data.neckArcPivotYs[i + 1], z);
      const normal = V(0, -Math.sin(angle), Math.cos(angle));

      return {
        point, normal, constant: normal.dot(point), angle,
        tiltX: angle * 180 / Math.PI,
        horizontal: Math.abs(angle) < 1e-10,
        controlIndex: i + 1
      };
    });

    data.neckArcParallel = angles.slice(2).every(angle => Math.abs(angle - angles[1]) < 1e-10);
    data.neckArcHorizontal = data.neckArcPlanes.every(plane => plane.horizontal);
    data.neckArcTiltDegrees = angles.slice(1).map(angle => angle * 180 / Math.PI);
    data.neckTiltApplied = true;

    if (data.surfaceBend) {
      data.surfaceBend.tiltXDegrees = data.neckTiltX;
      data.surfaceBend.preservesZ = data.neckArcHorizontal;
    }

    data.paramNormals = null;
    return transform;
  }

  function applyNeckArcTilt(data) {
    if (!data.lowerActive || data.neckTiltApplied) return data;

    data.lowerOriginalZ = data.points.map(point => point.z);
    const transform = neckTiltModel(data);

    for (let i = data.upperVertexCount; i < data.points.length; i++) {
      transform(data.points[i], data.lowerVertexNeckWeights[i] ?? 0);
    }

    return data;
  }

  function lowerSettings() {
    const templeAngle = clamp(rad(value('templeAngle', 76)), rad(15), rad(150));
    const halfAngle = clamp(rad(value('rearWidth', 35) + value('rearBottomWidth', 37)), rad(20), rad(145));
    const transitionWidth = Math.min(rad(value('neckTransition', 20)), halfAngle * .65);
    const height = id => lerp(S.bounds.min.z, S.bounds.max.z, value(id) / 100);
    const flareWidth = clamp(value('templeFlareWidth', 180), 0, 400);
    const profileSmooth = clamp(value('neckProfileSmooth', 100) / 100, 0, 1);

    return {
      count: neckArcCount(),
      arcs: collectNeckArcSettings(),
      bend: surfaceBendSettings(),
      convergence: templeConvergenceSettings(),
      templeAngle,
      templeWidth: Math.max(rad(.5), rad(value('templeWidth', 14))),
      templeRoundness: value('templeRoundness', 80) / 100,
      halfAngle,
      transitionWidth,
      transitionStart: halfAngle - transitionWidth,
      gap: value('lowerGap', 0),
      continuationLength: Math.max(value('scanContinuation', 12), S.size * .01),
      contourSmooth: Math.max(2, value('neckContourSmooth', 14)),
      profileSmooth,
      edgeRound: Math.max(0, value('neckEdgeRound', 18)),
      earCornerRound: Math.max(0, value('lowerEarCornerRound', 16)),
      zRear: height('rearHeight'),
      zLeft: height('leftHeight'),
      zRight: height('rightHeight'),
      lowerExtension: Math.max(0, value('neckLowerExtension', 12)),
      requestedArcStep: Math.max(0, value('neckArcStep', 0)),
      bottomRound: value('templeBottomRound', 14),
      flareWidth,
      flareHeight: clamp(value('templeFlareHeight', 42) / 100, .10, .65),
      flareGain: Math.log1p(flareWidth / 100),
      rearFlare: value('rearFlare', 5),
      arcBend: value('neckArcBend', 4),
      arcFollow: value('neckArcFollow', 0),
      tiltX: value('neckTiltX', 0),
      earSpacing: value('neckEarCenterSpacing', 0),
      earOutward: value('neckEarOutward', 0),
      lowerRows: value('lowerRows', 14),
      lowerArcSmooth: value('lowerArcSmooth', 100),
      lowerScanTrim: value('lowerScanTrim', 40),
      density: clamp(Math.round(value('lowerRoundQuality', 2)), 1, 4),
      ribCount: clamp(Math.round(value('templeRibCount', 5)), 2, 24),
      skinFilter: skinFilterSettings()
    };
  }

  function ringPosition(angle, count) {
    return ((angle % TAU + TAU) % TAU) / TAU * count;
  }

  function sampleRing(points, angle, count) {
    const position = ringPosition(angle, count);
    const base = Math.floor(position);
    const i = base % count;
    return points[i].clone().lerp(points[(i + 1) % count], position - base);
  }

  function makeLowerReference(data, setup) {
    const { points, s } = data;
    const center = S.hullData.center;
    const radii = Array.from({ length: s.columns }, (_, i) =>
      Math.hypot(points[i].x - center.x, points[i].y - center.y)
    );

    const tangents = radii.map((radius, col) => {
      const next = points[s.columns + col];
      const dz = next.z - points[col].z;
      if (dz <= S.size * 1e-9) throw Error('Ряды верхней части пересекаются.');

      return (Math.hypot(next.x - center.x, next.y - center.y) - radius) / dz;
    });

    const referenceRadius = Math.max(S.size * .05, median(radii));
    const kernel = circularKernel(s.columns, setup.contourSmooth, referenceRadius);

    return {
      center, radii, tangents, referenceRadius, kernel,
      smoothRadii: filterCircular(radii, kernel),
      smoothTangents: filterCircular(tangents, kernel),
      sampleTop: angle => sampleRing(points, angle, s.columns)
    };
  }

  function makeLowerColumns(data, setup, ref) {
    const { points, s } = data;
    const { center, referenceRadius, sampleTop } = ref;
    const {
      templeAngle, templeWidth, templeRoundness, transitionStart, transitionWidth,
      halfAngle, bend, convergence, bottomRound
    } = setup;

    function makeFrame(location, bottomZ, convergenceMM, bendAngle) {
      const angle = location - Math.PI / 2;
      const normal = V(Math.cos(angle), Math.sin(angle), 0);
      const anchor = sampleTop(angle);

      return {
        angle, normal, anchor, plane: normal.dot(anchor),
        topZ: anchor.z, bottomZ,
        flareTopZ: anchor.z, flareBottomZ: bottomZ, flareActive: false,
        depth: Math.max(1, anchor.z - bottomZ),
        radius: Math.hypot(anchor.x - center.x, anchor.y - center.y),
        convergence: convergenceMM, bendAngle
      };
    }

    const frames = {
      left: makeFrame(templeAngle, setup.zLeft, convergence.leftConvergence, bend.left),
      right: makeFrame(-templeAngle, setup.zRight, convergence.rightConvergence, bend.right)
    };

    const profiles = SIDES.map((side, i) => {
      const location = i === 0 ? templeAngle : -templeAngle;
      return {
        location,
        bottom: side === 'left' ? setup.zLeft : setup.zRight,
        front: makeTempleFrontProfile(location, templeWidth, referenceRadius),
        ear: makeTempleShoulder(location, templeWidth, referenceRadius, 16, false)
      };
    });

    const angularRound = bottomRound / referenceRadius;
    const roundSamples = [];
    let total = 0;

    if (bottomRound > 0) {
      for (let i = 0; i <= 32; i++) {
        const u = i / 32 * 2 - 1;
        const weight = (1 - u * u) ** 3;
        if (weight <= 0) continue;

        roundSamples.push({ offset: u * angularRound, weight });
        total += weight;
      }
    }

    function templeDepthsAt(angle) {
      const phi = Math.atan2(Math.cos(angle), -Math.sin(angle));
      const { z } = sampleTop(angle);

      return profiles.map(({ location, bottom, front, ear }) =>
        Math.max(0, z - bottom) * templeLobe(phi, location, templeWidth, front, ear, templeRoundness)
      );
    }

    function roundedDepths(angle) {
      if (!total) return templeDepthsAt(angle);

      let left = 0;
      let right = 0;

      for (const { offset, weight } of roundSamples) {
        const [a, b] = templeDepthsAt(angle + offset);
        left += a * weight;
        right += b * weight;
      }

      return [left / total, right / total];
    }

    const columns = Array.from({ length: s.columns }, (_, col) => {
      const angle = col / s.columns * TAU;
      const rearDelta = signedAngularDistance(angle, Math.PI / 2);
      const rearDistance = Math.abs(rearDelta);
      const neck = rearDistance <= transitionStart;
      const neckWeight = neck ? 1 : rearDistance >= halfAngle
        ? 0
        : 1 - smooth((rearDistance - transitionStart) / transitionWidth);
      const [leftDepth, rightDepth] = roundedDepths(angle);
      const sum = leftDepth + rightDepth;
      const depth = Math.max(leftDepth, rightDepth);

      return {
        col, angle, neck, neckWeight, rearDelta, rearDistance,
        dx: Math.cos(angle), dy: Math.sin(angle),
        surfaceNeckWeight: neckWeight > 0 ? 1 : 0,
        templeDepth: depth < S.size * .0003 ? 0 : depth,
        leftWeight: sum > 1e-12 ? leftDepth / sum : 0,
        rightWeight: sum > 1e-12 ? rightDepth / sum : 0
      };
    });

    if (columns.filter(column => column.neck).length < 4) {
      throw Error('Недостаточно вершин для шейных дуг.');
    }

    for (const side of SIDES) {
      const frame = frames[side];
      let bottom = Infinity;
      let flareTop = Infinity;
      let flareBottom = Infinity;

      for (const column of columns) {
        if (!(column.templeDepth > 0 && column[`${side}Weight`] > .5)) continue;

        const topZ = points[column.col].z;
        const bottomZ = topZ - column.templeDepth;
        bottom = Math.min(bottom, bottomZ);

        if (column.neckWeight <= 0) {
          flareTop = Math.min(flareTop, topZ);
          flareBottom = Math.min(flareBottom, bottomZ);
        }
      }

      if (bottom !== Infinity) {
        frame.bottomZ = bottom;
        frame.depth = Math.max(1, frame.topZ - bottom);
      }

      if (flareTop !== Infinity) {
        frame.flareTopZ = flareTop;
        frame.flareBottomZ = flareBottom;
        frame.flareActive = flareTop - flareBottom > 1;
      }
    }

    return { columns, frames };
  }

  function makeNeckControls(data, setup, ref, columns) {
    const { points, s } = data;
    const { center, radii, tangents, smoothRadii, smoothTangents, referenceRadius, kernel, sampleTop } = ref;
    const {
      count, arcs, zRear, requestedArcStep, lowerExtension, tiltX, profileSmooth,
      templeAngle, halfAngle, transitionStart, continuationLength, gap
    } = setup;

    let seamLevel = Infinity;
    for (const column of columns) {
      if (column.neckWeight > 0) seamLevel = Math.min(seamLevel, points[column.col].z);
    }

    const baseDepth = Math.max(S.size * .02, seamLevel - zRear);
    const spacing = requestedArcStep > 0 ? requestedArcStep : baseDepth / count;
    const extensionPerArc = lowerExtension / count;
    const levels = [seamLevel];
    let nominal = seamLevel;

    for (const arc of arcs) {
      const localSpacing = arc.Spacing > 0 ? arc.Spacing : spacing;
      nominal -= localSpacing + extensionPerArc;
      const z = nominal + arc.Z;

      if (z >= levels.at(-1) - Math.max(S.size * 1e-5, .05)) {
        throw Error(
          `Дуга ${arc.index} должна находиться ниже предыдущей. ` +
          'Увеличьте шаг или уменьшите поправку высоты.'
        );
      }

      levels.push(z);
      Object.assign(arc, {
        z,
        fraction: arc.index / count,
        effectiveSpacing: localSpacing + extensionPerArc,
        effectiveTiltX: clamp(tiltX + arc.TiltX, -75, 75)
      });
    }

    const bottomZ = levels.at(-1);
    for (const column of columns) column.neckReferenceBottom = bottomZ;

    const knots = levels.map(z => seamLevel - z);
    const atDepth = values => boundedSeries(values, knots, profileSmooth, 0);
    const widthSeries = atDepth([1, ...arcs.map(arc => arc.Width / 100)]);
    const horizontalWidthSeries = atDepth([1, ...arcs.map(arc => arc.HorizontalWidth / 100)]);
    const horizontalCenterSeries = atDepth([center.x, ...arcs.map(arc => center.x + arc.X)]);
    const angularAnchor = clamp(
      Math.max(Math.PI - templeAngle, halfAngle + rad(16), transitionStart + rad(22)),
      transitionStart + rad(8),
      Math.PI - rad(3)
    );

    function angleMapper(z) {
      if (z >= seamLevel) return column => column.angle;

      const width = clamp(evaluateBoundedSeries(widthSeries, Math.max(0, seamLevel - z)), .4, 1.8);
      const target = clamp(
        transitionStart * width,
        rad(2),
        Math.min(angularAnchor - rad(3), transitionStart + (angularAnchor - transitionStart) * .48)
      );

      return ({ angle, rearDelta, rearDistance: distance }) => {
        if (distance >= angularAnchor) return angle;

        const weight = distance <= transitionStart
          ? smooth(distance / Math.max(transitionStart, 1e-9))
          : 1 - smooth((distance - transitionStart) / Math.max(angularAnchor - transitionStart, 1e-9));
        const mapped = distance + (target - transitionStart) * weight;

        return Math.PI / 2 + Math.sign(rearDelta) * mapped;
      };
    }

    const ringKernel = circularKernel(s.columns, setup.contourSmooth * .55, referenceRadius);
    const controlRings = arcs.map(arc => {
      const { index, z } = arc;
      const mappedAngle = angleMapper(z);
      const phase = smooth(index / count);
      const follow = clamp((arc.Follow < 0 ? setup.arcFollow : arc.Follow) / 100, 0, 1);
      const directions = columns.map(column => {
        const angle = mappedAngle(column);
        return { dx: Math.cos(angle), dy: Math.sin(angle) };
      });

      const ringRadii = columns.map(({ col, neckWeight }) => {
        const tangent = clamp(smoothTangents[col], -.45, .45);
        const distance = Math.max(0, points[col].z - z);
        const base = Math.max(
          S.size * .025, continuationRadius(smoothRadii[col], tangent, distance, continuationLength)
        );

        if (follow <= 0) return base;

        const { dx, dy } = directions[col];
        const scanned = sampleFilteredSkin(z, dx, dy, setup.skinFilter);
        if (scanned !== null) return lerp(base, scanned, follow);

        if (neckWeight > 0) data.extrapolatedVertices++;
        return base;
      });

      const filtered = filterCircular(ringRadii, kernel);
      const localBend = arc.Bend + setup.arcBend * phase;
      const ring = columns.map(({ col, rearDelta }) => {
        const radius = filtered[col] + gap + arc.Radius + setup.rearFlare * phase;
        if (radius <= S.size * .005) throw Error(`Радиальный отступ дуги ${index} слишком мал.`);

        const normalized = clamp(Math.abs(rearDelta) / Math.max(halfAngle, 1e-9), 0, 1);
        const { dx, dy } = directions[col];

        return V(
          center.x + radius * dx + arc.X,
          center.y + radius * dy + localBend * (1 - normalized * normalized) ** 3 + arc.Y,
          z
        );
      });

      return filterControlRing(ring, ringKernel);
    });

    const pivotYs = [
      sampleTop(Math.PI / 2).y,
      ...controlRings.map(ring => sampleRing(ring, Math.PI / 2, s.columns).y)
    ];

    const series = columns.map(({ col, neckWeight, dx, dy }) => {
      if (neckWeight <= 0) return null;

      const top = points[col];
      const control = [top, ...controlRings.map(ring => ring[col])];
      const profileKnots = control.map(point => top.z - point.z);

      return {
        knots: profileKnots,
        xSeries: boundedSeries(control.map(point => point.x), profileKnots, profileSmooth, -tangents[col] * dx),
        ySeries: boundedSeries(control.map(point => point.y), profileKnots, profileSmooth, -tangents[col] * dy)
      };
    });

    return {
      levels, bottomZ, seamLevel, spacing, pivotYs, series,
      horizontalWidthSeries, horizontalCenterSeries
    };
  }

  function makeLowerBoundary(data, setup, ref, columns, neck) {
    const { points } = data;
    const { earCornerRound, transitionStart, halfAngle } = setup;
    const { referenceRadius } = ref;
    const { levels, bottomZ } = neck;
    const bottomLevels = columns.map(column =>
      lerp(points[column.col].z - column.templeDepth, bottomZ, column.neckWeight)
    );

    const rawBottomLevels = bottomLevels.slice();
    let maximumBoundaryMovement = 0;

    function setBottom(col, next) {
      maximumBoundaryMovement = Math.max(maximumBoundaryMovement, Math.abs(next - bottomLevels[col]));
      bottomLevels[col] = next;
    }

    if (earCornerRound > 0) {
      const filtered = gaussianCircular(rawBottomLevels, earCornerRound * .3, referenceRadius);
      const support = earCornerRound * 2;

      for (const { col, neckWeight, rearDistance } of columns) {
        if (neckWeight <= 0) continue;

        const distance = Math.abs(rearDistance - transitionStart) * referenceRadius;
        if (distance >= support) continue;

        const mask = 1 - smooth(distance / Math.max(support, 1e-9));
        setBottom(col, clamp(lerp(rawBottomLevels[col], filtered[col], mask), bottomZ, points[col].z));
      }
    }

    const firstArcZ = levels[1];
    const heightEpsilon = Math.max(1e-7, S.size * 1e-8);

    for (const side of [-1, 1]) {
      const sideColumns = columns.filter(column =>
        column.surfaceNeckWeight > 0 && Math.sign(column.rearDelta) === side
      ).sort((a, b) => b.rearDistance - a.rearDistance);

      if (sideColumns.length < 3) continue;

      let before = { distance: halfAngle, progress: 0 };
      let after = null;

      for (const { col, rearDistance } of sideColumns) {
        const topZ = points[col].z;
        const firstDepth = topZ - firstArcZ;
        if (firstDepth <= heightEpsilon) continue;

        const sample = { distance: rearDistance, progress: (topZ - bottomLevels[col]) / firstDepth };

        if (before.progress < 1 && sample.progress >= 1) {
          after = sample;
          break;
        }

        before = sample;
      }

      if (!after) continue;

      const progressSpan = after.progress - before.progress;
      if (progressSpan <= 1e-10) continue;

      const joinDistance = lerp(before.distance, after.distance, (1 - before.progress) / progressSpan);
      const angularSpan = halfAngle - joinDistance;
      if (angularSpan <= 1e-8) continue;

      const distancePerProgress = (after.distance - before.distance) / progressSpan;
      const endSlope = -distancePerProgress / angularSpan;
      if (!Number.isFinite(endSlope) || endSlope <= 0) continue;

      for (const { col, rearDistance } of sideColumns) {
        if (rearDistance <= joinDistance) continue;

        const topZ = points[col].z;
        const firstDepth = topZ - firstArcZ;
        if (firstDepth <= heightEpsilon) continue;

        const t = clamp((halfAngle - rearDistance) / angularSpan, 0, 1);
        const denominator = (1 - t) + endSlope * t;
        const progress = denominator > 1e-12 ? endSlope * t / denominator : 1;
        setBottom(col, clamp(topZ - firstDepth * progress, firstArcZ, topZ));
      }
    }

    const minimumLowerDepth = Math.max(.1, S.size * 1e-3);
    const depths = bottomLevels.map((z, col) => {
      const depth = points[col].z - z;
      if (!Number.isFinite(depth) || depth < -S.size * 1e-8) {
        throw Error(`Некорректная глубина нижнего столбца ${col}.`);
      }

      if (depth <= minimumLowerDepth) {
        bottomLevels[col] = points[col].z;
        return 0;
      }

      return depth;
    });

    return { bottomLevels, rawBottomLevels, maximumBoundaryMovement, minimumLowerDepth, depths };
  }

  function makeLowerSampler(data, setup, ref, frames, neck, boundary) {
    const { points } = data;
    const { center, radii, tangents, smoothRadii, smoothTangents, referenceRadius } = ref;
    const { bend, continuationLength, contourSmooth, gap, flareGain, flareHeight, templeAngle,
      halfAngle, edgeRound, earSpacing, earOutward, transitionStart } = setup;
    const { levels, bottomZ, seamLevel, series, horizontalWidthSeries, horizontalCenterSeries } = neck;
    const lastSpan = levels.at(-2) - bottomZ;
    const edgeSpan = Math.min(edgeRound, lastSpan * .65);
    const edgeInset = Math.min(edgeRound * .2, referenceRadius * .06, lastSpan * .12);
    const profileLength = Math.max(8, Math.min(22, frames.left.depth * .25), continuationLength);
    const blendLength = Math.max(8, Math.min(24, contourSmooth * 1.4));
    const minRadius = Math.max(2, S.size * .015);
    const sideStart = Math.max(rad(5), transitionStart * .35);
    const sideFull = Math.max(sideStart + rad(2), transitionStart);

    function frameScale(frame, z) {
      const distance = Math.max(0, frame.topZ - z);
      const inset = frame.convergence * smooth(clamp(distance / frame.depth, 0, 1)) +
        linearBendInset(distance, frame.depth, frame.bendAngle, bend.start, bend.softness);
      return 1 - inset / Math.max(frame.radius, 1);
    }

    function flaredAngle(angle, z) {
      if (flareGain <= 0) return angle;

      for (const side of SIDES) {
        const frame = frames[side];
        if (!frame.flareActive || z >= frame.flareTopZ) continue;

        const delta = signedAngularDistance(angle, frame.angle);
        const distance = Math.abs(delta);
        if (distance <= 1e-10) continue;

        const rear = delta * (side === 'left' ? 1 : -1) > 0;
        const limit = Math.min(rad(60), rear ? Math.PI - templeAngle - halfAngle : templeAngle);
        if (limit <= rad(1) || distance >= limit) continue;

        const t = clamp((frame.flareTopZ - z) / (frame.flareTopZ - frame.flareBottomZ), 0, 1);
        const start = 1 - flareHeight;
        const flare = smooth((t - start) / (flareHeight * .65));
        const waist = smooth(t / .32) * (1 - smooth((t - .54) / .30));
        const strength = flareGain * flare - Math.min(.45, flareGain * .42) * waist * (1 - flare);
        const u = distance / limit;
        const mapped = u / (u + (1 - u) * Math.exp(-strength * (1 - u)));

        return frame.angle + Math.sign(delta) * limit * mapped;
      }

      return angle;
    }

    function templePoint(column, z, distance) {
      const { col, leftWeight, rightWeight } = column;
      const blend = smooth(distance / blendLength);
      const base = lerp(radii[col], smoothRadii[col], blend * .75);
      const tangent = lerp(tangents[col], smoothTangents[col], blend);
      let radius = continuationRadius(base, tangent, distance, profileLength);

      radius += gap * smooth(distance / Math.max(4, profileLength));

      if (leftWeight + rightWeight > 1e-12) {
        radius *= frameScale(frames.left, z) * leftWeight + frameScale(frames.right, z) * rightWeight;
      }

      if (!Number.isFinite(radius) || radius <= minRadius || radius > S.size * 3) {
        throw Error('Слишком большое сведение или наклон виска.');
      }

      const angle = flaredAngle(column.angle, z);
      return applyTempleTwist(
        V(center.x + radius * Math.cos(angle), center.y + radius * Math.sin(angle), z),
        column, frames, bend
      );
    }

    function neckPoint(column, z, depth) {
      const curve = series[column.col];
      if (!curve) throw Error('Не найден профиль шейной поверхности.');

      const point = V(
        evaluateBoundedSeries(curve.xSeries, depth),
        evaluateBoundedSeries(curve.ySeries, depth),
        z
      );

      if (edgeRound > 0 && edgeSpan > S.size * 1e-9) {
        const u = clamp((z - bottomZ) / edgeSpan, 0, 1);
        const inset = edgeInset * (1 - u) ** 3;
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        const radius = Math.hypot(dx, dy);

        if (radius > inset + minRadius) {
          point.x -= dx / radius * inset;
          point.y -= dy / radius * inset;
        }
      }

      if (!finitePoint(point)) throw Error('Некорректный шейный профиль.');
      return point;
    }

    function shapeEar(point, column, top) {
      const distance = column.rearDistance;
      if (distance >= halfAngle) return;

      const sideWeight = smooth((distance - sideStart) / Math.max(sideFull - sideStart, 1e-9));
      if (sideWeight <= 1e-10) return;

      const firstDepth = Math.max(top.z - levels[1], S.size * 1e-6);
      const depth = Math.max(0, top.z - point.z);
      const u = clamp(depth / firstDepth, 0, 1);
      const side = -Math.sign(column.rearDelta);
      point.x += side * earSpacing * .5 * sideWeight * smooth(u);

      if (Math.abs(earOutward) <= 1e-10 || depth <= 0 || depth >= firstDepth) return;

      const envelope = 64 * u * u * u * (1 - u) ** 3;
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const radius = Math.hypot(dx, dy);

      if (radius <= minRadius) {
        throw Error(
          'Ушной переход слишком близко к центру шлема. ' +
          'Увеличьте расстояние между боковыми участками.'
        );
      }

      const target = radius + earOutward * sideWeight * envelope;
      if (!Number.isFinite(target) || target <= minRadius) {
        throw Error(
          'Слишком сильный прогиб ушного перехода внутрь. ' +
          'Приблизьте выпуклость к нулю.'
        );
      }

      const factor = target / radius;
      point.x = center.x + dx * factor;
      point.y = center.y + dy * factor;
    }

    return (column, z) => {
      const top = points[column.col];
      const distance = top.z - z;
      if (distance <= S.size * 1e-12) return top.clone();

      const isNeck = column.surfaceNeckWeight > 0;
      const point = isNeck ? neckPoint(column, z, distance) : templePoint(column, z, distance);

      applyLowerSurfaceBend(point, column, top, boundary.bottomLevels[column.col], center, bend);

      if (isNeck) {
        const depth = Math.max(0, seamLevel - z);
        const factor = evaluateBoundedSeries(horizontalWidthSeries, depth);
        const pivotX = evaluateBoundedSeries(horizontalCenterSeries, depth);
        point.x = pivotX + (point.x - pivotX) * factor;
        shapeEar(point, column, top);
      }

      if (!finitePoint(point)) throw Error('Некорректная форма ушного перехода.');
      return point;
    };
  }

  function makeLowerSampling(data, setup, columns, neck, boundary) {
    const { points, s } = data;
    const { count, lowerRows, density, ribCount, edgeRound } = setup;
    const { levels, seamLevel, bottomZ } = neck;
    const { depths, bottomLevels, minimumLowerDepth } = boundary;
    let deepest = seamLevel - bottomZ;
    let maximumTop = -Infinity;
    let minimumBottom = Infinity;
    let templeTop = Infinity;
    let templeBottom = Infinity;
    let hasTemple = false;

    for (const { col, neckWeight, templeDepth } of columns) {
      const top = points[col].z;
      const bottom = bottomLevels[col];
      deepest = Math.max(deepest, depths[col]);
      maximumTop = Math.max(maximumTop, top);
      minimumBottom = Math.min(minimumBottom, bottom);

      if (depths[col] > 0 && neckWeight <= 0 && templeDepth > 0) {
        hasTemple = true;
        templeTop = Math.min(templeTop, top);
        templeBottom = Math.min(templeBottom, bottom);
      }
    }

    const requestedStep = clamp(1.6 / density, .4, 1.2);
    const rowsPerArc = Math.max(4, Math.ceil(Math.max(lowerRows, deepest / requestedStep, count * 4, 48) / count));
    const rows = rowsPerArc * count;

    if (rows > 1600) {
      throw Error(
        'Слишком высокая плотность нижней сетки. ' +
        'Уменьшите вынос вниз, шаг или плотность скруглений.'
      );
    }

    const templeArcLevels = hasTemple && templeTop - templeBottom > minimumLowerDepth
      ? Array.from({ length: ribCount }, (_, i) => lerp(templeTop, templeBottom, (i + 1) / (ribCount + 1)))
      : [];

    const meshStep = Math.max(.4, Math.min(requestedStep, deepest / Math.max(48, lowerRows)));
    const regularCount = Math.ceil((maximumTop - minimumBottom) / meshStep);

    if (regularCount > 1800) {
      throw Error('Слишком много горизонтальных сечений. Уменьшите высоту нижнего элемента.');
    }

    const commonLevels = [...levels.slice(1), ...templeArcLevels];

    for (let i = 1; i < regularCount; i++) commonLevels.push(maximumTop - i * meshStep);

    if (edgeRound > 0) {
      const span = Math.min(edgeRound, (levels.at(-2) - bottomZ) * .65);
      for (let i = 1; i < 24; i++) commonLevels.push(bottomZ + span * i / 24);
    }

    commonLevels.sort((a, b) => b - a);

    const epsilon = Math.max(1e-7, S.size * 1e-8);
    const uniqueLevels = [];

    for (const z of commonLevels) {
      if (!uniqueLevels.length || Math.abs(z - uniqueLevels.at(-1)) > epsilon) uniqueLevels.push(z);
    }

    return { rows, rowsPerArc, uniqueLevels, templeArcLevels, epsilon, columns: s.columns };
  }

  function triangulateLowerStrip(points, indices, left, right) {
    const clean = chain => chain.filter((index, i) => i === 0 || index !== chain[i - 1]);
    const a = clean(left);
    const b = clean(right);
    if (!a.length || !b.length) return;

    const epsilon = Math.max(1e-8, S.size * 1e-9);
    let i = 0;
    let j = 0;

    function add(u, v, w) {
      if (u !== v && v !== w && w !== u) {
        appendTriangle(points, indices, u, v, w, 'Вырожденный нижний переход.');
      }
    }

    while (i < a.length - 1 || j < b.length - 1) {
      if (i === a.length - 1) {
        add(a[i], b[j + 1], b[j]);
        j++;
      } else if (j === b.length - 1) {
        add(a[i], a[i + 1], b[j]);
        i++;
      } else {
        const za = points[a[i + 1]].z;
        const zb = points[b[j + 1]].z;

        if (Math.abs(za - zb) <= epsilon) {
          appendCell(points, indices, a[i], b[j], a[i + 1], b[j + 1], true);
          i++;
          j++;
        } else if (za > zb) {
          add(a[i], a[i + 1], b[j]);
          i++;
        } else {
          add(a[i], b[j + 1], b[j]);
          j++;
        }
      }
    }
  }

  function meshLower(data, setup, ref, columns, neck, boundary, sampling, pointAtHeight, triangulate) {
    const { points, indices } = data;
    const { center, radii } = ref;
    const { depths, bottomLevels } = boundary;
    const { rows, epsilon, uniqueLevels } = sampling;
    const chains = new Array(columns.length);
    const grid = Array.from({ length: rows + 1 }, () => new Array(columns.length));
    grid[0] = columns.map(column => column.col);
    const vertexNeckWeights = new Array(points.length).fill(0);
    let maximumInset = 0;

    function rowHeight(column, row, topZ, bottomZ) {
      if (!column.neck) return lerp(topZ, bottomZ, row / rows);

      const position = row / rows * setup.count;
      const segment = Math.min(setup.count - 1, Math.floor(position));
      const knots = neck.series[column.col].knots;

      return Math.max(bottomZ, topZ - lerp(knots[segment], knots[segment + 1], position - segment));
    }

    for (const column of columns) {
      const { col, surfaceNeckWeight } = column;
      const topZ = points[col].z;
      const bottomZ = bottomLevels[col];
      const chain = [col];
      chains[col] = chain;

      if (!depths[col]) {
        for (let row = 1; row <= rows; row++) grid[row][col] = col;
        continue;
      }

      let previousZ = topZ;

      function addHeight(z) {
        if (previousZ - z <= epsilon * .25) return;

        const point = pointAtHeight(column, z);
        if (!finitePoint(point)) throw Error('Некорректная нижняя поверхность.');
        if (point.z >= previousZ - S.size * 1e-12) throw Error(`Нарушен порядок высот столбца ${col}.`);

        const radial = Math.hypot(point.x - center.x, point.y - center.y);
        maximumInset = Math.max(maximumInset, Math.abs(radii[col] - radial));
        chain.push(points.length);
        points.push(point);
        vertexNeckWeights.push(surfaceNeckWeight);
        previousZ = point.z;
      }

      for (const z of uniqueLevels) {
        if (z >= topZ - epsilon) continue;
        if (z <= bottomZ + epsilon) break;
        addHeight(z);
      }

      addHeight(bottomZ);

      let selected = 0;
      for (let row = 1; row <= rows; row++) {
        const target = rowHeight(column, row, topZ, bottomZ);

        while (selected + 1 < chain.length &&
          Math.abs(points[chain[selected + 1]].z - target) < Math.abs(points[chain[selected]].z - target)) {
          selected++;
        }

        grid[row][col] = chain[selected];
      }

      grid[rows][col] = chain.at(-1);
    }

    const lowerFaceRegions = [];

    for (let col = 0; col < columns.length; col++) {
      const next = (col + 1) % columns.length;
      if (!triangulate || (!depths[col] && !depths[next])) continue;

      const start = indices.length;
      triangulateLowerStrip(points, indices, chains[col], chains[next]);

      const left = columns[col];
      const right = columns[next];
      const region = left.neck && right.neck
        ? 'neck'
        : left.surfaceNeckWeight <= 0 && right.surfaceNeckWeight <= 0 ? 'temple' : 'transition';

      for (let offset = start; offset < indices.length; offset += 3) lowerFaceRegions.push(region);
    }

    return { grid, chains, vertexNeckWeights, lowerFaceRegions, maximumInset };
  }

  function appendLower(data, { preview = false, triangulate = true, tilt = true } = {}) {
    const setup = lowerSettings();
    const ref = makeLowerReference(data, setup);
    const { columns, frames } = makeLowerColumns(data, setup, ref);
    const neck = makeNeckControls(data, setup, ref, columns);
    const boundary = makeLowerBoundary(data, setup, ref, columns, neck);
    const sampling = makeLowerSampling(data, setup, columns, neck, boundary);
    const sampler = makeLowerSampler(data, setup, ref, frames, neck, boundary);
    const mesh = preview
      ? { grid: [], chains: [], vertexNeckWeights: [], lowerFaceRegions: [], maximumInset: 0 }
      : meshLower(data, setup, ref, columns, neck, boundary, sampling, sampler, triangulate);

    Object.assign(data, {
      lowerGrid: mesh.grid,
      lowerChains: mesh.chains,
      lowerDepths: boundary.depths,
      lowerBottomLevels: boundary.bottomLevels.slice(),
      lowerRawBottomLevels: boundary.rawBottomLevels,
      lowerIntervals: sampling.rows,
      lowerActive: boundary.depths.some(depth => depth > 0),
      lowerVertexNeckWeights: mesh.vertexNeckWeights,
      lowerFaceRegions: mesh.lowerFaceRegions,
      neckArcGenerated: true,
      neckArcRows: Array.from({ length: setup.count }, (_, i) => (i + 1) * sampling.rowsPerArc),
      neckArcSettings: setup.arcs,
      neckArcColumns: columns.map(column => column.neck),
      neckSurfaceColumns: columns.map(column => column.surfaceNeckWeight > 0),
      neckTransitionColumns: columns.map(column => !column.neck && column.neckWeight > 0),
      neckTransitionWeights: columns.map(column => column.neckWeight),
      neckSurfaceWeights: columns.map(column => column.surfaceNeckWeight),
      neckArcLevels: neck.levels.slice(1),
      neckArcParallel: true,
      neckArcHorizontal: true,
      neckArcFollow: setup.arcFollow,
      neckArcStep: setup.requestedArcStep,
      neckArcEffectiveStep: neck.spacing,
      neckLowerExtension: setup.lowerExtension,
      neckElementDepth: neck.seamLevel - neck.bottomZ,
      neckSeamLevel: neck.seamLevel,
      neckAngularWidths: setup.arcs.map(arc => arc.Width),
      neckHorizontalWidths: setup.arcs.map(arc => arc.HorizontalWidth),
      neckHorizontalWidthAxis: 'X',
      neckHorizontalWidthIndependent: true,
      neckTiltX: setup.tiltX,
      neckArcPivotYs: neck.pivotYs,
      neckTiltApplied: false,
      neckUnderEarProfile: true,
      neckContourSmooth: setup.contourSmooth,
      neckProfileSmooth: setup.profileSmooth * 100,
      neckProfileContinuity: 'C1-bounded',
      neckEdgeRound: setup.edgeRound,
      neckEdgeProfile: 'radial-inset',
      neckCutoutMode: 'unblended-surface-boundary-clipping',
      neckTransitionDeformsArcs: false,
      neckArcsReachCutout: true,
      lowerArcSmooth: setup.lowerArcSmooth,
      lowerScanTrim: setup.lowerScanTrim,
      templeConvergence: setup.convergence,
      templeFrames: frames,
      templeArcLevels: sampling.templeArcLevels,
      templeRibCount: setup.ribCount,
      templeRibsHorizontal: true,
      templeProfile: setup.flareWidth > 0 ? 'horizontal-arcs-with-rounded-flare' : 'horizontal-rounded-arcs',
      templeFlareWidth: setup.flareWidth,
      templeFlareHeight: setup.flareHeight * 100,
      templeBottomRound: setup.bottomRound,
      lowerSamplingLevels: sampling.uniqueLevels,
      lowerBoundaryRounding: {
        integrated: true,
        width: setup.earCornerRound,
        maximumMovement: boundary.maximumBoundaryMovement,
        preservesArcShape: true,
        mode: 'cut-boundary-height-only'
      },
      surfaceBend: {
        profile: 'bounded-neck-independent-temples',
        leftDegrees: setup.convergence.leftBend,
        rightDegrees: setup.convergence.rightBend,
        neckDegrees: value('neckSurfaceBend', 0),
        tiltXDegrees: setup.tiltX,
        start: setup.bend.start,
        softness: setup.bend.softness,
        maximumInset: mesh.maximumInset,
        preservesZ: true,
        scanClearanceChecked: false
      },
      continuationAnchors: columns.map(({ col }) => ({
        z: data.points[col].z, radius: ref.radii[col], slope: ref.tangents[col]
      }))
    });

    if (data.lowerActive && preview) {
      const transform = neckTiltModel(data);
      data.previewLowerCurves = sampleLowerCurves(data, setup, columns, boundary, sampling, sampler, transform);
    } else if (tilt) {
      applyNeckArcTilt(data);
    }

    return data;
  }

  function sampleLowerCurves(data, setup, columns, boundary, sampling, sampler, transform) {
    const entries = [];
    const { bottomLevels, depths } = boundary;
    const { epsilon } = sampling;
    const topLevels = columns.map(({ col }) => data.points[col].z);
    const minimumLengthSquared = S.size * S.size * 1e-18;

    function at(column, z) {
      return transform(sampler(column, z), column.surfaceNeckWeight);
    }

    function section(z, region, plane = null) {
      const segments = [];
      const vertices = columns.map(column =>
        at(column, clamp(z, bottomLevels[column.col], topLevels[column.col]))
      );

      for (let i = 0; i < columns.length; i++) {
        const j = (i + 1) % columns.length;
        if (!depths[i] && !depths[j]) continue;

        const left = columns[i];
        const right = columns[j];
        const neck = left.surfaceNeckWeight > 0 || right.surfaceNeckWeight > 0;
        if (neck !== (region === 'neck')) continue;

        let first = 0;
        let last = 1;

        function clip(a, b) {
          if (Math.abs(a) <= epsilon) a = 0;
          if (Math.abs(b) <= epsilon) b = 0;
          if (a < 0 && b < 0) return false;

          if (a < 0) first = Math.max(first, a / (a - b));
          else if (b < 0) last = Math.min(last, a / (a - b));

          return first < last;
        }

        if (!clip(topLevels[i] - z, topLevels[j] - z) ||
          !clip(z - bottomLevels[i], z - bottomLevels[j])) continue;

        const a = vertices[i].clone().lerp(vertices[j], first);
        const b = vertices[i].clone().lerp(vertices[j], last);

        if (plane) {
          a.addScaledVector(plane.normal, plane.constant - plane.normal.dot(a));
          b.addScaledVector(plane.normal, plane.constant - plane.normal.dot(b));
        }

        if (a.distanceToSquared(b) > minimumLengthSquared) segments.push([a, b]);
      }

      return stitch(segments);
    }

    for (let index = 0; index < data.neckArcLevels.length; index++) {
      const z = data.neckArcLevels[index];
      const plane = data.neckArcPlanes[index];
      const curves = section(z, 'neck', plane);

      data.neckArcMeasuredWidths[index] = measureArcHorizontalWidth(curves);
      entries.push({
        curves,
        color: index === data.neckArcLevels.length - 1 ? 0x9aefff : 0x58d7ff,
        metadata: {
          region: 'neck', controlIndex: index + 1, horizontal: plane.horizontal,
          planar: true, clippedToCutout: true, unblendedAtCutout: true,
          horizontalWidth: data.neckHorizontalWidths[index],
          tiltX: data.neckArcTiltDegrees[index], z
        },
        plane
      });
    }

    for (let index = 0; index < sampling.templeArcLevels.length; index++) {
      const z = sampling.templeArcLevels[index];
      entries.push({
        curves: section(z, 'temple'),
        color: 0x58cde5,
        metadata: { region: 'temple', controlIndex: index + 1, horizontal: true, planar: true, z }
      });
    }

    const angle = setup.templeAngle;
    const targets = [Math.PI / 2, angle - Math.PI / 2, -angle - Math.PI / 2];

    for (let target = 0; target < targets.length; target++) {
      let selected = null;
      let best = Infinity;

      for (const column of columns) {
        if (!depths[column.col] || (target === 0 ? !column.neck : column.surfaceNeckWeight > 0)) continue;
        const distance = angularDistance(column.angle, targets[target]);

        if (distance < best) {
          best = distance;
          selected = column;
        }
      }

      if (!selected) continue;

      const top = topLevels[selected.col];
      const bottom = bottomLevels[selected.col];
      const curve = [data.points[selected.col].clone()];

      for (const z of sampling.uniqueLevels) {
        if (z >= top - epsilon) continue;
        if (z <= bottom + epsilon) break;
        curve.push(at(selected, z));
      }

      curve.push(at(selected, bottom));
      entries.push({
        curves: [curve],
        color: 0xffb988,
        metadata: { region: target === 0 ? 'neck-longitudinal' : 'temple-longitudinal' }
      });
    }

    const bottom = columns.map(column => at(column, bottomLevels[column.col]));
    const segments = [];

    for (let i = 0; i < columns.length; i++) {
      const j = (i + 1) % columns.length;

      if ((depths[i] || depths[j]) && bottom[i].distanceToSquared(bottom[j]) > minimumLengthSquared) {
        segments.push([bottom[i], bottom[j]]);
      }
    }

    entries.push({
      curves: stitch(segments),
      color: 0xffe66b,
      metadata: { region: 'lower-boundary', actualCutoutBoundary: true }
    });

    return entries;
  }

  function bezierPoint(control, t) {
    const u = 1 - t;

    return V()
      .addScaledVector(control[0], u ** 5)
      .addScaledVector(control[1], 5 * u ** 4 * t)
      .addScaledVector(control[2], 10 * u ** 3 * t * t)
      .addScaledVector(control[3], 10 * u * u * t ** 3)
      .addScaledVector(control[4], 5 * u * t ** 4)
      .addScaledVector(control[5], t ** 5);
  }

  function bezierAtHeight(control, z) {
    if (z >= control[0].z) return control[0].clone();
    if (z <= control[5].z) return control[5].clone();

    let low = 0;
    let high = 1;

    for (let i = 0; i < 38; i++) {
      const middle = (low + high) * .5;
      if (bezierPoint(control, middle).z > z) low = middle;
      else high = middle;
    }

    const point = bezierPoint(control, (low + high) * .5);
    point.z = z;
    return point;
  }

  function countEdge(edges, a, b) {
    const key = edgeKey(a, b);
    const edge = edges.get(key);

    if (edge) return ++edge.count;
    edges.set(key, { a, b, count: 1 });
    return 1;
  }

  function surfaceStructure(data) {
    const { points, indices } = data;
    const neighbors = points.map(() => new Set());
    const edges = new Map();
    const faces = [];
    const scratch = V();

    function link(a, b) {
      neighbors[a].add(b);
      neighbors[b].add(a);

      if (countEdge(edges, a, b) > 2) throw Error('Немногообразная поверхность.');
    }

    for (let offset = 0; offset < indices.length; offset += 3) {
      const a = indices[offset];
      const b = indices[offset + 1];
      const c = indices[offset + 2];
      const normal = triangleNormal(points[a], points[b], points[c], V(), scratch);
      const area = normal.length();

      if (!(area > 0)) throw Error('Вырожденная исходная грань.');

      faces.push({ a, b, c, normal: normal.multiplyScalar(1 / area) });
      link(a, b);
      link(b, c);
      link(c, a);
    }

    const boundary = new Map();

    function addBoundary(a, b) {
      const links = boundary.get(a);
      if (links) links.push(b);
      else boundary.set(a, [b]);
    }

    for (const { a, b, count } of edges.values()) {
      if (count !== 1) continue;
      addBoundary(a, b);
      addBoundary(b, a);
    }

    for (const links of boundary.values()) {
      if (links.length !== 2) throw Error('Разрыв границы поверхности.');
    }

    const loops = [];
    const visited = new Set();

    for (const first of boundary.keys()) {
      if (visited.has(first)) continue;

      const loop = [];
      let previous = -1;
      let current = first;

      do {
        if (visited.has(current)) throw Error('Некорректная граница поверхности.');

        visited.add(current);
        loop.push(current);

        const links = boundary.get(current);
        const next = links[0] === previous ? links[1] : links[0];
        previous = current;
        current = next;
      } while (current !== first);

      loops.push(loop);
    }

    return { neighbors, faces, boundary, loops };
  }

  function hasSelfIntersection(points, indices) {
    const positions = new Float32Array(points.length * 3);
    points.forEach((point, i) => point.toArray(positions, i * 3));

    const geometry = new THREE.BufferGeometry();

    try {
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(Array.from(indices));

      const tree = new MeshBVH(geometry, { indirect: false, maxLeafTris: 12 });
      const ids = geometry.index.array;
      let hit = false;

      tree.bvhcast(tree, new THREE.Matrix4(), {
        intersectsTriangles(a, b, ia, ib) {
          if (ib <= ia) return false;

          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              if (ids[ia * 3 + i] === ids[ib * 3 + j]) return false;
            }
          }

          if (!a.intersectsTriangle(b)) return false;

          hit = true;
          return true;
        }
      });

      return hit;
    } finally {
      geometry.dispose();
    }
  }

  function applySafeDisplacement(data, displacements, { localContour = false } = {}) {
    const { faces } = surfaceStructure(data);
    const { points: original, hullCenter: center, upperVertexCount: first } = data;

    const safe = original.map((point, i) => {
      if (i < first) return V();

      const requested = displacements[i];
      if (!requested) return V();
      if (!finitePoint(requested)) throw Error('Некорректное смещение скругления.');

      if ((data.lowerVertexNeckWeights?.[i] ?? 0) < .999999 ||
        (localContour && data.neckArcsReachCutout) ||
        (data.neckTiltApplied && !data.neckArcHorizontal)) return V();

      const radial = V(point.x - center.x, point.y - center.y, 0);
      if (radial.lengthSq() <= S.size * S.size * 1e-20) return V();

      radial.normalize();
      return radial.multiplyScalar(requested.dot(radial));
    });

    const requestedMaximum = safe.reduce((maximum, vector) => Math.max(maximum, vector.length()), 0);
    const mode = localContour ? 'cutout-boundary-locked' : 'neck-radial-only-temples-locked';
    if (requestedMaximum <= 1e-9) return { factor: 1, maximumMovement: 0, reduced: false, mode };

    const normal = V();
    const scratch = V();
    const before = V();
    const after = V();

    function isValid(candidate) {
      for (const face of faces) {
        triangleNormal(candidate[face.a], candidate[face.b], candidate[face.c], normal, scratch);
        const area = normal.length();

        if (!Number.isFinite(area) || area <= S.size * S.size * 1e-18 ||
          normal.dot(face.normal) <= area * .1) return false;
      }

      for (let i = first; i < candidate.length; i++) {
        before.set(original[i].x - center.x, original[i].y - center.y, 0);
        after.set(candidate[i].x - center.x, candidate[i].y - center.y, 0);

        if (after.length() <= Math.max(2, S.size * .01) || before.dot(after) <= 0) return false;
      }

      return !hasSelfIntersection(candidate, data.indices);
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      const factor = 2 ** (-attempt);
      const candidate = original.map((point, i) => point.clone().addScaledVector(safe[i], factor));
      if (!isValid(candidate)) continue;

      let maximumMovement = 0;

      for (let i = first; i < original.length; i++) {
        maximumMovement = Math.max(maximumMovement, original[i].distanceTo(candidate[i]));
        original[i].copy(candidate[i]);
      }

      return { factor, maximumMovement, reduced: attempt > 0, mode };
    }

    return { factor: 0, maximumMovement: 0, reduced: true, skipped: true, mode };
  }

  function smoothJunction(data, width = 8) {
    if (!(width > 0)) return { factor: 1, maximumMovement: 0, reduced: false };

    const { points, s } = data;
    const displacements = new Array(points.length);

    for (let col = 0; col < s.columns; col++) {
      if (!data.neckArcColumns[col]) continue;

      const chain = data.lowerChains[col];
      if (!chain || chain.length < 2) continue;

      const top = points[col];
      const above = points[s.columns + col];
      const first = points[chain[1]];
      const up = above.z - top.z;
      const down = top.z - first.z;
      if (up <= S.size * 1e-10 || down <= S.size * 1e-10) continue;

      const correction = top.clone().sub(above).multiplyScalar(1 / up)
        .sub(first.clone().sub(top).multiplyScalar(1 / down));

      correction.z = 0;
      if (correction.length() > 2) correction.setLength(2);

      const span = Math.min(width, (top.z - points[chain.at(-1)].z) * .35);
      if (!(span > 0)) continue;

      for (let position = 1; position < chain.length; position++) {
        const index = chain[position];
        const distance = top.z - points[index].z;
        if (distance >= span) break;

        displacements[index] = correction.clone().multiplyScalar(distance * (1 - distance / span) ** 4);
      }
    }

    return applySafeDisplacement(data, displacements);
  }

  function roundLowerEarCorners(data, width) {
    return {
      factor: 1,
      maximumMovement: 0,
      maximumBoundaryMovement: data.lowerBoundaryRounding?.maximumMovement ?? 0,
      reduced: false,
      width,
      integrated: !!data.lowerBoundaryRounding?.integrated,
      preservesArcShape: true,
      mode: 'cut-boundary-height-only'
    };
  }

  function roundLowerGeometry(data) {
    if (!data.lowerActive) return data;

    const earCornerWidth = value('lowerEarCornerRound', 16);
    const earCorners = roundLowerEarCorners(data, earCornerWidth);

    data.roundedLower = {
      earCornerWidth, earCorners,
      neckEdgeRound: data.neckEdgeRound,
      templeBottomRound: data.templeBottomRound,
      upperLocked: true,
      templesLocked: true,
      arcShapeLockedAtCutout: true,
      maximumMovement: 0,
      maximumBoundaryMovement: data.lowerBoundaryRounding?.maximumMovement ?? 0
    };

    data.templeRibsHorizontal = true;
    A.topology?.(data.points, data.indices, 2, 1);
    return data;
  }

  function stitch(segments) {
    const reg = registry(S.size * 1e-7);
    const edges = [];
    const adjacency = [];
    const unique = new Set();

    for (const [pa, pb] of segments) {
      const a = reg.add(pa);
      const b = reg.add(pb);
      if (a === b) continue;

      const key = edgeKey(a, b);
      if (unique.has(key)) continue;
      unique.add(key);

      const index = edges.length;
      edges.push({ a, b, used: false });
      (adjacency[a] ??= []).push(index);
      (adjacency[b] ??= []).push(index);
    }

    const curves = [];

    function walk(start, edgeIndex) {
      const curve = [reg.points[start]];
      let current = start;
      let next = edgeIndex;

      while (next !== undefined && !edges[next].used) {
        const edge = edges[next];
        edge.used = true;
        current = edge.a === current ? edge.b : edge.a;
        curve.push(reg.points[current]);

        const links = adjacency[current];
        if (current === start || links.length !== 2) break;
        next = edges[links[0]].used ? links[1] : links[0];
      }

      if (curve.length > 1) curves.push(curve);
    }

    for (let i = 0; i < adjacency.length; i++) {
      if (adjacency[i]?.length === 2) continue;
      for (const edge of adjacency[i] ?? []) {
        if (!edges[edge].used) walk(i, edge);
      }
    }

    for (let i = 0; i < edges.length; i++) {
      if (!edges[i].used) walk(edges[i].a, i);
    }

    return curves;
  }

  function appendSection(segments, triangle, distances, epsilon) {
    const [d0, d1, d2] = distances;

    if ((d0 > epsilon && d1 > epsilon && d2 > epsilon) ||
      (d0 < -epsilon && d1 < -epsilon && d2 < -epsilon)) return;

    const squared = epsilon ** 2;
    const hits = [];

    function add(point) {
      if (!hits.some(hit => hit.distanceToSquared(point) <= squared)) hits.push(point);
    }

    for (const [a, b] of TRIANGLE_EDGES) {
      const da = distances[a];
      const db = distances[b];

      if (Math.abs(da) <= epsilon) add(triangle[a].clone());
      if (da * db < 0) add(triangle[a].clone().lerp(triangle[b], da / (da - db)));
    }

    if (hits.length === 2 && hits[0].distanceToSquared(hits[1]) > squared) segments.push(hits);
  }

  function coplanarTriangle(distances, epsilon) {
    return Math.abs(distances[0]) <= epsilon &&
      Math.abs(distances[1]) <= epsilon &&
      Math.abs(distances[2]) <= epsilon;
  }

  function scanSection(z, slope, cy) {
    const segments = [];
    const epsilon = S.size * 1e-9;
    const triangle = new Array(3);
    const distances = new Array(3);

    for (let offset = 0; offset < S.sourcePoints.length; offset += 3) {
      for (let i = 0; i < 3; i++) {
        const point = S.sourcePoints[offset + i];
        triangle[i] = point;
        distances[i] = point.z - z - slope * (point.y - cy);
      }

      if (!coplanarTriangle(distances, epsilon)) appendSection(segments, triangle, distances, epsilon);
    }

    return stitch(segments);
  }

  function lowerPlaneSection(data, plane, region = 'neck') {
    const { indices, points, upperIndexCount, lowerFaceRegions } = data;
    const segments = [];
    const epsilon = Math.max(1e-8, S.size * 1e-9);
    const coplanar = new Map();
    const distanceCache = new Float64Array(points.length);
    const seen = new Uint8Array(points.length);
    const triangle = new Array(3);
    const distances = new Array(3);
    const ids = new Array(3);

    for (let offset = upperIndexCount, face = 0; offset < indices.length; offset += 3, face++) {
      const faceRegion = lowerFaceRegions[face];
      if (region && faceRegion !== region && !(region === 'neck' && faceRegion === 'transition')) continue;

      for (let i = 0; i < 3; i++) {
        const id = indices[offset + i];
        const point = points[id];
        ids[i] = id;
        triangle[i] = point;

        if (!seen[id]) {
          distanceCache[id] = plane.normal.dot(point) - plane.constant;
          seen[id] = 1;
        }

        distances[i] = distanceCache[id];
      }

      if (coplanarTriangle(distances, epsilon)) {
        countEdge(coplanar, ids[0], ids[1]);
        countEdge(coplanar, ids[1], ids[2]);
        countEdge(coplanar, ids[2], ids[0]);
      } else {
        appendSection(segments, triangle, distances, epsilon);
      }
    }

    for (const { a, b, count } of coplanar.values()) {
      if (count === 1) segments.push([points[a], points[b]]);
    }

    return stitch(segments);
  }

  function lowerHorizontalSection(data, z, region = 'temple') {
    return lowerPlaneSection(data, { normal: V(0, 0, 1), constant: z }, region);
  }

  function neckArcSection(data, index) {
    const plane = data.neckArcPlanes?.[index];
    if (plane) return lowerPlaneSection(data, plane, 'neck');

    const z = data.neckArcLevels?.[index];
    return Number.isFinite(z) ? lowerHorizontalSection(data, z, 'neck') : [];
  }

  function measureArcHorizontalWidth(curves) {
    let selected = null;
    let longest = -1;

    for (const curve of curves) {
      if (curve.length < 2) continue;

      let length = 0;
      for (let i = 1; i < curve.length; i++) length += curve[i - 1].distanceTo(curve[i]);

      if (length > longest) {
        longest = length;
        selected = curve;
      }
    }

    return selected ? Math.abs(selected.at(-1).x - selected[0].x) : null;
  }

  function drawCurves(curves, color, source = false, metadata = {}) {
    for (const points of curves) {
      if (points.length < 2) continue;

      S.paths.push({ points, source, ...metadata });

      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({
          color, transparent: source, opacity: source ? .65 : 1, depthWrite: false
        })
      );

      line.userData = { kind: 'contour', source, ...metadata };
      S.overlay.add(line);
    }
  }

  function lowerRowCurves(data, row, neckOnly = false, templeOnly = false) {
    const ring = data.lowerGrid[row];
    if (!ring) return [];

    const segments = [];
    const neck = data.neckSurfaceColumns ?? data.neckArcColumns;
    const columns = data.s.columns;

    for (let col = 0; col < columns; col++) {
      const next = (col + 1) % columns;
      if (!data.lowerDepths[col] && !data.lowerDepths[next]) continue;
      if (neckOnly && (!neck[col] || !neck[next])) continue;
      if (templeOnly && (neck[col] || neck[next])) continue;

      const a = data.points[ring[col]];
      const b = data.points[ring[next]];
      if (a.distanceToSquared(b) > S.size * S.size * 1e-18) segments.push([a, b]);
    }

    return stitch(segments);
  }

  function longitudinalCurve(data, col) {
    if (col < 0 || col >= data.s.columns || !data.lowerDepths[col]) return [];

    const chain = data.lowerChains?.[col];
    return chain
      ? chain.map(index => data.points[index])
      : data.lowerGrid.map(ring => data.points[ring[col]]);
  }

  function drawUpperContours(data, center) {
    const { points, s } = data;
    const showSources = $('sources')?.checked && !S.arcsDirty && S.hullData;

    for (let index = 0; index < s.count; index++) {
      const row = index * s.per;
      const start = row * s.columns;
      const ring = points.slice(start, start + s.columns);
      ring.push(ring[0]);

      drawCurves([ring], index === 0 || index === s.count - 1 ? 0xffe66b : 0x92ef9a, false, {
        region: 'upper', controlIndex: index
      });

      if (!showSources) continue;

      const t = row / s.rows;
      const z = lerp(s.bottomZ, s.topZ, t);
      const curves = scanSection(z, s.slope * (1 - t), center.y);
      const symmetryX = S.hullData.symmetryX;

      drawCurves(curves, 0xffb454, true);
      drawCurves(
        curves.map(curve => curve.map(point => V(2 * symmetryX - point.x, point.y, point.z))),
        0xa58aff,
        true
      );
    }
  }

  function drawLongitudinalContours(data) {
    const angle = rad(value('templeAngle', 76));
    const targets = [Math.PI / 2, angle - Math.PI / 2, -angle - Math.PI / 2];
    const columns = data.s.columns;

    for (let target = 0; target < targets.length; target++) {
      let selected = -1;
      let best = Infinity;

      for (let col = 0; col < columns; col++) {
        if (!data.lowerDepths[col]) continue;
        if (target === 0 && !data.neckArcColumns[col]) continue;
        if (target > 0 && (
          data.neckSurfaceColumns?.[col] || data.neckArcColumns[col] || data.neckTransitionColumns[col]
        )) continue;

        const distance = angularDistance(col / columns * TAU, targets[target]);
        if (distance < best) {
          best = distance;
          selected = col;
        }
      }

      if (selected >= 0) {
        drawCurves([longitudinalCurve(data, selected)], 0xffb988, false, {
          region: target === 0 ? 'neck-longitudinal' : 'temple-longitudinal'
        });
      }
    }
  }

  function drawLowerContours(data) {
    for (let i = 0; i < data.neckArcLevels.length; i++) {
      const z = data.neckArcLevels[i];
      const plane = data.neckArcPlanes?.[i];
      const curves = neckArcSection(data, i);
      data.neckArcMeasuredWidths[i] = measureArcHorizontalWidth(curves);

      drawCurves(curves, i === data.neckArcLevels.length - 1 ? 0x9aefff : 0x58d7ff, false, {
        region: 'neck',
        controlIndex: i + 1,
        horizontal: plane?.horizontal ?? true,
        planar: true,
        clippedToCutout: true,
        unblendedAtCutout: true,
        horizontalWidth: data.neckHorizontalWidths[i],
        tiltX: data.neckArcTiltDegrees?.[i] ?? 0,
        planeNormal: plane?.normal.clone() ?? V(0, 0, 1),
        planeConstant: plane?.constant ?? z,
        z
      });
    }

    for (let i = 0; i < data.templeArcLevels.length; i++) {
      const z = data.templeArcLevels[i];

      drawCurves(lowerHorizontalSection(data, z, 'temple'), 0x58cde5, false, {
        region: 'temple', controlIndex: i + 1, horizontal: true, planar: true, z
      });
    }

    drawLongitudinalContours(data);
    drawCurves(lowerRowCurves(data, data.lowerIntervals), 0xffe66b, false, {
      region: 'lower-boundary', actualCutoutBoundary: true
    });
  }

  function buildContours() {
    if (!S.overlay || !S.meshData) return;

    for (const child of [...S.overlay.children]) {
      if (child.userData.kind === 'contour') A.dispose?.(child);
    }

    S.paths = [];

    const data = S.meshData;
    const center = data.hullCenter ?? S.hullData?.center;
    if (!center) return;

    drawUpperContours(data, center);
    if (data.preview) {
      for (const { curves, color, metadata, plane } of data.previewLowerCurves ?? []) {
        drawCurves(curves, color, false, plane
          ? { ...metadata, planeNormal: plane.normal.clone(), planeConstant: plane.constant }
          : metadata);
      }
    } else {
      data.neckArcMeasuredWidths = [];
      if (data.lowerActive) drawLowerContours(data);
    }

    updateEditors();
    A.applyHelmetFit?.();
    A.visibility?.();
    A.updateClipping?.();
    A.updateArcsState?.();
  }

  function clearDerived() {
    A.invalidateSolid?.();
    A.dispose?.(S.overlay);
    S.overlay = null;
    S.meshData = null;
    S.paths = [];

    const stats = $('stats');
    if (stats) stats.textContent = 'Нет данных';

    A.updateControls?.();
    A.updateHelmetFitControls?.();
  }


  const OUTER_DIAGONAL_PERCENT = 10;
  const outerArcCache = new WeakMap();

  function arcVertexHeight(data, index) {
    return data.lowerOriginalZ?.[index] ?? data.points[index].z;
  }

  function sampleArcColumn(data, chain, fraction) {
    const first = chain[0];
    const last = chain.at(-1);

    if (fraction <= 0) return data.points[first].clone();
    if (fraction >= 1) return data.points[last].clone();

    const target = lerp(
      arcVertexHeight(data, first),
      arcVertexHeight(data, last),
      fraction
    );

    let low = 0;
    let high = chain.length - 1;

    while (high - low > 1) {
      const middle = (low + high) >> 1;

      if (arcVertexHeight(data, chain[middle]) > target) low = middle;
      else high = middle;
    }

    const a = chain[low];
    const b = chain[high];
    const za = arcVertexHeight(data, a);
    const zb = arcVertexHeight(data, b);
    const t = za > zb ? clamp((za - target) / (za - zb), 0, 1) : 0;

    return data.points[a].clone().lerp(data.points[b], t);
  }

  function buildOuterArcMesh(source = S.meshData) {
    if (!source || source.preview || source.arcPreview !== S.meshData || S.arcsDirty || S.timer) {
      throw Error('Сначала обновите посадочную сетку дуг.');
    }

    const cached = outerArcCache.get(source);
    if (cached) return cached;

    const savedHull = S.hullData;
    let outer;

    try {
      buildHull({
        diagonalA: OUTER_DIAGONAL_PERCENT,
        diagonalB: OUTER_DIAGONAL_PERCENT
      });

      outer = makeUpper({ triangulate: false });
      applyUpperLowerRingShiftY(outer);
      appendLower(outer, { triangulate: false });
      applyHorizontalArcScale(outer);
    } finally {
      S.hullData = savedHull;
    }

    const { columns, rows } = source.s;
    const upperCount = source.upperVertexCount;

    if (
      outer.s.columns !== columns ||
      outer.s.rows !== rows ||
      upperCount !== (rows + 1) * columns ||
      outer.upperVertexCount !== upperCount
    ) {
      throw Error('Не совпадает разбиение верхних сеток дуг.');
    }

    const points = new Array(source.points.length);

    for (let i = 0; i < upperCount; i++) {
      points[i] = outer.points[i].clone();
    }

    const epsilon = Math.max(1e-8, S.size * 1e-9);

    for (let col = 0; col < columns; col++) {
      const sourceChain = source.lowerChains?.[col];
      if (!sourceChain || sourceChain.length < 2) continue;

      const outerChain = outer.lowerChains?.[col];
      const sourceTop = sourceChain[0];
      const sourceTopZ = arcVertexHeight(source, sourceTop);
      const sourceDepth = sourceTopZ - arcVertexHeight(source, sourceChain.at(-1));

      if (!(sourceDepth > epsilon)) {
        throw Error(`Некорректная глубина посадочной дуги в столбце ${col}.`);
      }

      const outerDepth = outerChain?.length > 1
        ? arcVertexHeight(outer, outerChain[0]) -
          arcVertexHeight(outer, outerChain.at(-1))
        : 0;

      const seamShift = outer.points[col].clone().sub(source.points[sourceTop]);

      for (let i = 1; i < sourceChain.length; i++) {
        const index = sourceChain[i];
        const fraction = clamp(
          (sourceTopZ - arcVertexHeight(source, index)) / sourceDepth,
          0,
          1
        );

        points[index] = outerDepth > epsilon
          ? sampleArcColumn(outer, outerChain, fraction)
          : source.points[index].clone().add(seamShift);
      }
    }

    for (let i = 0; i < points.length; i++) {
      if (!points[i] || !finitePoint(points[i])) {
        throw Error(`Нет соответствующей вершины наружных дуг: ${i}.`);
      }
    }

    const result = {
      points,
      indices: Array.from(source.indices),
      diagonalA: OUTER_DIAGONAL_PERCENT,
      diagonalB: OUTER_DIAGONAL_PERCENT
    };

    outerArcCache.set(source, result);
    return result;
  }

  function sampleLandingArcs(preview = S.meshData) {
    if (!preview?.preview || preview !== S.meshData || S.arcsDirty || S.timer ||
      preview.orientationSignature !== basisSignature()) {
      throw Error('Сначала обновите посадочные дуги.');
    }

    const savedHull = S.hullData;
    S.hullData = preview.hullData;

    try {
      const data = makeUpper({ triangulate: false });
      data.arcPreview = preview;
      data.hullData = preview.hullData;
      return data;
    } finally {
      S.hullData = savedHull;
    }
  }

  function sampleLandingLowerArcs(data) {
    if (data?.arcPreview !== S.meshData || !data.hullData || S.arcsDirty || S.timer) {
      throw Error('Посадочные дуги устарели.');
    }

    const savedHull = S.hullData;
    S.hullData = data.hullData;

    try {
      applyUpperLowerRingShiftY(data);
      return appendLower(data, { triangulate: false, tilt: false });
    } finally {
      S.hullData = savedHull;
    }
  }

  function rebuild() {
    const data = makeUpper({ preview: true, triangulate: false });
    applyUpperLowerRingShiftY(data);
    appendLower(data, { preview: true });
    applyHorizontalArcScale(data);
    data.hullData = S.hullData;

    const overlay = new THREE.Group();
    overlay.matrixAutoUpdate = false;
    overlay.matrix.copy(S.basis);

    if (S.solidData || S.surfaceMesh || S.splitData) A.invalidateSolid?.();
    A.dispose?.(S.overlay);

    S.meshData = data;
    S.overlay = overlay;
    S.arcsDirty = false;
    root.add(overlay);

    buildContours();

    if ($('stats')) {
      const count = data.s.count + data.neckArcLevels.length + data.templeArcLevels.length;
      $('stats').textContent = `Управляющих контуров: ${count}\nПоверхность и объём ещё не построены.`;
    }

    A.status?.('Дуги готовы.', 'success');
  }

  function cancelPending() {
    clearTimeout(S.timer);
    S.timer = null;
    S.revision = (Number.isFinite(S.revision) ? S.revision : 0) + 1;
    return S.revision;
  }

  function reportError(error) {
    A.status?.(error?.message ?? String(error), 'error');
  }

  function runScheduledBuild(token) {
    if (token !== S.revision || controller.signal.aborted) return;
    S.timer = null;
    if (!S.model) return;

    rebuilding = true;

    try {
      if (!S.basis || orientationSignature !== basisSignature()) {
        updateBasis({ fitView: false });
        S.hullData = null;
      }

      A.syncCalibration?.();

      if (!S.localGeometry || !S.bvh ||
        normalizedGeometry !== S.model.geometry || normalizedSignature !== basisSignature()) {
        S.hullData = null;
        normalizeScan();
      }

      if (!S.hullData) buildHull();

      rebuild();
      A.hint?.(A.markHint?.() ?? '');
    } catch (error) {
      console.error('[arcs]', error);
      S.arcsDirty = true;
      A.updateControls?.();
      reportError(error);
      A.hint?.(A.markHint?.() ?? '');
    } finally {
      rebuilding = false;
      A.updateArcsState?.();
      updateEditors();
    }
  }

  function schedule(orientationChanged = false) {
    const token = cancelPending();

    if (orientationChanged || orientationSignature !== basisSignature()) S.hullData = null;

    if (!S.model) {
      clearDerived();
      S.arcsDirty = false;
      A.hint?.('Откройте STL');
      A.updateArcsState?.();
      return;
    }

    const hadSolid = !!(S.solidData || S.surfaceMesh || S.splitData);
    S.arcsDirty = true;
    S.timer = setTimeout(() => runScheduledBuild(token), 120);

    if (hadSolid) A.invalidateSolid?.();
    else A.updateControls?.();

    A.status?.('Расчёт дуг…');
    A.hint?.('');
  }

  function previewOrientation() {
    if (!S.model || isBusy()) return;

    cancelPending();

    try {
      updateBasis({ fitView: false });
      S.hullData = null;
      S.arcsDirty = true;
      A.invalidateSolid?.();
      A.updateControls?.();
      A.updateArcsState?.();
    } catch (error) {
      S.arcsDirty = true;
      reportError(error);
    }
  }

  function refreshArcs() {
    if (!S.model || isBusy()) return;

    S.hullData = null;
    schedule(true);
  }

  function contoursBasis() {
    return S.meshData?.basis?.clone() ?? S.basis?.clone() ?? new THREE.Matrix4();
  }

  fields.sync();
  updateEditors();
  app.arcsInitialized = true;

  return {
    defaultMarks,
    orientationFromMarks,
    basisSignature,
    updateBasis,
    normalizeScan,
    registry,
    hullGeometry,
    envelopePoints,
    buildHull,
    upperSettings,
    rayToHull,
    quality,
    appendCell,
    makeUpper,
    validateUpperArcFaces,
    sampleLandingArcs,
    sampleLandingLowerArcs,
    applyHorizontalArcScale,
    signedAngularDistance,
    angularDistance,
    lobe,
    baseTempleProfile,
    makeTempleShoulder,
    makeTempleFrontProfile,
    templeLobe,
    templeArcOffset,
    templeConvergenceSettings,
    surfaceBendSettings,
    linearBendInset,
    circularSurfaceInset,
    applyLowerSurfaceBend,
    applyNeckArcTilt,
    updateSurfaceBendEditor,
    rawSkinRadius,
    filteredSkinRadius,
    skinRadius,
    makeSkinContinuation,
    fitClearance,
    relaxedTempleRadius,
    neckArcCount,
    collectNeckArcSettings,
    updateNeckArcEditor,
    ...interpolation,
    gaussianCircular,
    smoothControlRing,
    bezierPoint,
    bezierAtHeight,
    triangulateLowerStrip,
    appendLower,
    surfaceStructure,
    hasSelfIntersection,
    applySafeDisplacement,
    smoothJunction,
    roundLowerEarCorners,
    roundLowerGeometry,
    stitch,
    scanSection,
    lowerPlaneSection,
    lowerHorizontalSection,
    neckArcSection,
    measureArcHorizontalWidth,
    drawCurves,
    lowerRowCurves,
    longitudinalCurve,
    buildContours,
    clearDerived,
    rebuild,
    schedule,
    previewOrientation,
    refreshArcs,
    applyTempleTwist,
    applyUpperLowerRingShiftY,
	envelopePoints,
    buildHull,
    buildOuterArcMesh,
    upperSettings,
    contoursBasis
  };
}