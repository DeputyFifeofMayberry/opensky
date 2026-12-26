// Drags with the real mouse, only inside a window of its own. Keep your hands
// off the mouse while it runs. Start it through run-window.js.
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
if (process.platform !== "win32" || process.env.OPENSKY_REAL_INPUT !== "1") {
  // Electron would show an error in a window and wait there.
  console.error(
    "This moves the real mouse. Set OPENSKY_REAL_INPUT=1 on Windows.",
  );
  process.exit(1);
}

const page = `<!doctype html><meta charset="utf-8"><title>Drag check</title>
<style>
  body { margin: 0; font: 16px/20px sans-serif; background: white }
  body > * { position: absolute; margin: 0 }
  #canvas { left: 20px; top: 20px; border: 0; background: #eee }
  #slider { left: 20px; top: 250px; width: 300px }
  #text { left: 20px; top: 300px; white-space: nowrap }
  #item { left: 400px; top: 20px; width: 100px; height: 60px; background: #9cf }
  #area { left: 400px; top: 200px; width: 200px; height: 100px; background: #cfc }
</style>
<canvas id="canvas" width="300" height="200"></canvas>
<input id="slider" type="range" min="0" max="100" value="20">
<p id="text">Drag across these words to select them.</p>
<div id="item" draggable="true">Item</div><div id="area">Drop area</div>
<script>
  const $ = (id) => document.getElementById(id);
  let points = [], dropped = 0;
  for (const type of ["pointerdown", "pointermove", "pointerup"])
    $("canvas").addEventListener(type, (e) => {
      if (type === "pointerdown") $("canvas").setPointerCapture(e.pointerId);
      const pen = $("canvas").getContext("2d");
      if (type === "pointerdown") pen.moveTo(e.offsetX, e.offsetY);
      if (e.buttons & 1) pen.lineTo(e.offsetX, e.offsetY), pen.stroke();
      if (e.buttons & 1 || type === "pointerup")
        points.push([type, e.clientX, e.clientY]);
    });
  $("item").ondragstart = (e) => e.dataTransfer.setData("text/plain", "item");
  $("area").ondragover = (e) => e.preventDefault();
  $("area").ondrop = (e) => { e.preventDefault(); dropped++; };
  const spot = (element, x, y) => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width * x, y: box.top + box.height * y };
  };
  const thumb = (value) => ({
    x: $("slider").getBoundingClientRect().left + 8 + 284 * value / 100,
    y: spot($("slider"), 0, 0.5).y,
  });
  const letter = (at) => {
    const range = document.createRange();
    range.setStart($("text").firstChild, at);
    range.setEnd($("text").firstChild, at + 1);
    const box = range.getBoundingClientRect();
    return { x: box.left, y: box.top + box.height / 2 };
  };
  window.reset = () => {
    points = [];
    dropped = 0;
    $("slider").value = 20;
    getSelection().removeAllRanges();
  };
  window.places = () => ({
    canvas: [{ x: 40, y: 40 }, { x: 280, y: 180 }],
    slider: [thumb(20), thumb(80)],
    text: [letter(5), letter(17)],
    item: [spot($("item"), 0.5, 0.5), spot($("area"), 0.5, 0.5)],
  });
  window.read = () => ({
    points, dropped, slider: +$("slider").value, text: String(getSelection()),
  });
</script>`;

