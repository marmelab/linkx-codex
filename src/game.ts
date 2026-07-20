export type Player = "blue" | "white";
export type ShapeId =
  | "MONO"
  | "DOMINO"
  | "BAR"
  | "SMALL_L"
  | "S"
  | "T"
  | "LARGE_L";
export type CellPoint = Readonly<{ x: number; y: number }>;
export type Cell = Readonly<{ player: Player; pieceId: number }> | null;
export type DropReason =
  | "piece_exhausted"
  | "lateral_overflow"
  | "top_overflow"
  | "insufficient_support";
export type LegalMove = Readonly<{
  shape: ShapeId;
  orientation: number;
  anchor: number;
  copyIndex?: number;
}>;

export type GameResult = Readonly<{
  winner: Player | null;
  reason: "connection" | "blocked";
  axis?: "horizontal" | "vertical";
  scores?: Record<Player, number>;
}>;

export type GameState = Readonly<{
  board: Cell[][];
  reserves: Record<Player, Record<ShapeId, number>>;
  usedCopies: Record<Player, Record<ShapeId, boolean[]>>;
  currentPlayer: Player;
  firstPlayer: Player;
  status: "playing" | "connection" | "blocked";
  result: GameResult | null;
  transcript: string[];
  nextPieceId: number;
  lastMove: (LegalMove & { player: Player; cells: CellPoint[] }) | null;
  origin: "game" | "grid";
  passedPlayer: Player | null;
}>;

type Orientation = Readonly<{
  cells: readonly CellPoint[];
  mirrored: boolean;
  rotation: number;
  width: number;
  height: number;
}>;

type ShapeDefinition = Readonly<{
  code: string;
  name: string;
  base: readonly CellPoint[];
  presentation: readonly CellPoint[];
  presentationCells: readonly CellPoint[];
  canMirror: boolean;
  orientations: readonly Orientation[];
}>;

const points = (...rows: string[]): CellPoint[] =>
  rows.flatMap((row, y) =>
    [...row].flatMap((value, x) => (value === "X" ? [{ x, y }] : [])),
  );

const BASE_SHAPES: Record<
  ShapeId,
  Omit<ShapeDefinition, "orientations" | "presentationCells" | "canMirror">
> = {
  MONO: {
    code: "1",
    name: "Mono",
    base: points("X"),
    presentation: points("X"),
  },
  DOMINO: {
    code: "2",
    name: "Domino",
    base: points("XX"),
    presentation: points("XX"),
  },
  BAR: {
    code: "3I",
    name: "Bar of three",
    base: points("XXX"),
    presentation: points("XXX"),
  },
  SMALL_L: {
    code: "3L",
    name: "Small L",
    base: points("XX", "X."),
    presentation: points("XX", "X."),
  },
  S: {
    code: "4S",
    name: "S",
    base: points(".X", "XX", "X."),
    presentation: points("XX.", ".XX"),
  },
  T: {
    code: "4T",
    name: "T",
    base: points("XXX", ".X."),
    presentation: points("XXX", ".X."),
  },
  LARGE_L: {
    code: "4L",
    name: "Large L",
    base: points("XXX", "X.."),
    presentation: points("XXX", "X.."),
  },
};

export const SHAPE_ORDER: readonly ShapeId[] = [
  "MONO",
  "DOMINO",
  "BAR",
  "SMALL_L",
  "S",
  "T",
  "LARGE_L",
];

