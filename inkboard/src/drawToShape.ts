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

const MIN_POINTS = 8;
const MIN_LENGTH = 36;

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

function simplify(points: Point[], epsilon: number): Point[] {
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
  const left = simplify(points.slice(0, index + 1), epsilon);
  const right = simplify(points.slice(index), epsilon);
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
  const errors = points.map((point) => {
    const nx = (point.x - cx) / rx;
    const ny = (point.y - cy) / ry;
    return Math.abs(Math.hypot(nx, ny) - 1);
  });
  return mean(errors);
}

function diamondError(points: Point[], box: ReturnType<typeof bounds>): number {
  const cx = box.minX + box.width / 2;
  const cy = box.minY + box.height / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;
  const errors = points.map((point) => {
    const nx = Math.abs(point.x - cx) / rx;
    const ny = Math.abs(point.y - cy) / ry;
    return Math.abs(nx + ny - 1);
  });
  return mean(errors);
}

function rectangleError(points: Point[], box: ReturnType<typeof bounds>): number {
  const band = Math.max(10, Math.min(box.width, box.height) * 0.16);
  const errors = points.map((point) => {
    const toLeft = Math.abs(point.x - box.minX);
    const toRight = Math.abs(point.x - box.maxX);
    const toTop = Math.abs(point.y - box.minY);
    const toBottom = Math.abs(point.y - box.maxY);
    const edge = Math.min(toLeft, toRight, toTop, toBottom);
    return edge / band;
  });
  return mean(errors);
}

function coverage(points: Point[], box: ReturnType<typeof bounds>): number {
  const corners = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ];
  const reach = Math.max(box.width, box.height) * 0.28;
  const hit = corners.filter((corner) => points.some((point) => distance(point, corner) <= reach)).length;
  return hit / corners.length;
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
  if (points.length < 12) {
    return false;
  }
  const cut = Math.max(4, Math.floor(points.length * 0.72));
  const shaft = points.slice(0, cut);
  const head = points.slice(cut - 1);
  if (lineDeviation(shaft) > 0.18) {
    return false;
  }
  const tip = shaft[shaft.length - 1];
  const end = points[points.length - 1];
  const shaftLength = distance(shaft[0], tip) || 1;
  const headSpan = Math.max(...head.map((point) => distance(point, tip)));
  if (headSpan < shaftLength * 0.08 || headSpan > shaftLength * 0.55) {
    return false;
  }
  // The tip of an arrow stroke turns back instead of continuing straight.
  return distance(tip, end) < headSpan * 1.15 && lineDeviation(points) > 0.08;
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
  const closed = distance(points[0], points[points.length - 1]) <= Math.max(22, diagonal * 0.28);
  const simplified = simplify(points, Math.max(4, diagonal * 0.045));

  if (closed && box.width > 16 && box.height > 16) {
    const rect = rectangleError(points, box);
    const ellipse = ellipseError(points, box);
    const diamond = diamondError(points, box);
    const scores = [
      { kind: "rectangle" as const, error: rect },
      { kind: "ellipse" as const, error: ellipse },
      { kind: "diamond" as const, error: diamond },
    ].sort((a, b) => a.error - b.error);
    const best = scores[0];
    const next = scores[1];
    const cornerCoverage = coverage(points, box);
    const separated = next.error - best.error > 0.03;
    const rectangleByCorners = best.kind === "rectangle" && cornerCoverage >= 0.75 && best.error < 0.18;
    const clear =
      best.error < 0.22 &&
      (separated || rectangleByCorners) &&
      (best.kind !== "rectangle" || cornerCoverage >= 0.75) &&
      simplified.length <= 18;
    if (!clear) {
      return null;
    }
    return {
      kind: best.kind,
      x: box.minX,
      y: box.minY,
      width: box.width,
      height: box.height,
    };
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
  if (chord > MIN_LENGTH && lineDeviation(points) < 0.12 && length / chord < 1.25) {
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