// Moving a window edge blocks the process that owns the window. In the app that
// is another program, so here the drag gets a process of its own too.
function showWindow() {
  const { app, BrowserWindow, screen } = require("electron");
  app.setPath("userData", process.argv[2]);
  app.on("window-all-closed", () => {});
  const fail = (error) => {
    console.error(error);
    app.exit(1);
  };
  const timer = setTimeout(() => fail("The check took too long."), 45000);
  const open = (options) =>
    new BrowserWindow({
      show: false,
      alwaysOnTop: true,
      webPreferences: { sandbox: true, contextIsolation: true },
      ...options,
    });
  app
    .whenReady()
    .then(async () => {
      const { x, y } = screen.getPrimaryDisplay().workArea;
      const win = open({ x: x + 60, y: y + 60, width: 700, height: 420 });
      const other = open({ x: x + 800, y: y + 60, width: 220, height: 140 });
      const size = win.getBounds();
      const run = (code) => win.webContents.executeJavaScript(code);
      await win.loadURL("data:text/html," + encodeURIComponent(page));
      await other.loadURL("data:text/html,<title>Another window</title>");
      const commands = {
        async reset(focus) {
          win.setBounds(size);
          await run("reset()");
          const target = focus === "other" ? other : win;
          target.show();
          target.focus();
          await wait(150);
        },
        async places() {
          const inside = win.getContentBounds();
          const outside = win.getBounds();
          // The border you grab to resize is just outside the visible one.
          const edge = {
            x: outside.x + outside.width - 4,
            y: outside.y + Math.round(outside.height / 2),
          };
          const places = Object.entries(await run("places()")).map(
            ([name, ends]) => [
              name,
              ends.map((p) => ({ x: inside.x + p.x, y: inside.y + p.y })),
            ],
          );
          places.push(["edge", [edge, { x: edge.x - 120, y: edge.y }]]);
          const pixels = (p) =>
            screen.dipToScreenPoint({ x: Math.round(p.x), y: Math.round(p.y) });
          return {
            ends: Object.fromEntries(
              places.map(([name, ends]) => [name, ends.map(pixels)]),
            ),
            origin: pixels(inside),
            scale: screen.getDisplayMatching(outside).scaleFactor,
            windows: [win, other].map((w) =>
              String(w.getNativeWindowHandle().readBigUInt64LE()),
            ),
          };
        },
        read: async () => ({
          ...(await run("read()")),
          width: win.getBounds().width,
        }),
      };
      const child = require("node:child_process").fork(__filename, [], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        stdio: "inherit",
      });
      child.on("message", ({ name, value }) =>
        commands[name](value).then((reply) => child.send({ reply }), fail),
      );
      child.on("exit", (code) => {
        clearTimeout(timer);
        app.exit(code ?? 1);
      });
    })
    .catch(fail);
}

