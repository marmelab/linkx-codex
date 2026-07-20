import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Engine from "./game";
import Piece from "./Piece";
import tabletopImage from "./assets/linkx-tabletop.jpg";
import "./App.css";

type Player = Engine.Player;
type GameState = Engine.GameState;
type LegalMove = Engine.LegalMove;
type Shape = (typeof Engine.SHAPE_ORDER)[number];
type Difficulty = "beginner" | "intermediate" | "expert";
type Mode = "local" | "computer";

const CENTER_COLUMN = 4;
const DIFFICULTY_KEY = "linkx-difficulty";
const SHAPE_NAMES: Record<string, string> = {
  mono: "Mono",
  domino: "Domino",
  bar: "Bar of three",
  smallL: "Small L",
  s: "S",
  t: "T",
  largeL: "Large L",
  MONO: "Mono",
  DOMINO: "Domino",
  BAR: "Bar of three",
  BARRE: "Bar of three",
  SMALL_L: "Small L",
  PETIT_L: "Small L",
  S: "S",
  T: "T",
  LARGE_L: "Large L",
  GRAND_L: "Large L",
};
const PRESENTATION: Record<string, readonly { x: number; y: number }[]> = {
  mono: [{ x: 0, y: 0 }],
  domino: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
  bar: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ],
  smallL: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ],
  s: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  t: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
  ],
  largeL: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
  ],
  MONO: [{ x: 0, y: 0 }],
  DOMINO: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
  BAR: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ],
  BARRE: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ],
  SMALL_L: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ],
  PETIT_L: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ],
  S: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  T: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
  ],
  LARGE_L: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
  ],
  GRAND_L: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
  ],
};

const titleCase = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);
const opponent = (player: Player): Player =>
  player === "blue" ? "white" : "blue";
const isDifficulty = (value: string | null): value is Difficulty =>
  value === "beginner" || value === "intermediate" || value === "expert";
const orientationCells = (shape: Shape, orientation: number) =>
  Engine.getOrientationCells(shape, orientation);
const presentationCells = (shape: Shape) =>
  Engine.SHAPES[shape].presentation ??
  PRESENTATION[String(shape)] ??
  orientationCells(shape, 0);
const shapeName = (shape: Shape) =>
  SHAPE_NAMES[String(shape)] ??
  titleCase(String(shape).toLowerCase().replaceAll("_", " "));

function makeGame(firstPlayer?: Player): GameState {
  return Engine.createGame(
    firstPlayer ?? (Math.random() < 0.5 ? "blue" : "white"),
  );
}

function resultState(value: unknown): GameState | null {
  if (!value || typeof value !== "object") return null;
  if ("board" in value) return value as GameState;
  if ("state" in value && value.state && typeof value.state === "object")
    return value.state as GameState;
  return null;
}

function cellPlayer(cell: unknown): Player | null {
  if (cell === "blue" || cell === "white") return cell;
  if (cell && typeof cell === "object") {
    const value = cell as Record<string, unknown>;
    const owner = value.player ?? value.owner ?? value.color;
    if (owner === "blue" || owner === "white") return owner;
  }
  return null;
}

function boardCell(state: GameState, row: number, column: number): unknown {
  const board = state.board as unknown;
  if (!Array.isArray(board)) return null;
  return Array.isArray(board[row])
    ? board[row][column]
    : board[row * 9 + column];
}

function reserveCount(state: GameState, player: Player, shape: Shape): number {
  const reserves = state.reserves as unknown as Record<string, unknown>;
  const playerReserve = reserves?.[player];
  if (playerReserve instanceof Map)
    return Number(playerReserve.get(shape) ?? 0);
  if (playerReserve && typeof playerReserve === "object") {
    return Number(
      (playerReserve as Record<string, unknown>)[String(shape)] ?? 0,
    );
  }
  return 0;
}

function usedCopiesFromState(state: GameState) {
  const used = new Set<string>();
  for (const player of ["blue", "white"] as const)
    for (const shape of Engine.SHAPE_ORDER) {
      state.usedCopies[player][shape].forEach((isUsed, copy) => {
        if (isUsed) used.add(`${player}-${shape}-${copy}`);
      });
    }
  return used;
}

function loadInitialGame(): { state: GameState | null; error: string } {
  const params = new URLSearchParams(window.location.search);
  const notation = params.get("notation") ?? params.get("game");
  const grid = params.get("grid");
  try {
    if (notation !== null) {
      return { state: Engine.replayNotation(notation), error: "" };
    }
    if (grid !== null) {
      const turnRaw = (params.get("turn") ?? "blue").toLowerCase();
      const turn =
        turnRaw === "b" ? "blue" : turnRaw === "w" ? "white" : turnRaw;
      if (turn !== "blue" && turn !== "white")
        throw new Error(`Unknown player “${turnRaw}”`);
      return { state: Engine.parseGrid(grid, turn), error: "" };
    }
  } catch (cause) {
    return {
      state: null,
      error:
        cause instanceof Error
          ? cause.message
          : "This shared position is invalid.",
    };
  }
  return { state: null, error: "" };
}

