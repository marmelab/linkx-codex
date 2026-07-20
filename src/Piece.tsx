import { useId } from "react";
import type { SVGProps } from "react";
import "./Piece.css";

export type PieceCell = Readonly<{ x: number; y: number }>;
export type PieceColor = "blue" | "white";
export type PieceState =
  | "default"
  | "ghost"
  | "invalid"
  | "absent"
  | "hint"
  | "highlight";

export interface PieceProps extends Omit<
  SVGProps<SVGSVGElement>,
  "children" | "color" | "viewBox"
> {
  cells: readonly PieceCell[];
  color?: PieceColor;
  state?: PieceState;
  label?: string;
}

type Point = Readonly<{ x: number; y: number }>;
type Edge = Readonly<{ from: Point; to: Point }>;

const pointKey = ({ x, y }: Point) => `${x},${y}`;
const cellKey = (x: number, y: number) => `${x},${y}`;

function turnPriority(current: Edge, next: Edge) {
  const direction = (edge: Edge) => {
    const dx = edge.to.x - edge.from.x;
    const dy = edge.to.y - edge.from.y;
    if (dx > 0) return 0;
    if (dy > 0) return 1;
    if (dx < 0) return 2;
    return 3;
  };

  const turn = (direction(next) - direction(current) + 4) % 4;
  return [1, 0, 3, 2].indexOf(turn);
}

function traceSilhouette(cells: readonly PieceCell[]) {
  const uniqueCells = Array.from(
    new Map(
      cells
        .filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))
        .map(({ x, y }) => [cellKey(x, y), { x, y }]),
    ).values(),
  );

  if (uniqueCells.length === 0) {
    return { path: "", width: 1, height: 1 };
  }

  const minX = Math.min(...uniqueCells.map(({ x }) => x));
  const minY = Math.min(...uniqueCells.map(({ y }) => y));
  const normalized = uniqueCells.map(({ x, y }) => ({
    x: x - minX,
    y: y - minY,
  }));
  const occupied = new Set(normalized.map(({ x, y }) => cellKey(x, y)));
  const edges: Edge[] = [];

  for (const { x, y } of normalized) {
    if (!occupied.has(cellKey(x, y - 1))) {
      edges.push({ from: { x, y }, to: { x: x + 1, y } });
    }
    if (!occupied.has(cellKey(x + 1, y))) {
      edges.push({ from: { x: x + 1, y }, to: { x: x + 1, y: y + 1 } });
    }
    if (!occupied.has(cellKey(x, y + 1))) {
      edges.push({ from: { x: x + 1, y: y + 1 }, to: { x, y: y + 1 } });
    }
    if (!occupied.has(cellKey(x - 1, y))) {
      edges.push({ from: { x, y: y + 1 }, to: { x, y } });
    }
  }

  const outgoing = new Map<string, number[]>();
  edges.forEach((edge, index) => {
    const key = pointKey(edge.from);
    outgoing.set(key, [...(outgoing.get(key) ?? []), index]);
  });

  const unused = new Set(edges.map((_, index) => index));
  const contours: string[] = [];

  while (unused.size > 0) {
    const firstIndex = unused.values().next().value as number;
    const first = edges[firstIndex];
    const points: Point[] = [first.from];
    let currentIndex = firstIndex;

    while (unused.has(currentIndex)) {
      const current = edges[currentIndex];
      unused.delete(currentIndex);
      points.push(current.to);

      if (pointKey(current.to) === pointKey(first.from)) break;

      const candidates = (outgoing.get(pointKey(current.to)) ?? []).filter(
        (index) => unused.has(index),
      );
      if (candidates.length === 0) break;
      currentIndex = candidates.sort(
        (a, b) =>
          turnPriority(current, edges[a]) - turnPriority(current, edges[b]),
      )[0];
    }

    const commands = points.map(
      ({ x, y }, index) => `${index === 0 ? "M" : "L"}${x} ${y}`,
    );
    contours.push(`${commands.join(" ")} Z`);
  }

  return {
    path: contours.join(" "),
    width: Math.max(...normalized.map(({ x }) => x)) + 1,
    height: Math.max(...normalized.map(({ y }) => y)) + 1,
  };
}

export function Piece({
  cells,
  color = "blue",
  state = "default",
  label,
  className = "",
  role,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  ...svgProps
}: PieceProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { path, width, height } = traceSilhouette(cells);
  const titleId = `piece-${id}-title`;
  const fillId = `piece-${id}-fill`;
  const sheenId = `piece-${id}-sheen`;
  const invalidId = `piece-${id}-invalid`;
  const hasAccessibleName = Boolean(label || ariaLabel || ariaLabelledBy);
  const padding = 0.12;

  return (
    <svg
      {...svgProps}
      className={`piece piece--${color} piece--${state}${path ? "" : " piece--empty"}${
        className ? ` ${className}` : ""
      }`}
      viewBox={`${-padding} ${-padding} ${width + padding * 2} ${height + padding * 2}`}
      preserveAspectRatio="xMidYMid meet"
      role={role ?? (hasAccessibleName ? "img" : undefined)}
      aria-label={label ? undefined : ariaLabel}
      aria-labelledby={label ? titleId : ariaLabelledBy}
      aria-hidden={hasAccessibleName ? undefined : true}
      focusable="false"
    >
      {label && <title id={titleId}>{label}</title>}
      <defs>
        <linearGradient
          id={fillId}
          x1="0"
          y1="0"
          x2={width}
          y2={height}
          gradientUnits="userSpaceOnUse"
        >
          <stop className="piece__fill-glint" offset="0" />
          <stop className="piece__fill-light" offset="0.28" />
          <stop className="piece__fill-deep" offset="1" />
        </linearGradient>
        <linearGradient
          id={sheenId}
          x1="0"
          y1="0"
          x2={Math.max(width, height)}
          y2={Math.max(width, height)}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
          <stop offset="0.22" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <pattern
          id={invalidId}
          width="0.24"
          height="0.24"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-45)"
        >
          <line
            className="piece__invalid-line"
            x1="0"
            y1="0"
            x2="0"
            y2="0.24"
          />
        </pattern>
      </defs>
      {path && (
        <>
          <path
            className="piece__body"
            d={path}
            fill={`url(#${fillId})`}
            fillRule="evenodd"
            clipRule="evenodd"
          />
          <path
            className="piece__sheen"
            d={path}
            fill={`url(#${sheenId})`}
            fillRule="evenodd"
            clipRule="evenodd"
          />
          <path
            className="piece__invalid-pattern"
            d={path}
            fill={`url(#${invalidId})`}
            fillRule="evenodd"
            clipRule="evenodd"
          />
          <path className="piece__emphasis" d={path} fill="none" />
        </>
      )}
    </svg>
  );
}

export default Piece;