function normalize(cells: readonly CellPoint[]): CellPoint[] {
  const minX = Math.min(...cells.map(({ x }) => x));
  const minY = Math.min(...cells.map(({ y }) => y));
  return cells
    .map(({ x, y }) => ({ x: x - minX, y: y - minY }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

function geometryKey(cells: readonly CellPoint[]) {
  return normalize(cells)
    .map(({ x, y }) => `${x},${y}`)
    .join(";");
}

function transform(
  cells: readonly CellPoint[],
  mirrored: boolean,
  rotation: number,
) {
  let result = cells.map(({ x, y }) => ({ x: mirrored ? -x : x, y }));
  for (let turn = 0; turn < rotation; turn += 1) {
    result = result.map(({ x, y }) => ({ x: -y, y: x }));
  }
  return normalize(result);
}

function buildOrientations(base: readonly CellPoint[]): Orientation[] {
  const seen = new Set<string>();
  const result: Orientation[] = [];
  for (const mirrored of [false, true])
    for (let rotation = 0; rotation < 4; rotation += 1) {
      const cells = transform(base, mirrored, rotation);
      const key = geometryKey(cells);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        cells,
        mirrored,
        rotation,
        width: Math.max(...cells.map(({ x }) => x)) + 1,
        height: Math.max(...cells.map(({ y }) => y)) + 1,
      });
    }
  return result;
}

export const SHAPES = Object.fromEntries(
  SHAPE_ORDER.map((shape) => [
    shape,
    {
      ...BASE_SHAPES[shape],
      presentationCells: BASE_SHAPES[shape].presentation,
      canMirror: shape === "S" || shape === "LARGE_L",
      orientations: buildOrientations(BASE_SHAPES[shape].base),
    },
  ]),
) as unknown as Record<ShapeId, ShapeDefinition>;

export function getOrientationCells(
  shape: ShapeId,
  orientation: number,
): readonly CellPoint[] {
  const options = SHAPES[shape]?.orientations;
  if (!options) return [];
  return options[
    ((orientation % options.length) + options.length) % options.length
  ].cells;
}

export function presentationOrientation(shape: ShapeId) {
  const key = geometryKey(SHAPES[shape].presentation);
  return SHAPES[shape].orientations.findIndex(
    (orientation) => geometryKey(orientation.cells) === key,
  );
}

export function rotateOrientation(shape: ShapeId, orientation: number) {
  const current = getOrientationCells(shape, orientation);
  const rotated = transform(current, false, 1);
  const index = SHAPES[shape].orientations.findIndex(
    (option) => geometryKey(option.cells) === geometryKey(rotated),
  );
  return index < 0 ? orientation : index;
}

export function mirrorOrientation(shape: ShapeId, orientation: number) {
  const current = getOrientationCells(shape, orientation);
  const mirrored = transform(current, true, 0);
  const index = SHAPES[shape].orientations.findIndex(
    (option) => geometryKey(option.cells) === geometryKey(mirrored),
  );
  return index < 0 ? orientation : index;
}

function emptyReserves(): Record<Player, Record<ShapeId, number>> {
  const reserve = () =>
    Object.fromEntries(SHAPE_ORDER.map((shape) => [shape, 2])) as Record<
      ShapeId,
      number
    >;
  return { blue: reserve(), white: reserve() };
}

function emptyUsedCopies(): Record<Player, Record<ShapeId, boolean[]>> {
  const copies = () =>
    Object.fromEntries(
      SHAPE_ORDER.map((shape) => [shape, [false, false]]),
    ) as Record<ShapeId, boolean[]>;
  return { blue: copies(), white: copies() };
}

function emptyBoard(): Cell[][] {
  return Array.from({ length: 9 }, () => Array<Cell>(9).fill(null));
}

export function createGame(
  firstPlayer: Player = Math.random() < 0.5 ? "blue" : "white",
): GameState {
  return {
    board: emptyBoard(),
    reserves: emptyReserves(),
    usedCopies: emptyUsedCopies(),
    currentPlayer: firstPlayer,
    firstPlayer,
    status: "playing",
    result: null,
    transcript: [],
    nextPieceId: 1,
    lastMove: null,
    origin: "game",
    passedPlayer: null,
  };
}

const otherPlayer = (player: Player): Player =>
  player === "blue" ? "white" : "blue";

function collides(
  board: Cell[][],
  cells: readonly CellPoint[],
  anchor: number,
  row: number,
) {
  return cells.some(({ x, y }) => {
    const boardX = anchor + x;
    const boardY = row + y;
    return (
      boardX < 0 ||
      boardX >= 9 ||
      boardY >= 9 ||
      (boardY >= 0 && board[boardY][boardX] !== null)
    );
  });
}

export type DropAnalysis =
  | Readonly<{ ok: true; cells: CellPoint[]; row: number }>
  | Readonly<{
      ok: false;
      reason: DropReason;
      cells: CellPoint[];
      row: number | null;
    }>;

export function analyzeDrop(
  stateOrBoard: GameState | Cell[][],
  shape: ShapeId,
  orientation: number,
  anchor: number,
): DropAnalysis {
  const state = Array.isArray(stateOrBoard)
    ? { ...createGame("blue"), board: stateOrBoard }
    : stateOrBoard;
  if (!SHAPES[shape] || state.reserves[state.currentPlayer][shape] <= 0) {
    return { ok: false, reason: "piece_exhausted", cells: [], row: null };
  }
  const option = SHAPES[shape].orientations[orientation];
  if (!option || anchor < 0 || anchor + option.width > 9) {
    return { ok: false, reason: "lateral_overflow", cells: [], row: null };
  }

  let row = -option.height;
  while (!collides(state.board, option.cells, anchor, row + 1)) row += 1;
  const landed = option.cells.map(({ x, y }) => ({
    x: anchor + x,
    y: row + y,
  }));
  if (landed.some(({ y }) => y < 0)) {
    return { ok: false, reason: "top_overflow", cells: landed, row };
  }

  const occupiedByPiece = new Set(landed.map(({ x, y }) => `${x},${y}`));
  const supported = landed.every(
    ({ x, y }) =>
      y === 8 ||
      occupiedByPiece.has(`${x},${y + 1}`) ||
      state.board[y + 1][x] !== null,
  );
  if (!supported)
    return { ok: false, reason: "insufficient_support", cells: landed, row };
  return { ok: true, cells: landed, row };
}

export function enumerateLegalMoves(
  state: GameState,
  player: Player = state.currentPlayer,
): LegalMove[] {
  if (state.status !== "playing") return [];
  const view =
    player === state.currentPlayer
      ? state
      : { ...state, currentPlayer: player };
  const moves: LegalMove[] = [];
  for (const shape of SHAPE_ORDER) {
    if (state.reserves[player][shape] <= 0) continue;
    SHAPES[shape].orientations.forEach((orientation, index) => {
      for (let anchor = 0; anchor <= 9 - orientation.width; anchor += 1) {
        if (analyzeDrop(view, shape, index, anchor).ok)
          moves.push({ shape, orientation: index, anchor });
      }
    });
  }
  return moves;
}

const NEIGHBORS = [-1, 0, 1]
  .flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy] as const))
  .filter(([dx, dy]) => dx !== 0 || dy !== 0);