function appStatus(state: GameState) {
  return String(state.status ?? "playing");
}

function isFinished(state: GameState) {
  return appStatus(state) !== "playing" && appStatus(state) !== "active";
}

function reasonText(reason: unknown) {
  const key = String(reason ?? "").toLowerCase();
  if (key.includes("lateral") || key.includes("side"))
    return "The piece would extend past the side.";
  if (key.includes("top") || key.includes("above"))
    return "There is not enough room at the top.";
  if (key.includes("support")) return "Every lower edge must be supported.";
  if (key.includes("exhaust")) return "That shape has already been used twice.";
  return key ? titleCase(key.replaceAll("_", " ")) : "That drop is not legal.";
}

function canMirror(shape: Shape) {
  return shape === "S" || shape === "LARGE_L";
}

function transformedOrientation(
  shape: Shape,
  current: number,
  kind: "rotate" | "mirror",
) {
  const cells = orientationCells(shape, current);
  const changed =
    kind === "rotate"
      ? cells.map(({ x, y }) => ({ x: -y, y: x }))
      : cells.map(({ x, y }) => ({ x: -x, y }));
  const minX = Math.min(...changed.map(({ x }) => x));
  const minY = Math.min(...changed.map(({ y }) => y));
  const key = changed
    .map(({ x, y }) => `${x - minX},${y - minY}`)
    .sort()
    .join(";");
  const index = Engine.SHAPES[shape].orientations.findIndex(
    (option) =>
      option.cells
        .map(({ x, y }) => `${x},${y}`)
        .sort()
        .join(";") === key,
  );
  return index < 0 ? current : index;
}

function aimedAnchor(
  cells: readonly { x: number; y: number }[],
  aimedColumn: number,
) {
  const width = Math.max(...cells.map((cell) => cell.x)) + 1;
  return Math.max(
    0,
    Math.min(9 - width, aimedColumn - Math.floor((width - 1) / 2)),
  );
}

type BoardPiece = {
  id: string;
  player: Player;
  cells: { x: number; y: number }[];
};

function boardPieces(state: GameState): BoardPiece[] {
  const byIdentity = new Map<string, BoardPiece>();
  const visited = new Set<string>();
  for (let y = 0; y < 9; y += 1)
    for (let x = 0; x < 9; x += 1) {
      const raw = boardCell(state, y, x);
      const player = cellPlayer(raw);
      if (!player) continue;
      const record =
        raw && typeof raw === "object"
          ? (raw as Record<string, unknown>)
          : null;
      const pieceId = record?.pieceId ?? record?.piece ?? record?.id;
      if (pieceId !== undefined) {
        const id = `${player}-${String(pieceId)}`;
        const group = byIdentity.get(id) ?? { id, player, cells: [] };
        group.cells.push({ x, y });
        byIdentity.set(id, group);
        continue;
      }
      const key = `${x},${y}`;
      if (visited.has(key)) continue;
      const queue = [{ x, y }];
      const cells: { x: number; y: number }[] = [];
      visited.add(key);
      while (queue.length) {
        const point = queue.shift();
        if (!point) break;
        cells.push(point);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = point.x + dx,
            ny = point.y + dy,
            nextKey = `${nx},${ny}`;
          if (nx < 0 || nx > 8 || ny < 0 || ny > 8 || visited.has(nextKey))
            continue;
          if (cellPlayer(boardCell(state, ny, nx)) === player) {
            visited.add(nextKey);
            queue.push({ x: nx, y: ny });
          }
        }
      }
      byIdentity.set(`${player}-zone-${x}-${y}`, {
        id: `${player}-zone-${x}-${y}`,
        player,
        cells,
      });
    }
  return [...byIdentity.values()];
}

function normalizePieceCells(cells: readonly { x: number; y: number }[]) {
  const minX = Math.min(...cells.map((cell) => cell.x));
  const minY = Math.min(...cells.map((cell) => cell.y));
  return {
    minX,
    minY,
    cells: cells.map((cell) => ({ x: cell.x - minX, y: cell.y - minY })),
  };
}

function RulesDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={dialogRef} className="rules-dialog" onClose={onClose}>
      <button
        className="icon-button rules-dialog__close"
        onClick={onClose}
        aria-label="Close rules"
      >
        ×
      </button>
      <p className="eyebrow">How to play</p>
      <h2>Build a link from edge to edge.</h2>
      <div className="rules-dialog__content">
        <p>
          On your turn, choose one of your remaining pieces, rotate it if
          needed, then drop it into the 9 × 9 upright grid.
        </p>
        <ol>
          <li>
            <strong>Drop naturally.</strong> Pieces fall straight down and
            cannot overlap or stick out.
          </li>
          <li>
            <strong>Support every cell.</strong> Every lower face must rest on
            the floor, another piece, or another cell in the same piece.
          </li>
          <li>
            <strong>Connect either pair of edges.</strong> Join left to right or
            top to bottom in your colour. Corner-to-corner contact counts.
          </li>
        </ol>
        <p>
          You have two of each of seven shapes. If neither player can move, the
          largest connected group wins.
        </p>
      </div>
      <button className="primary-button" onClick={onClose}>
        Got it
      </button>
    </dialog>
  );
}