async function dragAll() {
  const native = require("../app/native");
  const { Pointer } = require("../app/pointer");
  const user = require("koffi").load("user32.dll");
  const inject = user.func(
    "void mouse_event(uint32_t, uint32_t, uint32_t, uint32_t, uintptr_t)",
  );
  const ask = (name, value) =>
    new Promise((resolve) => {
      process.once("message", ({ reply }) => resolve(reply));
      process.send({ name, value });
    });
  await ask("reset");
  const { ends, origin, scale, windows } = await ask("places");
  let longest = 0,
    slowest = 0;

  // `midway` runs once, at the fifth move after the press.
  async function drag(name, { midway, push, focus } = {}) {
    await ask("reset", focus);
    const before = await ask("read");
    const abort = new AbortController();
    const seen = { moves: 0, presses: 0, releases: 0 };
    const driver = {
      ...native,
      hold(from, to) {
        native.hold(from, to);
        seen.presses++;
        seen.down = performance.now();
      },
      move(p) {
        native.move(p);
        if (!seen.down || seen.up) return;
        if (++seen.moves !== 5) return;
        midway?.(abort);
        seen.midway = performance.now();
        seen.place = native.cursorPixels();
      },
      letGo() {
        const done = native.letGo();
        seen.releases++;
        seen.up = performance.now();
        return done;
      },
    };
    const pointer = new Pointer({
      driver,
      cursor: () => native.cursorPixels(),
      delay: async (ms) => {
        // A hand that pushes the mouse the whole time.
        if (push && seen.down && !seen.up) inject(1, 25, -15, 0, 0);
        await wait(ms);
      },
    });
    const [from, to] = ends[name];
    const check = async () => {
      for (const p of [from, to])
        assert.equal(
          String(native.rootAt(p)),
          windows[0],
          "Something covers the test window.",
        );
    };
    try {
      await pointer.drag(from, to, { check, signal: abort.signal });
    } catch (error) {
      seen.error = error.message;
    }
    seen.end = native.cursorPixels();
    assert.equal(native.holding(), false, "The button is still down.");
    await wait(150);
    const after = await ask("read");
    assert.deepEqual([seen.presses, seen.releases], [1, 1], seen.error);
    seen.held = Math.round(seen.up - seen.down);
    seen.stopped = Math.round(seen.up - seen.midway);
    return { ...seen, before, after };
  }
  const inPage = (p) => ({
    x: (p.x - origin.x) / scale,
    y: (p.y - origin.y) / scale,
  });
  const near = (a, b) => Math.abs(a - b) <= 2;

  const moved = {
    canvas: ({ after }) => {
      const [, x, y] = after.points.at(-1);
      const end = inPage(ends.canvas[1]);
      assert(near(x, end.x) && near(y, end.y), `The line ends at ${x}, ${y}.`);
      return `${after.points.length} points, ends at ${x}, ${y}`;
    },
    slider: ({ after }) => {
      assert(near(after.slider, 80), `The slider is at ${after.slider}.`);
      return `value ${after.slider}`;
    },
    text: ({ after }) => {
      assert.equal(after.text, "across these");
      return `selected "${after.text}"`;
    },
    item: ({ after }) => {
      assert.equal(after.dropped, 1);
      return "dropped once";
    },
    edge: ({ before, after }) => {
      const change = before.width - after.width;
      assert(near(change * scale, 120), `The width changed by ${change}.`);
      return `width ${before.width} to ${after.width}`;
    },
  };
  for (const [name, result] of Object.entries(moved)) {
    const done = await drag(name);
    assert.equal(done.error, undefined);
    assert(done.held <= 1000, `The button was down for ${done.held} ms.`);
    longest = Math.max(longest, done.held);
    console.log(`${name}: ${result(done)}, held ${done.held} ms`);
  }
  for (const name of Object.keys(moved)) {
    const done = await drag(name, {
      midway: (abort) => abort.abort(Error("Cancelled")),
    });
    assert.equal(done.error, "Cancelled");
    assert(done.stopped <= 200, `It let go after ${done.stopped} ms.`);
    slowest = Math.max(slowest, done.stopped);
    const { points: was, ...before } = done.before;
    const { points, ...after } = done.after;
    if (name === "canvas") {
      const [type, x, y] = points.at(-1);
      const start = inPage(ends.canvas[0]);
      assert.equal(type, "pointerup");
      assert(near(x, start.x) && near(y, start.y), `Let go at ${x}, ${y}.`);
    }
    assert.deepEqual(after, before, `${name} didn't stay in place.`);
    console.log(`${name}: Stop left it in place, let go in ${done.stopped} ms`);
  }

  const pushed = await drag("canvas", { push: true });
  assert.equal(pushed.error, undefined);
  const [a, b] = ends.canvas.map(inPage);
  const off = pushed.after.points.map(([, x, y]) =>
    Math.abs(y - (a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x))),
  );
  assert(Math.max(...off) <= 2, `The path is off by ${Math.max(...off)}.`);
  moved.canvas(pushed);
  console.log(
    `hand on the mouse: path off by at most ${Math.max(...off).toFixed(1)} pixels`,
  );

  // The same event as a person who clicks: the button comes up.
  const clicked = await drag("canvas", { midway: () => inject(4, 0, 0, 0, 0) });
  assert.equal(clicked.error, "Paused · You took control");
  assert.deepEqual(clicked.end, clicked.place);
  assert.equal(clicked.moves, 5);
  console.log(
    `click during a drag: stayed at ${clicked.end.x}, ${clicked.end.y}, button up`,
  );

  const behind = await drag("slider", { focus: "other" });
  assert.equal(behind.error, undefined);
  moved.slider(behind);
  assert.equal(String(native.active()), windows[0]);
  console.log("window behind another: came forward, and the drag went on");
  console.log(`Longest hold ${longest} ms. Slowest release ${slowest} ms.`);
}

if (process.type === "browser") showWindow();
else
  dragAll().then(
    () => process.exit(0),
    (error) => {
      const native = require("../app/native");
      if (native.holding()) native.letGo();
      console.error(error);
      process.exit(1);
    },
  );