function playerAt(board: Cell[][], x: number, y: number) {
  return x >= 0 && x < 9 && y >= 0 && y < 9
    ? (board[y][x]?.player ?? null)
    : null;
}

function winningAxis(
  board: Cell[][],
  player: Player,
): "horizontal" | "vertical" | null {
  const reaches = (axis: "horizontal" | "vertical") => {
    const queue: CellPoint[] = [];
    const visited = new Set<string>();
    for (let index = 0; index < 9; index += 1) {
      const point =
        axis === "horizontal" ? { x: 0, y: index } : { x: index, y: 8 };
      if (playerAt(board, point.x, point.y) === player) {
        queue.push(point);
        visited.add(`${point.x},${point.y}`);
      }
    }
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const point = queue[cursor];
      if (
        (axis === "horizontal" && point.x === 8) ||
        (axis === "vertical" && point.y === 0)
      )
        return true;
      for (const [dx, dy] of NEIGHBORS) {
        const next = { x: point.x + dx, y: point.y + dy };
        const key = `${next.x},${next.y}`;
        if (!visited.has(key) && playerAt(board, next.x, next.y) === player) {
          visited.add(key);
          queue.push(next);
        }
      }
    }
    return false;
  };
  return reaches("horizontal")
    ? "horizontal"
    : reaches("vertical")
      ? "vertical"
      : null;
}

export function largestZone(board: Cell[][], player: Player) {
  const visited = new Set<string>();
  let largest = 0;
  for (let y = 0; y < 9; y += 1)
    for (let x = 0; x < 9; x += 1) {
      const startKey = `${x},${y}`;
      if (visited.has(startKey) || playerAt(board, x, y) !== player) continue;
      const queue = [{ x, y }];
      visited.add(startKey);
      for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const point = queue[cursor];
        for (const [dx, dy] of NEIGHBORS) {
          const next = { x: point.x + dx, y: point.y + dy };
          const key = `${next.x},${next.y}`;
          if (!visited.has(key) && playerAt(board, next.x, next.y) === player) {
            visited.add(key);
            queue.push(next);
          }
        }
      }
      largest = Math.max(largest, queue.length);
    }
  return largest;
}

function moveToken(move: LegalMove) {
  const shape = SHAPES[move.shape];
  const option = shape.orientations[move.orientation];
  const mirror = option.mirrored ? "s" : "";
  const rotation = option.rotation === 0 ? "" : `r${option.rotation}`;
  return `${shape.code}${mirror}${rotation}${move.anchor + 1}`;
}