function StartScreen({
  error,
  onStart,
  onRules,
}: {
  error: string;
  onStart: (mode: Mode, difficulty: Difficulty) => void;
  onRules: () => void;
}) {
  const [mode, setMode] = useState<Mode>("computer");
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      const stored = localStorage.getItem(DIFFICULTY_KEY);
      return isDifficulty(stored) ? stored : "intermediate";
    } catch {
      return "intermediate";
    }
  });
  const chooseDifficulty = (next: Difficulty) => {
    setDifficulty(next);
    try {
      localStorage.setItem(DIFFICULTY_KEY, next);
    } catch {
      /* Preference remains in memory. */
    }
  };
  return (
    <main className="start-screen">
      <section className="start-card">
        <div className="start-card__photo">
          <img
            src={tabletopImage}
            alt="LINKX tabletop game arranged on a table"
          />
          <div className="brand-lockup" aria-label="LINKX">
            <span>LIN</span>
            <i aria-hidden="true" /> <span>KX</span>
          </div>
        </div>
        <div className="start-card__body">
          <p className="eyebrow">A game of shapes & connection</p>
          <h1>Make the link.</h1>
          <p className="start-card__lead">
            Drop your pieces. Read the gaps. Be the first to connect two
            opposite edges.
          </p>
          {error && (
            <p className="start-error" role="alert">
              <strong>Couldn’t open that position.</strong> {error}
            </p>
          )}
          <fieldset className="mode-picker">
            <legend>Choose a game</legend>
            <label
              className={
                mode === "computer" ? "choice-card is-selected" : "choice-card"
              }
            >
              <input
                type="radio"
                name="mode"
                checked={mode === "computer"}
                onChange={() => setMode("computer")}
              />
              <span className="choice-card__icon">◇</span>
              <span>
                <strong>Play the computer</strong>
                <small>Blue pieces are yours</small>
              </span>
            </label>
            <label
              className={
                mode === "local" ? "choice-card is-selected" : "choice-card"
              }
            >
              <input
                type="radio"
                name="mode"
                checked={mode === "local"}
                onChange={() => setMode("local")}
              />
              <span className="choice-card__icon">◒</span>
              <span>
                <strong>Two players</strong>
                <small>Share this screen</small>
              </span>
            </label>
          </fieldset>
          {mode === "computer" && (
            <fieldset className="difficulty-picker">
              <legend>Computer level</legend>
              {(["beginner", "intermediate", "expert"] as const).map(
                (level) => (
                  <button
                    key={level}
                    type="button"
                    className={difficulty === level ? "is-selected" : ""}
                    onClick={() => chooseDifficulty(level)}
                  >
                    {level === "intermediate" ? "Skilled" : titleCase(level)}
                  </button>
                ),
              )}
            </fieldset>
          )}
          <div className="start-actions">
            <button
              className="primary-button primary-button--large"
              onClick={() => onStart(mode, difficulty)}
            >
              Start game <span aria-hidden="true">→</span>
            </button>
            <button className="text-button" onClick={onRules}>
              How to play
            </button>
          </div>
        </div>
        <footer>
          Based on the tabletop game by{" "}
          <a
            href="https://blueorangegames.eu/fr/jeux/linkx/"
            target="_blank"
            rel="noreferrer"
          >
            Blue Orange Games
          </a>
        </footer>
      </section>
    </main>
  );
}

