// Compiled only in the child QuickJS context. This synchronous smoke test
// cannot check layout, DOM interactions, timers or persisted browser data.
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- QuickJS receives the function value.
((input) => {
  "use strict";
  const [source, keys] = input;
  const stringify = JSON.stringify;
  const skip = Symbol("browser required");
  const unsupported = () => { throw skip; };
  const sync = (value) => value?.then instanceof Function ? unsupported() : value;
  const noop = () => {};
  let stage = "模块初始化";

  // Support the common hooks used by Forge. Keep slots across key events so
  // functional updates, effects and subsequent renders execute real user code.
  let frames = new Map(), frame, changed, effects, targets;
  function slot() {
    if (!frame) throw Error("请在组件函数内调用 Hook。");
    return frame.hooks[frame.index++] ??= {};
  }
  function useState(initial) {
    const cell = slot();
    if (!cell.set) {
      cell.value = typeof initial === "function" ? initial() : initial;
      cell.set = next => {
        const value = typeof next === "function" ? next(cell.value) : next;
        if (!Object.is(cell.value, value)) changed = true;
        cell.value = value;
      };
    }
    return [cell.value, cell.set];
  }
  function memo(compute, deps) {
    const cell = slot();
    if (!deps || !cell.deps || deps.length !== cell.deps.length ||
        deps.some((v, i) => !Object.is(v, cell.deps[i]))) {
      cell.deps = deps;
      cell.value = compute();
    }
    return cell.value;
  }
  function useEffect(effect, deps) {
    const cell = slot();
    memo(() => effects.push(() => {
      cell.cleanup?.();
      const cleanup = sync(effect());
      cell.cleanup = typeof cleanup === "function" ? cleanup : undefined;
    }), deps);
  }
  const hooks = {
    useState, useMemo: memo, useEffect,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useRef: initial => memo(() => ({ current: initial }), []),
  };
  const Fragment = Symbol("Fragment");
  function createElement(type, props, ...children) {
    props = { ...props };
    if (children.length) props.children = children.length === 1 ? children[0] : children;
    return { type, props };
  }
  const React = new Proxy({ ...hooks, Fragment, createElement, useLayoutEffect: useEffect }, {
    get: (obj, name) => name in obj || name === "__esModule" ? obj[name] : unsupported(),
  });
  const Icons = new Proxy({}, { get: (_, key) => key === "__esModule" ? false : () => null });
  function load(name) {
    if (name === "react") return React;
    if (name === "lucide-react") return Icons;
    throw Error("不支持的依赖 " + name);
  }

  function visit(node, path, live) {
    if (node == null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((child, i) => visit(child, path + "." + i, live));
      return;
    }
    const { type, props } = node;
    if (!props || path.length > 128) unsupported();
    if (typeof type === "function") {
      if (type.prototype?.render) unsupported();
      const prev = frames.get(path);
      frame = { type, index: 0, hooks: prev?.type === type ? prev.hooks : [] };
      live.set(path, frame);
      const child = sync(type(props));
      frame = null;
      visit(child, path + "/", live);
    } else {
      // Browser refs, focus and target selection cannot be simulated reliably.
      if (props.ref || (type !== Fragment && typeof type !== "string")) unsupported();
      if (props.onKeyDown || props.onKeyUp) targets.push(props);
      visit(props.children, path + "/", live);
    }
  }
  function render(App) {
    for (let pass = 0; pass < 6; pass++) {
      effects = [];
      targets = [];
      changed = false;
      const live = new Map();
      visit(createElement(App), "", live);
      for (const [path, old] of frames) {
        if (live.get(path)?.type !== old.type) old.hooks.forEach(h => h.cleanup?.());
      }
      frames = live;
      for (const run of effects) run();
      if (!changed) return;
    }
    unsupported();
  }

  function events() {
    const groups = { keydown: new Set(), keyup: new Set() };
    return {
      addEventListener(type, fn) { groups[type]?.add(fn); },
      removeEventListener(type, fn) { groups[type]?.delete(fn); },
      dispatch(target, event) {
        const direct = target["on" + event.type];
        if (direct) sync(direct.call(target, event));
        for (const fn of [...groups[event.type]]) {
          if (typeof fn !== "function") unsupported();
          sync(fn.call(target, event));
        }
        return direct || groups[event.type].size;
      },
    };
  }
  const win = events(), doc = events();
  const styles = new WeakSet();
  const document = new Proxy({
    createElement(tag) {
      if (tag !== "style") unsupported();
      const style = {};
      styles.add(style);
      return style;
    },
    head: { appendChild(style) { if (!styles.has(style)) unsupported(); return style; } },
    addEventListener: doc.addEventListener, removeEventListener: doc.removeEventListener,
    onkeydown: null, onkeyup: null,
  }, { get: (obj, name) => name in obj ? obj[name] : unsupported() });
  function press(type, key) {
    if (targets.length > 1) unsupported();
    const code = key === " " ? "Space" : /^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : key;
    const keyCode = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
      Enter: 13, Escape: 27, " ": 32 }[key] ?? key.toUpperCase().charCodeAt(0);
    const event = { type, key, code, keyCode, which: keyCode,
      altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, repeat: false,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.cancelBubble = true; },
      get target() { return { closest: () => null }; }, get currentTarget() { return unsupported(); },
    };
    const fn = targets[0]?.[type === "keydown" ? "onKeyDown" : "onKeyUp"];
    if (fn) sync(fn(event));
    const onDoc = !event.cancelBubble && doc.dispatch(document, event);
    const onWin = !event.cancelBubble && win.dispatch(globalThis, event);
    return fn || onDoc || onWin;
  }

  Object.assign(globalThis, {
    window: globalThis, self: globalThis, document, React, Icons, ...hooks,
    useStoredState: (_, initial) => useState(initial), assets: ["", "", ""],
    addEventListener: win.addEventListener, removeEventListener: win.removeEventListener,
    console: new Proxy({}, { get: () => noop }),
  });
  // Browser APIs permitted by validation.ts but absent here should defer
  // to real React instead of surfacing a spurious ReferenceError.
  for (const api of ("Intl navigator screen history location localStorage sessionStorage crypto " +
    "innerWidth innerHeight devicePixelRatio matchMedia getComputedStyle requestAnimationFrame " +
    "cancelAnimationFrame setTimeout setInterval clearTimeout clearInterval fetch URL URLSearchParams " +
    "Image Audio ResizeObserver MutationObserver IntersectionObserver structuredClone queueMicrotask " +
    "dispatchEvent CustomEvent Event KeyboardEvent MouseEvent InputEvent File FileReader Blob " +
    "TextEncoder TextDecoder AbortController AbortSignal FormData Node NodeList Element HTMLElement " +
    "HTMLCanvasElement HTMLInputElement SVGElement DOMParser XMLSerializer CanvasRenderingContext2D " +
    "Path2D ImageData CSS scrollX scrollY scrollTo scrollBy requestIdleCallback cancelIdleCallback"
  ).split(" ")) {
    Object.defineProperty(globalThis, api, { get: unsupported });
  }
  try {
    // Function is QuickJS's own constructor. The generated module sees guest
    // globals and the two arguments only, never this harness's scope or Python.
    const exports = {};
    new Function("exports", "require", source)(exports, load);
    if (!exports.default) throw Error("请用 export default 导出 React 组件。");
    stage = "首屏渲染";
    render(exports.default);
    let handled = false;
    for (const key of keys) {
      stage = "按键 " + (key === " " ? "Space" : key);
      for (const type of ["keydown", "keyup"]) {
        if (press(type, key)) handled = true;
        if (changed) render(exports.default);
      }
    }
    if (keys.length && !handled) unsupported();
    return stringify({ status: "passed", message: handled
      ? "模块、首屏和按键处理运行通过。" : "模块和首屏函数运行通过。" });
  } catch (error) {
    if (error === skip) return stringify({ status: "skipped", message: stage + "需要浏览器验证。" });
    return stringify({ status: "error", message: stage + "：" + String(error?.message || error).slice(0, 300) });
  }
})