export type MoveOutcome =
  | Readonly<{ ok: true; state: GameState; passedPlayer?: Player }>
  | Readonly<{
      ok: false;
      reason: DropReason | "game_finished";
      state: GameState;
    }>;

export function playMove(state: GameState, move: LegalMove): MoveOutcome {
  if (state.status !== "playing")
    return { ok: false, reason: "game_finished", state };
  if (
    move.copyIndex !== undefined &&
    state.usedCopies[state.currentPlayer][move.shape][move.copyIndex]
  ) {
    return { ok: false, reason: "piece_exhausted", state };
  }
  const drop = analyzeDrop(state, move.shape, move.orientation, move.anchor);
  if (!drop.ok) return { ok: false, reason: drop.reason, state };

  const board = state.board.map((row) => [...row]);
  for (const { x, y } of drop.cells)
    board[y][x] = { player: state.currentPlayer, pieceId: state.nextPieceId };
  const reserves = {
    blue: { ...state.reserves.blue },
    white: { ...state.reserves.white },
  };
  reserves[state.currentPlayer][move.shape] -= 1;
  const usedCopies = {
    blue: Object.fromEntries(
      SHAPE_ORDER.map((shape) => [shape, [...state.usedCopies.blue[shape]]]),
    ) as Record<ShapeId, boolean[]>,
    white: Object.fromEntries(
      SHAPE_ORDER.map((shape) => [shape, [...state.usedCopies.white[shape]]]),
    ) as Record<ShapeId, boolean[]>,
  };
  const chosenCopy =
    move.copyIndex ??
    usedCopies[state.currentPlayer][move.shape].findIndex((used) => !used);
  if (chosenCopy >= 0)
    usedCopies[state.currentPlayer][move.shape][chosenCopy] = true;
  const transcript = [...state.transcript, moveToken(move)];
  const base: GameState = {
    ...state,
    board,
    reserves,
    usedCopies,
    transcript,
    nextPieceId: state.nextPieceId + 1,
    passedPlayer: null,
    lastMove: { ...move, player: state.currentPlayer, cells: drop.cells },
  };
  const axis = winningAxis(board, state.currentPlayer);
  if (axis)
    return {
      ok: true,
      state: {
        ...base,
        status: "connection",
        result: { winner: state.currentPlayer, reason: "connection", axis },
      },
    };

  const opponent = otherPlayer(state.currentPlayer);
  if (
    enumerateLegalMoves({ ...base, currentPlayer: opponent }, opponent).length >
    0
  ) {
    return { ok: true, state: { ...base, currentPlayer: opponent } };
  }
  if (enumerateLegalMoves(base, state.currentPlayer).length > 0) {
    return {
      ok: true,
      passedPlayer: opponent,
      state: {
        ...base,
        transcript: [...transcript, "--"],
        passedPlayer: opponent,
      },
    };
  }

  const scores = {
    blue: largestZone(board, "blue"),
    white: largestZone(board, "white"),
  };
  const winner =
    scores.blue === scores.white
      ? null
      : scores.blue > scores.white
        ? "blue"
        : "white";
  return {
    ok: true,
    state: {
      ...base,
      status: "blocked",
      result: { winner, reason: "blocked", scores },
    },
  };
}

export const applyMove = playMove;

function pathForAxis(
  board: Cell[][],
  player: Player,
  axis: "horizontal" | "vertical",
) {
  const queue: CellPoint[] = [];
  const previous = new Map<string, string | null>();
  for (let index = 0; index < 9; index += 1) {
    const point =
      axis === "horizontal" ? { x: 0, y: index } : { x: index, y: 8 };
    if (playerAt(board, point.x, point.y) === player) {
      const key = `${point.x},${point.y}`;
      queue.push(point);
      previous.set(key, null);
    }
  }
  let end: CellPoint | null = null;
  for (let cursor = 0; cursor < queue.length && !end; cursor += 1) {
    const point = queue[cursor];
    if (
      (axis === "horizontal" && point.x === 8) ||
      (axis === "vertical" && point.y === 0)
    ) {
      end = point;
      break;
    }
    for (const [dx, dy] of NEIGHBORS) {
      const next = { x: point.x + dx, y: point.y + dy };
      const key = `${next.x},${next.y}`;
      if (!previous.has(key) && playerAt(board, next.x, next.y) === player) {
        previous.set(key, `${point.x},${point.y}`);
        queue.push(next);
      }
    }
  }
  if (!end) return [];
  const result: CellPoint[] = [];
  let key: string | null = `${end.x},${end.y}`;
  while (key) {
    const [x, y] = key.split(",").map(Number);
    result.push({ x, y });
    key = previous.get(key) ?? null;
  }
  result.reverse();
  if (axis === "horizontal")
    return [
      { x: -0.5, y: result[0].y },
      ...result,
      { x: 8.5, y: result.at(-1)?.y ?? 0 },
    ];
  return [
    { x: result[0].x, y: 8.5 },
    ...result,
    { x: result.at(-1)?.x ?? 0, y: -0.5 },
  ];
}

