export type Point = { x: number; y: number };

export type RecognizedShape =
  | {
      kind: "rectangle" | "ellipse" | "diamond";
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      kind: "line" | "arrow";
      x: number;
      y: number;
      points: [number, number][];
    };

const MIN_POINTS = 4;
const MIN_LENGTH = 28;

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pathLength(points: Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    length += distance(points[i - 1], points[i]);
  }
  return length;
}

function bounds(points: Point[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function perpendicularDistance(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}

export function simplifyStroke(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) {
    return points;
  }
  let maxDistance = 0;
  let index = 0;
  const last = points.length - 1;
  for (let i = 1; i < last; i += 1) {
    const next = perpendicularDistance(points[i], points[0], points[last]);
    if (next > maxDistance) {
      index = i;
      maxDistance = next;
    }
  }
  if (maxDistance <= epsilon) {
    return [points[0], points[last]];
  }
  const left = simplifyStroke(points.slice(0, index + 1), epsilon);
  const right = simplifyStroke(points.slice(index), epsilon);
  return left.slice(0, -1).concat(right);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function ellipseError(points: Point[], box: ReturnType<typeof bounds>): number {
  const cx = box.minX + box.width / 2;
  const cy = box.minY + box.height / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;
  return mean(
    points.map((point) => {
      const nx = (point.x - cx) / rx;
      const ny = (point.y - cy) / ry;
      return Math.abs(Math.hypot(nx, ny) - 1);
    }),
  );
}

function cornerCoverage(points: Point[], box: ReturnType<typeof bounds>): number {
  const corners = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ];
  const reach = Math.max(18, Math.max(box.width, box.height) * 0.22);
  return corners.filter((corner) => points.some((point) => distance(point, corner) <= reach)).length / corners.length;
}

function midpointCoverage(points: Point[], box: ReturnType<typeof bounds>): number {
  const mids = [
    { x: box.minX + box.width / 2, y: box.minY },
    { x: box.maxX, y: box.minY + box.height / 2 },
    { x: box.minX + box.width / 2, y: box.maxY },
    { x: box.minX, y: box.minY + box.height / 2 },
  ];
  const reach = Math.max(18, Math.max(box.width, box.height) * 0.22);
  return mids.filter((mid) => points.some((point) => distance(point, mid) <= reach)).length / mids.length;
}

function sharpCorners(points: Point[]): number {
  if (points.length < 5) {
    return 0;
  }
  const window = Math.max(2, Math.floor(points.length / 18));
  let corners = 0;
  let last = -window * 2;
  for (let i = window; i < points.length - window; i += 1) {
    const a = points[i - window];
    const b = points[i];
    const c = points[i + window];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const turn = Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y));
    if (turn > 0.7 && i - last > window) {
      corners += 1;
      last = i;
    }
  }
  return corners;
}

function lineDeviation(points: Point[]): number {
  const start = points[0];
  const end = points[points.length - 1];
  const chord = distance(start, end) || 1;
  let max = 0;
  for (const point of points) {
    max = Math.max(max, perpendicularDistance(point, start, end));
  }
  return max / chord;
}

function looksLikeArrow(points: Point[]): boolean {
  if (points.length < 8) {
    return false;
  }
  const start = points[0];
  let tip = start;
  let tipDistance = 0;
  for (const point of points) {
    const next = distance(start, point);
    if (next > tipDistance) {
      tip = point;
      tipDistance = next;
    }
  }
  if (tipDistance < MIN_LENGTH) {
    return false;
  }
  const tipIndex = points.findIndex((point) => point === tip);
  const tail = points.slice(Math.max(tipIndex, 1));
  const returns = tail.some((point) => distance(point, tip) > tipDistance * 0.08 && distance(point, start) < tipDistance * 0.92);
  const shaft = points.slice(0, Math.max(2, tipIndex));
  return returns && lineDeviation(shaft) < 0.22 && distance(points[points.length - 1], tip) < tipDistance * 0.45;
}

export function recognizeStroke(points: Point[]): RecognizedShape | null {
  if (points.length < MIN_POINTS) {
    return null;
  }
  const length = pathLength(points);
  if (length < MIN_LENGTH) {
    return null;
  }

  const box = bounds(points);
  const diagonal = Math.hypot(box.width, box.height);
  if (diagonal < 24) {
    return null;
  }
  const closed = distance(points[0], points[points.length - 1]) <= Math.max(28, diagonal * 0.32) || distance(points[0], points[points.length - 1]) / length < 0.2;
  const simplified = simplifyStroke(points, Math.max(5, diagonal * 0.045));
  const vertices = closed && simplified.length > 2 && distance(simplified[0], simplified[simplified.length - 1]) < diagonal * 0.2
    ? simplified.slice(0, -1)
    : simplified;

  if (closed && box.width > 16 && box.height > 16) {
    const corners = sharpCorners(points);
    const cornerHits = cornerCoverage(points, box);
    const midHits = midpointCoverage(points, box);
    const ellipse = ellipseError(points, box);
    const rectangular =
      cornerHits >= 0.75 &&
      corners >= 3 &&
      corners <= 7 &&
      (vertices.length <= 8 || cornerHits === 1);
    const diamond =
      midHits >= 0.75 &&
      cornerHits <= 0.5 &&
      corners >= 3 &&
      corners <= 7;

    if (rectangular && !diamond) {
      return { kind: "rectangle", x: box.minX, y: box.minY, width: box.width, height: box.height };
    }
    if (diamond) {
      return { kind: "diamond", x: box.minX, y: box.minY, width: box.width, height: box.height };
    }
    if (ellipse < 0.22 && corners <= 2) {
      return { kind: "ellipse", x: box.minX, y: box.minY, width: box.width, height: box.height };
    }
    if (cornerHits >= 0.75 && ellipse > 0.12) {
      return { kind: "rectangle", x: box.minX, y: box.minY, width: box.width, height: box.height };
    }
    return null;
  }

  if (looksLikeArrow(points)) {
    const start = points[0];
    const tip = points.reduce((best, point) => (distance(start, point) > distance(start, best) ? point : best), start);
    return {
      kind: "arrow",
      x: start.x,
      y: start.y,
      points: [
        [0, 0],
        [tip.x - start.x, tip.y - start.y],
      ],
    };
  }

  const chord = distance(points[0], points[points.length - 1]);
  if (chord > MIN_LENGTH && lineDeviation(points) < 0.16 && length / chord < 1.35) {
    const start = points[0];
    const end = points[points.length - 1];
    return {
      kind: "line",
      x: start.x,
      y: start.y,
      points: [
        [0, 0],
        [end.x - start.x, end.y - start.y],
      ],
    };
  }

  return null;
}

export function absolutePoints(
  origin: { x: number; y: number },
  points: readonly (readonly [number, number])[],
): Point[] {
  return points.map(([x, y]) => ({ x: origin.x + x, y: origin.y + y }));
}