function Reserve({
  player,
  state,
  active,
  selected,
  hint,
  usedCopies,
  onSelect,
}: {
  player: Player;
  state: GameState;
  active: boolean;
  selected: { shape: Shape; copy: number } | null;
  hint: LegalMove | null;
  usedCopies: ReadonlySet<string>;
  onSelect: (shape: Shape, copy: number) => void;
}) {
  return (
    <section
      className={`reserve reserve--${player}${active ? " is-active" : " is-inactive"}`}
      aria-label={`${titleCase(player)} reserve${active ? ", ready to play" : ""}`}
    >
      <header>
        <span className="player-mark" aria-hidden="true">
          {player === "blue" ? "●" : "○"}
        </span>
        <div>
          <strong>{player === "blue" ? "Blue" : "Ivory"}</strong>
          <small>{active ? "Your turn" : "Waiting"}</small>
        </div>
        {active && (
          <span className="turn-pointer" aria-hidden="true">
            ›
          </span>
        )}
      </header>
      <div className="reserve__shapes">
        {Engine.SHAPE_ORDER.map((shape) => {
          const remaining = reserveCount(state, player, shape);
          const hintedCopy = [0, 1].find(
            (copy) => !usedCopies.has(`${player}-${shape}-${copy}`),
          );
          return (
            <div className="reserve-shape" key={String(shape)}>
              {[0, 1].map((copy) => {
                const available = !usedCopies.has(`${player}-${shape}-${copy}`);
                const armed =
                  selected?.shape === shape && selected?.copy === copy;
                const suggested = Boolean(
                  hint && hint.shape === shape && copy === hintedCopy,
                );
                return (
                  <button
                    key={copy}
                    disabled={!active || !available}
                    onClick={(event) => {
                      onSelect(shape, copy);
                      event.currentTarget.blur();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(shape, copy);
                        event.currentTarget.blur();
                      }
                    }}
                    aria-label={`${shapeName(shape)}, copy ${copy + 1}, ${remaining} remaining${armed ? ", in hand" : ""}${suggested ? ", suggested" : ""}`}
                  >
                    <Piece
                      cells={presentationCells(shape)}
                      color={player}
                      state={
                        suggested
                          ? "hint"
                          : !available || armed
                            ? "absent"
                            : "default"
                      }
                    />
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Board({
  state,
  preview,
  aimedColumn,
  onAim,
  onDrop,
  winningPath,
  fallingPiece,
  aiHighlight,
}: {
  state: GameState;
  preview: {
    ok: boolean;
    reason?: unknown;
    cells: readonly { x: number; y: number }[];
  } | null;
  aimedColumn: number;
  onAim: (column: number) => void;
  onDrop: (column?: number) => void;
  winningPath: readonly { x: number; y: number }[];
  fallingPiece: {
    player: Player;
    cells: readonly { x: number; y: number }[];
  } | null;
  aiHighlight: readonly { x: number; y: number }[];
}) {
  const pieces = useMemo(() => boardPieces(state), [state]);
  const pathD = winningPath
    .map(
      (point, index) =>
        `${index ? "L" : "M"} ${point.x + 0.5} ${point.y + 0.5}`,
    )
    .join(" ");
  return (
    <div className="board-wrap">
      <div className="entry-strip" aria-hidden="true">
        {Array.from({ length: 9 }, (_, column) => (
          <i
            key={column}
            className={column === aimedColumn ? "is-aimed" : ""}
          />
        ))}
      </div>
      <div className="touch-entries" aria-label="Drop columns">
        {Array.from({ length: 9 }, (_, column) => (
          <button
            key={column}
            className={column === aimedColumn ? "is-aimed" : ""}
            onClick={() => onDrop(column)}
            aria-label={`Drop aiming at column ${column + 1}`}
          >
            ↓
          </button>
        ))}
      </div>
      <div
        className="board"
        role="grid"
        aria-label="LINKX board, 9 rows by 9 columns"
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          onAim(
            Math.max(
              0,
              Math.min(
                8,
                Math.floor(((event.clientX - rect.left) / rect.width) * 9),
              ),
            ),
          );
        }}
        onClick={() => onDrop()}
      >
        <div className="board__grid">
          {Array.from({ length: 81 }, (_, index) => {
            const row = Math.floor(index / 9),
              column = index % 9,
              occupant = cellPlayer(boardCell(state, row, column));
            return (
              <div
                key={index}
                role="gridcell"
                aria-label={`Row ${row + 1}, column ${column + 1}: ${occupant ? titleCase(occupant) : "empty"}`}
              />
            );
          })}
        </div>
        <div className="board__pieces" aria-hidden="true">
          {pieces.map((piece) => {
            const normalized = normalizePieceCells(piece.cells);
            const width =
              Math.max(...normalized.cells.map((cell) => cell.x)) + 1;
            const height =
              Math.max(...normalized.cells.map((cell) => cell.y)) + 1;
            const highlighted = piece.cells.some((cell) =>
              aiHighlight.some(
                (other) => other.x === cell.x && other.y === cell.y,
              ),
            );
            const isFalling = Boolean(
              fallingPiece &&
              piece.player === fallingPiece.player &&
              piece.cells.length === fallingPiece.cells.length &&
              piece.cells.every((cell) =>
                fallingPiece.cells.some(
                  (other) => other.x === cell.x && other.y === cell.y,
                ),
              ),
            );
            if (isFalling) return null;
            return (
              <Piece
                key={piece.id}
                cells={normalized.cells}
                color={piece.player}
                state={highlighted ? "highlight" : "default"}
                style={{
                  left: `${(normalized.minX / 9) * 100}%`,
                  top: `${(normalized.minY / 9) * 100}%`,
                  width: `${(width / 9) * 100}%`,
                  height: `${(height / 9) * 100}%`,
                }}
              />
            );
          })}
          {preview &&
            preview.cells.length > 0 &&
            (() => {
              const normalized = normalizePieceCells(preview.cells);
              const width =
                Math.max(...normalized.cells.map((cell) => cell.x)) + 1;
              const height =
                Math.max(...normalized.cells.map((cell) => cell.y)) + 1;
              return (
                <Piece
                  cells={normalized.cells}
                  color={state.currentPlayer}
                  state={preview.ok ? "ghost" : "invalid"}
                  style={{
                    left: `${(normalized.minX / 9) * 100}%`,
                    top: `${(normalized.minY / 9) * 100}%`,
                    width: `${(width / 9) * 100}%`,
                    height: `${(height / 9) * 100}%`,
                  }}
                />
              );
            })()}
          {fallingPiece &&
            (() => {
              const normalized = normalizePieceCells(fallingPiece.cells);
              const width =
                Math.max(...normalized.cells.map((cell) => cell.x)) + 1;
              const height =
                Math.max(...normalized.cells.map((cell) => cell.y)) + 1;
              const dropRows = normalized.minY + height;
              const duration = Math.sqrt(dropRows / 9) * 0.48;
              return (
                <Piece
                  className="is-falling"
                  cells={normalized.cells}
                  color={fallingPiece.player}
                  style={
                    {
                      left: `${(normalized.minX / 9) * 100}%`,
                      top: `${(normalized.minY / 9) * 100}%`,
                      width: `${(width / 9) * 100}%`,
                      height: `${(height / 9) * 100}%`,
                      "--drop-shift": `${(dropRows / height) * 100}%`,
                      "--drop-duration": `${duration}s`,
                    } as React.CSSProperties
                  }
                />
              );
            })()}
        </div>
        {pathD && (
          <svg className="winning-path" viewBox="0 0 9 9" aria-hidden="true">
            <path className="winning-path__outline" d={pathD} />
            <path className="winning-path__light" d={pathD} />
          </svg>
        )}
        {winningPath.length > 0 && (
          <div className="sparks" aria-hidden="true">
            {Array.from({ length: 18 }, (_, index) => (
              <i key={index} style={{ "--i": index } as React.CSSProperties} />
            ))}
          </div>
        )}
      </div>
      <div className="board-labels" aria-hidden="true">
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index}>{index + 1}</span>
        ))}
      </div>
    </div>
  );
}

function HandBand({
  state,
  selected,
  cells,
  motion,
  preview,
  thinking,
  hinting,
  hintVisible,
  onRotate,
  onMirror,
  onHint,
  onRestart,
  onRules,
  onShare,
}: {
  state: GameState;
  selected: { shape: Shape; copy: number; orientation: number } | null;
  cells: readonly { x: number; y: number }[];
  motion: {
    from: readonly { x: number; y: number }[];
    kind: "rotate" | "mirror";
    key: number;
  } | null;
  preview: { ok: boolean; reason?: unknown } | null;
  thinking: boolean;
  hinting: boolean;
  hintVisible: boolean;
  onRotate: () => void;
  onMirror: () => void;
  onHint: () => void;
  onRestart: () => void;
  onRules: () => void;
  onShare: () => void;
}) {
  const result = state.result as unknown as Record<string, unknown> | null;
  const winner =
    result && (result.winner === "blue" || result.winner === "white")
      ? (result.winner as Player)
      : null;
  const resultReason = result?.reason;
  const scores = result?.scores as Record<string, unknown> | undefined;
  const finished = isFinished(state);
  return (
    <section
      className={`hand-band${finished ? " hand-band--result" : ""}`}
      aria-live="polite"
    >
      <div className="hand-band__status">
        {finished ? (
          <>
            <p className="eyebrow">Game over</p>
            <h2>
              {resultReason === "blocked"
                ? winner
                  ? `${titleCase(winner)} wins the largest group`
                  : "No more moves — a draw"
                : winner
                  ? `${titleCase(winner)} makes the link!`
                  : "Game over"}
            </h2>
            <p>
              {scores
                ? `Blue ${String(scores.blue ?? 0)} · Ivory ${String(scores.white ?? 0)}`
                : winner
                  ? "A connected path reaches both opposite edges."
                  : "The largest groups are tied."}
            </p>
          </>
        ) : thinking || hinting ? (
          <div className="thinking">
            <i />
            <p>
              <strong>
                {hinting ? "Finding your best move…" : "Ivory is thinking…"}
              </strong>
              <span>Reading the board</span>
            </p>
          </div>
        ) : state.passedPlayer ? (
          <>
            <p className="eyebrow">Turn passed</p>
            <p className="drop-message">
              {titleCase(state.passedPlayer)} has no legal move.{" "}
              {titleCase(state.currentPlayer)} plays again.
            </p>
          </>
        ) : selected ? (
          <>
            <p className="eyebrow">Piece in hand</p>
            <p
              className={`drop-message${preview && !preview.ok ? " is-error" : ""}`}
            >
              {preview && !preview.ok
                ? reasonText(preview.reason)
                : `Aim a column, then drop the ${shapeName(selected.shape)}.`}
            </p>
          </>
        ) : (
          <>
            <p className="eyebrow">{titleCase(state.currentPlayer)} to play</p>
            <p className="drop-message">Choose a piece from your reserve.</p>
          </>
        )}
      </div>
      <div className="hand-band__piece">
        {selected && !finished && (
          <button
            className="hand-piece"
            onClick={onRotate}
            onContextMenu={(event) => {
              event.preventDefault();
              if (canMirror(selected.shape)) onMirror();
            }}
            aria-label={`${shapeName(selected.shape)} in hand. Activate to rotate.`}
          >
            {motion && (
              <Piece
                key={`from-${motion.key}`}
                className={`hand-piece__shape hand-piece__shape--leaving hand-piece__shape--${motion.kind}`}
                cells={motion.from}
                color={state.currentPlayer}
              />
            )}
            <Piece
              key={motion?.key ?? "still"}
              className={`hand-piece__shape${motion ? ` hand-piece__shape--arriving hand-piece__shape--${motion.kind}` : ""}`}
              cells={cells}
              color={state.currentPlayer}
              label={`${shapeName(selected.shape)} in hand`}
            />
          </button>
        )}
      </div>
      <div className="hand-band__controls">
        {!finished && selected && (
          <>
            <button
              className="round-button"
              onClick={onRotate}
              aria-label="Rotate clockwise"
            >
              ↻
            </button>
            <button
              className="round-button"
              onClick={onMirror}
              disabled={!canMirror(selected.shape)}
              aria-label="Flip horizontally"
            >
              ↔
            </button>
          </>
        )}
        {!finished && !thinking && !hinting && !hintVisible && (
          <button className="hint-button" onClick={onHint}>
            ✦ Hint
          </button>
        )}
        {finished && (
          <button className="primary-button" onClick={onRestart}>
            Play again
          </button>
        )}
      </div>
      <div className="hand-band__menu">
        <button className="icon-button" onClick={onRules} aria-label="Rules">
          ?
        </button>
        <button
          className="icon-button"
          onClick={onShare}
          aria-label="Share game"
        >
          ↗
        </button>
        <button
          className="icon-button"
          onClick={onRestart}
          aria-label="Restart game"
        >
          ↺
        </button>
      </div>
    </section>
  );
}

function Game({
  initial,
  mode,
  difficulty,
  onExit,
  onRules,
}: {
  initial: GameState;
  mode: Mode;
  difficulty: Difficulty;
  onExit: () => void;
  onRules: () => void;
}) {
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<{
    shape: Shape;
    copy: number;
    orientation: number;
  } | null>(null);
  const [handMotion, setHandMotion] = useState<{
    from: readonly { x: number; y: number }[];
    kind: "rotate" | "mirror";
    key: number;
  } | null>(null);
  const [aimedColumn, setAimedColumn] = useState(CENTER_COLUMN);
  const [message, setMessage] = useState(
    initial.passedPlayer
      ? `${titleCase(initial.passedPlayer)} has no legal move. ${titleCase(initial.currentPlayer)} reserve is ready.`
      : `${titleCase(initial.currentPlayer)} begins. ${titleCase(initial.currentPlayer)} reserve is ready.`,
  );
  const [thinking, setThinking] = useState(false);
  const [hinting, setHinting] = useState(false);
  const [hint, setHint] = useState<LegalMove | null>(null);
  const [falling, setFalling] = useState(false);
  const [fallingPiece, setFallingPiece] = useState<{
    player: Player;
    cells: readonly { x: number; y: number }[];
  } | null>(null);
  const [aiHighlight, setAiHighlight] = useState<
    readonly { x: number; y: number }[]
  >([]);
  const [usedCopies, setUsedCopies] = useState(() =>
    usedCopiesFromState(initial),
  );
  const isComputerTurn =
    mode === "computer" &&
    state.currentPlayer === "white" &&
    !isFinished(state);
  const selectedCells = useMemo(
    () =>
      selected ? orientationCells(selected.shape, selected.orientation) : [],
    [selected],
  );
  const anchor = selected
    ? aimedAnchor(selectedCells, aimedColumn)
    : aimedColumn;
  const preview = useMemo(() => {
    if (!selected) return null;
    return Engine.analyzeDrop(
      state,
      selected.shape,
      selected.orientation,
      anchor,
    );
  }, [state, selected, anchor]);

  const clearAdvice = useCallback(() => {
    setHint(null);
    setAiHighlight([]);
  }, []);
  const rotate = useCallback(() => {
    if (!selected || isComputerTurn || isFinished(state)) return;
    const nextOrientation = transformedOrientation(
      selected.shape,
      selected.orientation,
      "rotate",
    );
    setHandMotion({
      from: orientationCells(selected.shape, selected.orientation),
      kind: "rotate",
      key: Date.now(),
    });
    clearAdvice();
    setSelected({ ...selected, orientation: nextOrientation });
  }, [selected, isComputerTurn, state, clearAdvice]);
  const mirror = useCallback(() => {
    if (
      !selected ||
      !canMirror(selected.shape) ||
      isComputerTurn ||
      isFinished(state)
    )
      return;
    const nextOrientation = transformedOrientation(
      selected.shape,
      selected.orientation,
      "mirror",
    );
    setHandMotion({
      from: orientationCells(selected.shape, selected.orientation),
      kind: "mirror",
      key: Date.now(),
    });
    clearAdvice();
    setSelected({ ...selected, orientation: nextOrientation });
  }, [selected, isComputerTurn, state, clearAdvice]);

  const commitMove = useCallback(
    (move: LegalMove, computer = false) => {
      const before = state.currentPlayer;
      const drop = Engine.analyzeDrop(
        state,
        move.shape,
        move.orientation,
        move.anchor,
      );
      if (!drop.ok) {
        setMessage(reasonText(drop.reason));
        return false;
      }
      const selectedCopy = computer
        ? ([0, 1].find(
            (copy) => !usedCopies.has(`${before}-${move.shape}-${copy}`),
          ) ?? 0)
        : (selected?.copy ?? 0);
      const outcome = Engine.playMove(state, {
        ...move,
        copyIndex: selectedCopy,
      });
      const next = resultState(outcome);
      if (!next) {
        setMessage(reasonText((outcome as { reason?: unknown })?.reason));
        return false;
      }
      const nextUsedCopies = usedCopiesFromState(next);
      setUsedCopies(nextUsedCopies);
      const nextCopy = [0, 1].find(
        (copy) => !nextUsedCopies.has(`${before}-${move.shape}-${copy}`),
      );
      const keepSelection =
        outcome.ok &&
        outcome.passedPlayer &&
        selected &&
        nextCopy !== undefined;
      if (computer) {
        setAiHighlight(drop.cells);
        window.setTimeout(() => setAiHighlight([]), 2700);
      }
      setFalling(true);
      setFallingPiece({ player: before, cells: drop.cells });
      setState(next);
      setHint(null);
      setSelected(keepSelection ? { ...selected, copy: nextCopy } : null);
      setMessage(
        isFinished(next)
          ? "Game over."
          : `${titleCase(next.currentPlayer)} to play. ${titleCase(next.currentPlayer)} reserve is ready.`,
      );
      window.setTimeout(() => {
        setFalling(false);
        setFallingPiece(null);
      }, 500);
      if (before === next.currentPlayer && !isFinished(next))
        setMessage(
          `${titleCase(opponent(before))} has no legal move. ${titleCase(before)} plays again.`,
        );
      return true;
    },
    [state, selected, usedCopies],
  );

  const drop = useCallback(
    (targetColumn?: number) => {
      if (!selected || isComputerTurn || isFinished(state) || falling) return;
      const moveAnchor =
        targetColumn === undefined
          ? anchor
          : aimedAnchor(selectedCells, targetColumn);
      const checkedDrop =
        targetColumn === undefined
          ? preview
          : Engine.analyzeDrop(
              state,
              selected.shape,
              selected.orientation,
              moveAnchor,
            );
      const move = {
        shape: selected.shape,
        orientation: selected.orientation,
        anchor: moveAnchor,
      };
      if (!checkedDrop?.ok) {
        setMessage(reasonText(checkedDrop?.reason));
        return;
      }
      commitMove(move);
    },
    [
      selected,
      isComputerTurn,
      state,
      falling,
      anchor,
      selectedCells,
      preview,
      commitMove,
    ],
  );

  useEffect(() => {
    if (!isComputerTurn) return;
    setThinking(true);
    setMessage("Ivory is thinking.");
    const timer = window.setTimeout(() => {
      const move = Engine.chooseComputerMove(state, difficulty, false);
      setThinking(false);
      if (move) commitMove(move, true);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [isComputerTurn, state, difficulty, commitMove]);

  const requestHint = () => {
    if (isComputerTurn || isFinished(state) || hinting) return;
    setHinting(true);
    setMessage("Finding the best move.");
    window.setTimeout(() => {
      const move = Engine.chooseComputerMove(state, "expert", true);
      setHint(move);
      setHinting(false);
      if (move)
        setMessage(
          `Try the ${shapeName(move.shape)} in column ${move.anchor + 1}.`,
        );
    }, 120);
  };

  const choosePiece = (shape: Shape, copy: number) => {
    if (isComputerTurn || isFinished(state)) return;
    clearAdvice();
    if (selected?.shape === shape && selected?.copy === copy) {
      rotate();
      return;
    }
    setHandMotion(null);
    setSelected({
      shape,
      copy,
      orientation: Engine.presentationOrientation(shape),
    });
    setAimedColumn(CENTER_COLUMN);
  };

  const restart = () => {
    const next = makeGame();
    setState(next);
    setSelected(null);
    setUsedCopies(new Set());
    clearAdvice();
    setMessage(`${titleCase(next.currentPlayer)} begins.`);
  };
  const share = async () => {
    const url = new URL(window.location.href);
    url.search = "";
    if (state.origin === "grid") {
      const grid = state.board
        .flat()
        .map((cell) =>
          cell?.player === "blue" ? "B" : cell?.player === "white" ? "W" : ".",
        )
        .join("");
      url.searchParams.set("grid", grid);
      url.searchParams.set("turn", state.currentPlayer);
    } else {
      url.searchParams.set("notation", Engine.serializeNotation(state));
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      setMessage("Share link copied.");
    } catch {
      window.prompt("Copy this game link", url.toString());
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.target as HTMLElement).closest("button, select, input, dialog")
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        clearAdvice();
        setAimedColumn((column) =>
          Math.max(
            0,
            Math.min(8, column + (event.key === "ArrowLeft" ? -1 : 1)),
          ),
        );
      } else if (
        event.key === "ArrowUp" ||
        event.key === "ArrowDown" ||
        event.key.toLowerCase() === "r"
      ) {
        event.preventDefault();
        rotate();
      } else if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        mirror();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        drop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearAdvice, rotate, mirror, drop]);

  const winningPath = useMemo(() => {
    if (!isFinished(state)) return [];
    const winner = state.result?.winner;
    if (!winner) return [];
    try {
      return Engine.findWinningPath(state);
    } catch {
      return [];
    }
  }, [state]);
  const hintDrop = hint
    ? Engine.analyzeDrop(state, hint.shape, hint.orientation, hint.anchor)
    : null;
  const boardPreview = hintDrop?.ok ? hintDrop : preview;
  const currentFirst = state.currentPlayer;
  return (
    <main className="game-shell">
      <div className="game-topbar">
        <button
          className="mini-brand"
          onClick={onExit}
          aria-label="Back to LINKX home"
        >
          LINK<span>X</span>
        </button>
        <div className="game-topbar__actions">
          <button onClick={onRules}>Rules</button>
          <button onClick={share}>Share</button>
          <button onClick={restart}>Restart</button>
        </div>
      </div>
      <HandBand
        state={state}
        selected={selected}
        cells={selectedCells}
        motion={handMotion}
        preview={preview}
        thinking={thinking}
        hinting={hinting}
        hintVisible={Boolean(hint)}
        onRotate={rotate}
        onMirror={mirror}
        onHint={requestHint}
        onRestart={restart}
        onRules={onRules}
        onShare={share}
      />
      <div className={`game-table turn--${state.currentPlayer}`}>
        <Reserve
          player="blue"
          state={state}
          active={
            currentFirst === "blue" && !isComputerTurn && !isFinished(state)
          }
          selected={state.currentPlayer === "blue" ? selected : null}
          hint={state.currentPlayer === "blue" ? hint : null}
          usedCopies={usedCopies}
          onSelect={choosePiece}
        />
        <Board
          state={state}
          preview={boardPreview}
          aimedColumn={aimedColumn}
          onAim={(column) => {
            if (selected) {
              setAimedColumn(column);
              setHint(null);
            }
          }}
          onDrop={drop}
          winningPath={winningPath}
          fallingPiece={fallingPiece}
          aiHighlight={aiHighlight}
        />
        <Reserve
          player="white"
          state={state}
          active={
            currentFirst === "white" && !isComputerTurn && !isFinished(state)
          }
          selected={state.currentPlayer === "white" ? selected : null}
          hint={state.currentPlayer === "white" ? hint : null}
          usedCopies={usedCopies}
          onSelect={choosePiece}
        />
      </div>
      <p className="keyboard-help">
        Keyboard: ← → aim · R rotate · F flip · Enter drop
      </p>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {message}
      </div>
    </main>
  );
}

function App() {
  const [initialLoad] = useState(loadInitialGame);
  const [game, setGame] = useState<GameState | null>(initialLoad.state);
  const [mode, setMode] = useState<Mode>("local");
  const [difficulty, setDifficulty] = useState<Difficulty>("intermediate");
  const [rulesOpen, setRulesOpen] = useState(false);
  const start = (nextMode: Mode, level: Difficulty) => {
    setMode(nextMode);
    setDifficulty(level);
    setGame(makeGame());
  };
  return (
    <>
      {game ? (
        <Game
          key={String(game.firstPlayer ?? "game")}
          initial={game}
          mode={mode}
          difficulty={difficulty}
          onExit={() => setGame(null)}
          onRules={() => setRulesOpen(true)}
        />
      ) : (
        <StartScreen
          error={initialLoad.error}
          onStart={start}
          onRules={() => setRulesOpen(true)}
        />
      )}
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}

export default App;