export function findWinningPath(
  stateOrBoard: GameState | Cell[][],
  requestedPlayer?: Player,
): CellPoint[] {
  const state = Array.isArray(stateOrBoard) ? null : stateOrBoard;
  const board = Array.isArray(stateOrBoard) ? stateOrBoard : stateOrBoard.board;
  const player = requestedPlayer ?? state?.result?.winner;
  if (!player) return [];
  const horizontal = pathForAxis(board, player, "horizontal");
  return horizontal.length > 0
    ? horizontal
    : pathForAxis(board, player, "vertical");
}

function gridGroups(board: Cell[][]) {
  let id = 1;
  const visited = new Set<string>();
  for (let y = 0; y < 9; y += 1)
    for (let x = 0; x < 9; x += 1) {
      const player = board[y][x]?.player;
      const key = `${x},${y}`;
      if (!player || visited.has(key)) continue;
      const queue = [{ x, y }];
      visited.add(key);
      for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const point = queue[cursor];
        board[point.y][point.x] = { player, pieceId: id };
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const next = { x: point.x + dx, y: point.y + dy };
          const nextKey = `${next.x},${next.y}`;
          if (
            !visited.has(nextKey) &&
            playerAt(board, next.x, next.y) === player
          ) {
            visited.add(nextKey);
            queue.push(next);
          }
        }
      }
      id += 1;
    }
  return id;
}

export function parseGrid(
  input: string,
  currentPlayer: Player = "blue",
): GameState {
  const normalized = input.trim();
  const separated = normalized.replaceAll("/", "|");
  const rows = /[|\n\r]/.test(separated)
    ? separated.split(/[|\n\r]+/).filter(Boolean)
    : normalized.length === 81
      ? Array.from({ length: 9 }, (_, index) =>
          normalized.slice(index * 9, index * 9 + 9),
        )
      : [];
  if (
    rows.length !== 9 ||
    rows.some((row) => row.length !== 9) ||
    rows.some((row) => /[^BW.]/.test(row))
  ) {
    throw new Error(
      "The grid must contain nine rows of nine B, W or . characters.",
    );
  }
  if (currentPlayer !== "blue" && currentPlayer !== "white")
    throw new Error("Unknown player to move.");
  const board = rows.map((row) =>
    [...row].map<Cell>((value) =>
      value === "."
        ? null
        : { player: value === "B" ? "blue" : "white", pieceId: 0 },
    ),
  );
  const nextPieceId = gridGroups(board);
  const blueAxis = winningAxis(board, "blue");
  const whiteAxis = winningAxis(board, "white");
  if (blueAxis && whiteAxis)
    throw new Error("Both colours already connect opposite edges.");
  const winner = blueAxis ? "blue" : whiteAxis ? "white" : null;
  const loaded: GameState = {
    board,
    reserves: emptyReserves(),
    usedCopies: emptyUsedCopies(),
    currentPlayer,
    firstPlayer: currentPlayer,
    status: winner ? "connection" : "playing",
    result: winner
      ? {
          winner,
          reason: "connection",
          axis: blueAxis ?? whiteAxis ?? undefined,
        }
      : null,
    transcript: [],
    nextPieceId,
    lastMove: null,
    origin: "grid",
    passedPlayer: null,
  };
  if (winner) return loaded;
  const currentMoves = enumerateLegalMoves(loaded, currentPlayer);
  const opponent = otherPlayer(currentPlayer);
  const opponentMoves = enumerateLegalMoves(
    { ...loaded, currentPlayer: opponent },
    opponent,
  );
  if (currentMoves.length > 0) return loaded;
  if (opponentMoves.length > 0)
    return { ...loaded, currentPlayer: opponent, passedPlayer: currentPlayer };
  const scores = {
    blue: largestZone(board, "blue"),
    white: largestZone(board, "white"),
  };
  const blockedWinner =
    scores.blue === scores.white
      ? null
      : scores.blue > scores.white
        ? "blue"
        : "white";
  return {
    ...loaded,
    status: "blocked",
    result: { winner: blockedWinner, reason: "blocked", scores },
  };
}

