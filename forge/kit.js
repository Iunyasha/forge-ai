// A self-contained factory shared by the preview, server validation and ZIP.
export function createKit(React) {
  function useKeys(onKey) {
    const callback = React.useRef(onKey);
    callback.current = onKey;
    React.useEffect(() => {
      function handle(event) {
        if (event.altKey || event.ctrlKey || event.metaKey ||
            event.target?.closest?.("input,textarea,select,[contenteditable]")) return;
        if (event.key.startsWith("Arrow")) event.preventDefault();
        callback.current(event.key, event);
      }
      window.addEventListener("keydown", handle);
      return () => window.removeEventListener("keydown", handle);
    }, []);
  }
  function useInterval(callback, delay) {
    const latest = React.useRef(callback);
    latest.current = callback;
    React.useEffect(() => {
      if (delay == null) return;
      const id = setInterval(() => latest.current(), Math.max(20, delay));
      return () => clearInterval(id);
    }, [delay]);
  }
  function insert(cells, value) {
    const copy = cells.slice(), empty = [];
    copy.forEach((v, i) => { if (!v) empty.push(i); });
    if (empty.length) copy[empty[Math.floor(Math.random() * empty.length)]] = value;
    return copy;
  }
  // Traverse a rectangular grid in travel order. Each item participates once.
  function slide(cells, width, key, merge = true) {
    const next = cells.slice(), height = cells.length / width;
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height))
      throw Error("棋盘宽度与数据不匹配");
    const direction = key.toLowerCase().replace(/^arrow/, "");
    let points = 0;
    if (!["left","right","up","down"].includes(direction))
      return { cells: next, changed: false, points };
    const vertical = direction === "up" || direction === "down";
    const backwards = direction === "down" || direction === "right";
    const rows = vertical ? width : height, cols = vertical ? height : width;
    for (let i = 0; i < rows; i++) {
      const indices = Array.from({length: cols}, (_, j) => {
        const k = backwards ? cols - 1 - j : j;
        return vertical ? k * width + i : i * width + k;
      });
      const values = indices.map(n => cells[n]).filter(Boolean);
      const line = [];
      for (let j = 0; j < values.length; j++) {
        let value = values[j];
        if (merge && value === values[j+1]) {
          value += values[++j];
          points += value;
        }
        line.push(value);
      }
      indices.forEach((n, j) => { next[n] = line[j] || 0; });
    }
    return { cells: next, points, changed: cells.some((n,i) => n !== next[i]) };
  }
  function hasWon(cells, goal) {
    return cells.some(n => n >= goal);
  }
  function canMove(cells, width) {
    return ["up", "down", "left", "right"].some(key => slide(cells, width, key).changed);
  }
  // Optional hook for tile boards of any dimensions. The generated component
  // owns the view and rules (layout, target, controls, persistence, etc.).
  function useGrid({ width, height = width, initial = 2, spawn = 2, merge = true, keyboard = true } = {}) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4096)
      throw Error("请给 useGrid 传入正整数 width 和 height，最多 4096 格。");
    function fresh() {
      let cells = Array(width * height).fill(0);
      for (let i = 0; i < Math.min(cells.length, initial); i++) cells = insert(cells, spawn);
      return { cells, score: 0 };
    }
    const [board, setBoard] = React.useState(fresh);
    function move(key) {
      setBoard(previous => {
        const result = slide(previous.cells, width, key, merge);
        if (!result.changed) return previous;
        return { cells: spawn ? insert(result.cells, spawn) : result.cells, score: previous.score + result.points };
      });
    }
    useKeys(key => { if (keyboard && key.startsWith("Arrow")) move(key); });
    return {
      ...board, move, reset: () => setBoard(fresh()),
      get stuck() { return !["up", "down", "left", "right"].some(key => slide(board.cells, width, key, merge).changed); },
    };
  }
  function useHistory(key, initial) {
    const [history, save] = window.useStoredState(key, [initial]);
    const list = Array.isArray(history) && history.length ? history : [initial];
    return {
      value: list[list.length - 1], canUndo: list.length > 1,
      set: next => save(list.slice(-99).concat([next])),
      undo: () => { if (list.length > 1) save(list.slice(0, -1)); },
      reset: () => save([initial]),
    };
  }
  return { useKeys, useInterval, insert, slide, hasWon, canMove, useGrid, useHistory };
}
export const kitSource = "const ForgeKit = (" + createKit.toString() + ")(React);\n";