const CODE_TO_SHAPE = Object.fromEntries(
  SHAPE_ORDER.map((shape) => [SHAPES[shape].code.toUpperCase(), shape]),
) as Record<string, ShapeId>;

function parseMoveToken(token: string): LegalMove {
  const match = /^(1|2|3I|3L|4S|4T|4L)(s)?(?:([rl])([123]))?([1-9])$/i.exec(
    token,
  );
  if (!match) throw new Error("syntax invalid");
  const shape = CODE_TO_SHAPE[match[1].toUpperCase()];
  const mirrored = Boolean(match[2]);
  const amount = match[4] ? Number(match[4]) : 0;
  const rotation = match[3]?.toLowerCase() === "l" ? (4 - amount) % 4 : amount;
  const cells = transform(SHAPES[shape].base, mirrored, rotation);
  const orientation = SHAPES[shape].orientations.findIndex(
    (option) => geometryKey(option.cells) === geometryKey(cells),
  );
  return { shape, orientation, anchor: Number(match[5]) - 1 };
}

export function replayNotation(notation: string): GameState {
  const tokens = notation.trim()
    ? notation
        .trim()
        .split(/[\s,+]+/)
        .filter(Boolean)
    : [];
  let firstPlayer: Player = "blue";
  if (tokens[0] && /^(b|w|blue|white)$/i.test(tokens[0])) {
    firstPlayer = /^w/i.test(tokens.shift() ?? "") ? "white" : "blue";
  }
  let state = createGame(firstPlayer);
  let forcedPassPending = false;
  let moveRank = 0;
  for (const token of tokens) {
    if (token === "--") {
      if (!forcedPassPending)
        throw new Error(
          `Move ${Math.max(1, moveRank)} “${token}”: pass not forced`,
        );
      forcedPassPending = false;
      continue;
    }
    forcedPassPending = false;
    moveRank += 1;
    if (state.status !== "playing")
      throw new Error(`Move ${moveRank} “${token}”: game already finished`);
    let move: LegalMove;
    try {
      move = parseMoveToken(token);
    } catch {
      throw new Error(`Move ${moveRank} “${token}”: syntax invalid`);
    }
    if (state.reserves[state.currentPlayer][move.shape] <= 0)
      throw new Error(`Move ${moveRank} “${token}”: piece exhausted`);
    const drop = analyzeDrop(state, move.shape, move.orientation, move.anchor);
    if (!drop.ok)
      throw new Error(
        `Move ${moveRank} “${token}”: ${drop.reason.replaceAll("_", " ")}`,
      );
    const outcome = playMove(state, move);
    if (!outcome.ok)
      throw new Error(`Move ${moveRank} “${token}”: ${outcome.reason}`);
    state = outcome.state;
    forcedPassPending = Boolean(outcome.passedPlayer);
  }
  return state;
}

export function serializeNotation(state: GameState) {
  const prefix = state.firstPlayer === "white" ? "w" : "";
  return [prefix, ...state.transcript].filter(Boolean).join(" ");
}

export function connectionDistance(board: Cell[][], player: Player) {
  const distanceFor = (axis: "horizontal" | "vertical") => {
    const distances = Array.from({ length: 9 }, () => Array(9).fill(Infinity));
    const pending: Array<{ x: number; y: number; distance: number }> = [];
    for (let index = 0; index < 9; index += 1) {
      const x = axis === "horizontal" ? 0 : index;
      const y = axis === "horizontal" ? index : 8;
      const owner = playerAt(board, x, y);
      if (owner === otherPlayer(player)) continue;
      const distance = owner === player ? 0 : 1;
      distances[y][x] = distance;
      pending.push({ x, y, distance });
    }
    while (pending.length) {
      pending.sort((a, b) => a.distance - b.distance);
      const point = pending.shift();
      if (!point || point.distance !== distances[point.y][point.x]) continue;
      if (
        (axis === "horizontal" && point.x === 8) ||
        (axis === "vertical" && point.y === 0)
      )
        return point.distance;
      for (const [dx, dy] of NEIGHBORS) {
        const x = point.x + dx,
          y = point.y + dy;
        const owner = playerAt(board, x, y);
        if (x < 0 || x >= 9 || y < 0 || y >= 9 || owner === otherPlayer(player))
          continue;
        const next = point.distance + (owner === player ? 0 : 1);
        if (next < distances[y][x]) {
          distances[y][x] = next;
          pending.push({ x, y, distance: next });
        }
      }
    }
    return Infinity;
  };
  return Math.min(distanceFor("horizontal"), distanceFor("vertical"));
}

function staticScore(state: GameState, player: Player) {
  if (state.result) {
    if (state.result.winner === player) return 1_000_000;
    if (state.result.winner === null) return 0;
    return -1_000_000;
  }
  const opponent = otherPlayer(player);
  const ownDistance = connectionDistance(state.board, player);
  const opponentDistance = connectionDistance(state.board, opponent);
  const distanceScore =
    (Number.isFinite(opponentDistance) ? opponentDistance : 30) -
    (Number.isFinite(ownDistance) ? ownDistance : 30);
  return (
    distanceScore * 100 +
    largestZone(state.board, player) -
    largestZone(state.board, opponent)
  );
}

export function chooseComputerMove(
  state: GameState,
  difficulty:
    | "beginner"
    | "confirmed"
    | "intermediate"
    | "expert" = "confirmed",
  deterministicOrOptions: boolean | { randomize: boolean } = false,
): LegalMove | null {
  const deterministic =
    typeof deterministicOrOptions === "boolean"
      ? deterministicOrOptions
      : !deterministicOrOptions.randomize;
  const legal = enumerateLegalMoves(state);
  if (legal.length === 0) return null;
  const player = state.currentPlayer;
  const immediate = legal.filter((move) => {
    const outcome = playMove(state, move);
    return outcome.ok && outcome.state.result?.winner === player;
  });
  if (immediate.length > 0)
    return immediate[
      deterministic ? 0 : Math.floor(Math.random() * immediate.length)
    ];
  if (difficulty === "beginner")
    return legal[deterministic ? 0 : Math.floor(Math.random() * legal.length)];

  const ranked = legal
    .map((move, index) => {
      const outcome = playMove(state, move);
      return {
        move,
        index,
        score: outcome.ok ? staticScore(outcome.state, player) : -Infinity,
      };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const candidatesToSearch =
    legal.length > 24 ? ranked.slice(0, 16).map(({ move }) => move) : legal;
  let best = -Infinity;
  let candidates: LegalMove[] = [];
  for (const move of candidatesToSearch) {
    const outcome = playMove(state, move);
    if (!outcome.ok) continue;
    let score = staticScore(outcome.state, player);
    if (
      outcome.state.status === "playing" &&
      outcome.state.currentPlayer !== player
    ) {
      const replies = enumerateLegalMoves(outcome.state);
      let worstReply = Infinity;
      for (const reply of replies) {
        const replyOutcome = playMove(outcome.state, reply);
        if (!replyOutcome.ok) continue;
        let replyScore = staticScore(replyOutcome.state, player);
        if (
          difficulty === "expert" &&
          legal.length <= 18 &&
          replyOutcome.state.status === "playing" &&
          replyOutcome.state.currentPlayer === player
        ) {
          const continuations = enumerateLegalMoves(replyOutcome.state);
          let bestContinuation = -Infinity;
          for (const continuation of continuations) {
            const continuationOutcome = playMove(
              replyOutcome.state,
              continuation,
            );
            if (continuationOutcome.ok) {
              bestContinuation = Math.max(
                bestContinuation,
                staticScore(continuationOutcome.state, player),
              );
            }
          }
          if (Number.isFinite(bestContinuation)) replyScore = bestContinuation;
        }
        worstReply = Math.min(worstReply, replyScore);
      }
      if (Number.isFinite(worstReply)) score = worstReply;
    }
    if (score > best) {
      best = score;
      candidates = [move];
    } else if (score === best) candidates.push(move);
  }
  if (candidates.length === 0) return legal[0];
  return candidates[
    deterministic ? 0 : Math.floor(Math.random() * candidates.length)
  ];
}
