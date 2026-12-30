const test = require("node:test");
const assert = require("node:assert/strict");
const { Pointer, Unseen } = require("../app/pointer");

// One real pointer, moved by Opensky and by a hand. No desktop.
function desk({ hand = () => {}, pressing = () => false } = {}) {
  const state = { at: { x: 10, y: 20 }, log: [], waits: 0 };
  const driver = {
    move(p) {
      state.at = { ...p };
      state.log.push(["move", p.x, p.y]);
    },
    pressing: () => pressing(state),
  };
  const pointer = new Pointer({
    driver,
    cursor: () => ({ ...state.at }),
    delay: async () => hand(state, ++state.waits),
  });
  return Object.assign(state, { pointer });
}
const target = { x: 500, y: 300 };
const fine = async () => {};

test("a click borrows the mouse and puts it back", async () => {
  const d = desk();
  await d.pointer.borrow(target, fine, (p) => d.log.push(["click", p.x, p.y]));
  assert.deepEqual(d.log, [
    ["move", 500, 300],
    ["click", 500, 300],
    ["move", 10, 20],
  ]);
});

test("a borrowed mouse can rest on the target for longer before the input", async () => {
  const d = desk();
  d.pointer.delay = async (ms) => d.log.push(["wait", ms]);
  const act = () => d.log.push(["input"]);
  await d.pointer.borrow(target, fine, act);
  await d.pointer.borrow(target, fine, act, 100);
  assert.deepEqual(
    d.log.filter(([kind]) => kind !== "move"),
    [["wait", 15], ["input"], ["wait", 30]].concat([
      ["wait", 100],
      ["input"],
      ["wait", 30],
    ]),
  );
});

test("a moving hand doesn't stop the click, and keeps its movement", async () => {
  const d = desk({
    hand: (state) => (state.at = { x: state.at.x + 40, y: state.at.y - 5 }),
  });
  const clicks = [];
  await d.pointer.borrow(target, fine, (p) => clicks.push([p.x, p.y, d.at.x]));
  // It went back on target first, and the click happened once.
  assert.deepEqual(clicks, [[500, 300, 500]]);
  assert.deepEqual(d.at, { x: 50, y: 15 });
});

test("Stop while the mouse is borrowed sends no click and gives it back", async () => {
  const d = desk();
  let checks = 0;
  const check = async () => {
    if (++checks === 2) throw Error("Cancelled");
  };
  await assert.rejects(
    d.pointer.borrow(target, check, () => assert.fail("clicked")),
    /Cancelled/,
  );
  assert.deepEqual(d.at, { x: 10, y: 20 });
});

test("Stop or a changed target during a corrective move prevents input", async () => {
  for (const reason of ["Cancelled", "target changed"]) {
    const d = desk({ hand: (state) => state.at.x++ });
    const { driver } = d.pointer;
    const move = driver.move;
    let stopped = false;
    driver.move = async (p) => {
      move(p);
      if (d.log.length === 2) {
        await Promise.resolve();
        stopped = true;
      }
    };
    const check = async () => {
      if (stopped) throw Error(reason);
    };
    await assert.rejects(
      d.pointer.borrow(target, check, () => assert.fail("sent input")),
      { message: reason },
    );
    assert.deepEqual(d.at, { x: 10, y: 20 });
  }
});

test("a drag starting while the pointer is borrowed releases it without clicking", async () => {
  const d = desk({ pressing: (state) => state.waits > 0 });
  const { driver } = d.pointer;
  driver.pin = () => d.log.push(["pin"]);
  driver.unpin = () => d.log.push(["unpin"]);
  await assert.rejects(
    d.pointer.borrow(target, fine, () => assert.fail("clicked")),
    /You took control/,
  );
  assert.equal(d.waits, 1);
  assert.deepEqual(d.log, [
    ["move", 500, 300],
    ["pin"],
    ["unpin"],
    ["move", 10, 20],
  ]);
});

test("a failed click isn't repeated, and the mouse still goes back", async () => {
  const d = desk();
  let clicks = 0;
  await assert.rejects(
    d.pointer.borrow(target, fine, () => {
      clicks++;
      throw Error("blocked");
    }),
    /blocked/,
  );
  assert.equal(clicks, 1);
  assert.deepEqual(d.at, { x: 10, y: 20 });
});

test("a click that opened something still counts if the mouse can't go back", async () => {
  const d = desk();
  const { driver } = d.pointer;
  const { move } = driver;
  let clicks = 0;
  driver.move = (p) => {
    // An app that runs as administrator came to the front.
    if (clicks) throw Error("Windows blocked input to this window.");
    move(p);
  };
  await d.pointer.borrow(target, fine, () => clicks++);
  assert.equal(clicks, 1);
  // Without a click, it still says why.
  await assert.rejects(
    d.pointer.borrow(target, fine, () => {}),
    /blocked input/,
  );
});

test("losing the pointer after a click preserves the result of the click", async () => {
  for (const blocked of [false, true]) {
    const d = desk();
    d.pointer.driver.unpin = () => {
      d.log.push(["unpin"]);
      d.pointer.cursor = () => {
        throw Error("The target changed");
      };
    };
    const result = d.pointer.borrow(target, fine, () => {
      d.log.push(["click"]);
      if (blocked) throw Error("Windows blocked input");
    });
    if (blocked) await assert.rejects(result, /Windows blocked input/);
    else await result;
    assert.deepEqual(d.log, [["move", 500, 300], ["click"], ["unpin"]]);
  }
});

test("losing the pointer before a click still prevents input", async () => {
  const d = desk();
  d.pointer.driver.pin = () => {
    d.pointer.cursor = () => {
      throw Error("The target changed");
    };
  };
  await assert.rejects(
    d.pointer.borrow(target, fine, () => d.log.push(["click"])),
    /target changed/,
  );
  assert.deepEqual(d.log, [["move", 500, 300]]);
});

test("Windows holds it on the target and always lets go", async () => {
  for (const fails of [false, true]) {
    const d = desk();
    const { driver } = d.pointer;
    driver.pin = (p) => d.log.push(["pin", p.x, p.y]);
    driver.unpin = () => d.log.push(["unpin"]);
    await d.pointer
      .borrow(target, fine, () => {
        d.log.push(["click"]);
        if (fails) throw Error("blocked");
      })
      .catch(() => {});
    assert.deepEqual(
      d.log.map(([name]) => name),
      ["move", "pin", "click", "unpin", "move"],
    );
  }
});

test("a late position never throws the mouse across the screen", async () => {
  const d = desk();
  const moves = [];
  // macOS can report the old position just after a move.
  d.pointer.cursor = () => ({ x: 10, y: 20 });
  d.pointer.driver.move = (p) => moves.push([p.x, p.y]);
  await d.pointer.borrow(target, fine, () => {});
  assert.deepEqual(moves.at(-1), [10, 20]);
});

test("a late position near the target leaves the mouse where it was", async () => {
  const d = desk();
  const moves = [];
  // The target is close, so the distance alone can't show that it's late.
  d.pointer.cursor = () => ({ x: 10, y: 20 });
  d.pointer.driver.move = (p) => moves.push([p.x, p.y]);
  await d.pointer.borrow({ x: 90, y: 60 }, fine, () => {});
  assert.deepEqual(moves.at(-1), [10, 20]);
});

test("it waits for a drag to end, and gives up without touching the mouse", async () => {
  const d = desk({ pressing: (state) => state.waits < 3 });
  await d.pointer.borrow(target, fine, () => d.log.push(["click"]));
  assert.equal(d.waits, 5);
  const stuck = desk({ pressing: () => true });
  await assert.rejects(
    stuck.pointer.borrow(target, fine, () => assert.fail("clicked")),
    /You took control/,
  );
  assert.deepEqual(stuck.log, []);
});

// A Windows desktop with one button and a clock that only waits can move.
// `during` runs after each wait while the button is down.
function dragDesk({ during = () => {}, refuse = () => false } = {}) {
  const state = {
    at: { x: 10, y: 20 },
    time: 0,
    front: "app",
    down: false,
    person: 0,
    typing: false,
    strokes: 0,
    log: [],
    path: [],
    refused: 0,
  };
  const abort = new AbortController();
  const put = (p) => {
    state.at = { x: p.x, y: p.y };
    if (state.down) state.path.push([p.x, p.y]);
  };
  const driver = {
    move: put,
    pin: (p) => ((state.pinned = true), put(p)),
    unpin: () => (state.pinned = false),
    active: () => state.front,
    rootAt: ({ x }) => (x < 400 ? "source" : (state.over ?? "other")),
    frameOf: () => state.frame ?? { x: 0, y: 0, width: 400, height: 800 },
    desktop: () => false,
    passing: (window) => window === "taskbar",
    pressing: () => state.down,
    holding: () => state.down,
    clicks: () => state.person,
    typing: () => state.typing,
    strokes: () => state.strokes,
    hold(p, end) {
      assert.equal(state.down, false);
      assert.deepEqual([state.at, end], [{ x: p.x, y: p.y }, drop]);
      state.down = true;
      state.pressed = state.time;
      state.log.push(["press", p.x, p.y]);
    },
    letGo() {
      if (refuse(state)) {
        state.refused++;
        return false;
      }
      state.down = false;
      state.released = state.time;
      state.log.push(["release", state.at.x, state.at.y]);
      return true;
    },
  };
  const pointer = new Pointer({
    driver,
    cursor: () => ({ ...state.at }),
    now: () => state.time,
    delay: async (ms) => {
      // Windows wakes a program up to one tick late.
      state.time += ms + 16;
      if (state.down) during(state);
    },
  });
  const drag = (check = fine) =>
    pointer.drag(grab, drop, { check, signal: abort.signal });
  return Object.assign(state, { pointer, driver, drag, abort });
}
const grab = { x: 100, y: 100 };
const drop = { x: 700, y: 400 };

test("a drag presses once, moves through points between and releases once", async () => {
  const d = dragDesk();
  await d.drag();
  assert.deepEqual(d.log, [
    ["press", 100, 100],
    ["release", 700, 400],
  ]);
  const between = new Set(
    d.path.map(([x]) => x).filter((x) => x > 100 && x < 700),
  );
  assert(between.size >= 5, `only ${between.size} points between`);
  for (const [i, [x, y]] of d.path.entries()) {
    assert(Math.abs((x - 100) / 2 - (y - 100)) <= 1, "it stays on the line");
    assert(!i || x >= d.path[i - 1][0], "it never goes back");
  }
  // The person gets the mouse back where it was.
  assert.deepEqual([d.at, d.pinned], [{ x: 10, y: 20 }, false]);
});

test("Stop, an error or another window returns a drag to its start within 0.2 seconds", async () => {
  for (const [stop, message] of [
    [(d) => d.abort.abort(Error("Cancelled")), "Cancelled"],
    [(d) => (d.front = "elsewhere"), /target changed/],
    [
      (d) =>
        (d.driver.move = () => {
          throw Error("blocked");
        }),
      "blocked",
    ],
  ]) {
    let stopped;
    const d = dragDesk({
      during(state) {
        if (stopped != null || state.at.x < 300) return;
        stopped = state.time;
        stop(d);
      },
    });
    await assert.rejects(d.drag(), { message });
    assert.deepEqual(d.log, [
      ["press", 100, 100],
      ["release", 100, 100],
    ]);
    assert(d.released - stopped <= 200, `${d.released - stopped} ms`);
    assert.equal(d.pinned, false);
  }
});

test("Stop before the press sends nothing", async () => {
  const d = dragDesk();
  let checks = 0;
  await assert.rejects(
    d.drag(async () => {
      if (++checks === 2) d.abort.abort(Error("Cancelled"));
    }),
    /Cancelled/,
  );
  assert.deepEqual([d.log, d.at], [[], { x: 10, y: 20 }]);
});

test("the dragged window may come forward, and then has to stay there", async () => {
  // Windows names no window, or the taskbar, for a moment in between.
  const d = dragDesk({
    during(state) {
      if (state.at.x > 150) state.front = null;
      if (state.at.x > 250) state.front = "taskbar";
      if (state.at.x > 350) state.front = "source";
    },
  });
  await d.drag();
  assert.deepEqual(d.log.at(-1), ["release", 700, 400]);
  for (const later of ["app", null]) {
    const back = dragDesk({
      during(state) {
        if (state.at.x > 200) state.front = "source";
        if (state.at.x > 400) state.front = later;
      },
    });
    await assert.rejects(back.drag(), /target changed/);
    assert.deepEqual(back.log.at(-1), ["release", 100, 100]);
  }
});

test("a click by the person ends the drag without another movement", async () => {
  for (const click of [
    // They let go of the button Opensky holds, or press any button.
    (state) => (state.down = false),
    (state) => state.person++,
    // Their click can bring another window forward, or come with Stop.
    (state) => {
      state.person++;
      state.front = "elsewhere";
    },
    (state) => {
      state.down = false;
      state.abort.abort();
    },
  ]) {
    let place;
    const d = dragDesk({
      during(state) {
        if (place || state.at.x < 300) return;
        place = { ...state.at };
        click(state);
      },
    });
    await assert.rejects(d.drag(), { message: "Paused · You took control" });
    assert.deepEqual(d.at, place);
    assert.deepEqual([d.down, d.pinned], [false, false]);
  }
});

test("a key pressed during a drag takes it back to its start", async () => {
  // Ctrl would copy what the person agreed to move. A quick tap can be over
  // before the next look.
  for (const key of [
    (state) => (state.typing = true),
    (state) => state.strokes++,
  ])
    for (const from of [grab.x, 300, drop.x]) {
      let pressed = false;
      const d = dragDesk({
        during(state) {
          if (pressed || state.at.x < from) return;
          pressed = true;
          key(state);
        },
      });
      await assert.rejects(d.drag(), { message: "Paused · You took control" });
      assert.deepEqual(d.log, [
        ["press", 100, 100],
        ["release", 100, 100],
      ]);
      assert.deepEqual([d.at, d.pinned], [{ x: 10, y: 20 }, false]);
    }
});

test("a hand on the mouse can't change the path of a drag", async () => {
  const seen = [];
  const d = dragDesk({
    during(state) {
      // Windows keeps a pinned pointer where it is.
      if (!state.pinned) state.at = { x: state.at.x + 40, y: state.at.y - 30 };
      seen.push([state.at.x, state.at.y]);
    },
  });
  // Another window coming forward makes Windows forget the pin.
  const { move } = d.driver;
  d.driver.move = (p) => {
    assert(d.pinned || !d.down, "every move starts with a pin");
    move(p);
  };
  await d.drag();
  for (const [x, y] of seen)
    assert(Math.abs((x - 100) / 2 - (y - 100)) <= 1, `${x}, ${y}`);
  assert.deepEqual(d.log.at(-1), ["release", 700, 400]);
});

test("a drag holds the button for at most a second, also on a busy computer", async () => {
  for (const pause of [0, 400]) {
    let paused = false;
    const d = dragDesk({
      during(state) {
        if (paused || state.at.x < 300) return;
        paused = true;
        state.time += pause;
      },
    });
    await d.drag();
    assert(d.released - d.pressed <= 1000, `${d.released - d.pressed} ms`);
  }
});

test("a refused release is tried again, and nothing else is", async () => {
  for (const stop of [false, true]) {
    const d = dragDesk({
      refuse: (state) => state.refused < 3,
      during: (state) => stop && state.at.x > 300 && d.abort.abort(),
    });
    if (stop) await assert.rejects(d.drag(), { name: "AbortError" });
    else await d.drag();
    assert.equal(d.refused, 3);
    assert.deepEqual(d.log, [
      ["press", 100, 100],
      stop ? ["release", 100, 100] : ["release", 700, 400],
    ]);
    assert.deepEqual([d.at, d.pinned], [{ x: 10, y: 20 }, false]);
  }
});

test("a release Windows keeps refusing is given up after a second and explained", async () => {
  for (const stop of [false, true]) {
    let first;
    const d = dragDesk({
      refuse(state) {
        first ??= state.time;
        return true;
      },
      during: (state) => stop && state.at.x > 300 && d.abort.abort(),
    });
    await assert.rejects(d.drag(), {
      message:
        "Paused · Windows didn’t let go of the mouse button. Click once to let go.",
    });
    assert(d.refused > 1);
    assert(d.time - first >= 900 && d.time - first <= 1100);
    assert.deepEqual(d.log, [["press", 100, 100]]);
    // Going home with the button down would take the item along.
    assert.deepEqual([d.at, d.pinned], [stop ? grab : drop, false]);
  }
});

test("a drag waits for a button the person holds, and gives up without pressing", async () => {
  const d = dragDesk();
  let looks = 0;
  const own = d.driver.pressing;
  d.driver.pressing = () => ++looks < 4 || own();
  await d.drag();
  assert.deepEqual(d.log.at(0), ["press", 100, 100]);
  assert(d.pressed >= 150);
  const stuck = dragDesk();
  stuck.driver.pressing = () => true;
  await assert.rejects(stuck.drag(), /You took control/);
  assert.deepEqual([stuck.log, stuck.at], [[], { x: 10, y: 20 }]);
});

test("a window that covers the drop point stops the drag", async () => {
  const back = [
    ["press", 100, 100],
    ["release", 100, 100],
  ];
  // Right after the press, or while the pointer is on its way.
  for (const from of [grab.x, 400])
    for (const over of ["source", "popup"]) {
      const d = dragDesk({
        during: (state) => {
          if (state.at.x >= from) state.over = over;
        },
      });
      await assert.rejects(d.drag(), /target changed/);
      assert.deepEqual(d.log, back);
      // It never even left if that was clear before the first move.
      if (from === grab.x) assert(d.path.every(([x]) => x === grab.x));
    }
  // Moving or resizing that window itself changes what is there.
  for (const over of ["source", "behind"]) {
    const d = dragDesk({
      during: (state) => {
        if (state.at.x < 400) return;
        state.over = over;
        state.frame = { x: 600, y: 300, width: 400, height: 800 };
      },
    });
    await d.drag();
    assert.deepEqual(d.log.at(-1), ["release", 700, 400]);
  }
});

test("a drag pins the mouse again when a window that came forward let it go", async () => {
  let free = 0;
  const d = dragDesk({
    during: (state) => {
      if (!state.pinned) free++;
      if (state.time - state.pressed < 40) state.pinned = false;
    },
  });
  await d.drag();
  assert.equal(free, 0);
});

test("a counter that fails right after the press still lets go", async () => {
  const d = dragDesk();
  d.driver.clicks = () => {
    throw Error("no counter");
  };
  await assert.rejects(d.drag(), /no counter/);
  assert.equal(d.down, false);
});

test("quitting during a drag goes back and lets go at once", async () => {
  let quit = false;
  const d = dragDesk({
    during(state) {
      if (quit || state.at.x < 300) return;
      quit = true;
      d.pointer.letGo();
      assert.deepEqual([d.down, d.pinned, d.at], [false, false, grab]);
    },
  });
  await assert.rejects(d.drag(), /You took control/);
  assert.deepEqual(d.log[1], ["release", 100, 100]);
  assert.deepEqual(d.at, grab, "nothing moves afterwards");
  // Without a drag there is nothing to let go of.
  const idle = dragDesk();
  idle.pointer.letGo();
  await idle.drag();
  idle.pointer.letGo();
  assert.equal(idle.log.length, 2);
});

function overlay(extra) {
  const log = [];
  const win = {
    isDestroyed: () => false,
    setOpacity: (value) => log.push(value),
  };
  const delay = async () => log.push("wait");
  const read = async () => (log.push("read"), "picture");
  const unseen = new Unseen({ win, showing: () => true, delay, ...extra });
  return { log, read, unseen };
}

test("it fades its pointer for a picture where Windows can't leave it out", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hidden = overlay({ leftOut: () => false, showing: () => false });
  assert.equal(await hidden.unseen.read(hidden.read), "picture");
  assert.deepEqual(hidden.log, ["read"]);

  const { log, read, unseen } = overlay({ leftOut: () => false });
  assert.equal(await unseen.read(read), "picture");
  assert.deepEqual(log.splice(0), [0, "wait", "read"]);
  // Pictures that follow soon don't blink and wait again.
  t.mock.timers.tick(250);
  await unseen.read(read);
  t.mock.timers.tick(250);
  assert.deepEqual(log.splice(0), ["read"]);
  t.mock.timers.tick(50);
  assert.deepEqual(log.splice(0), [1]);
  // It comes back after a failure, and only after the last of two pictures.
  const failed = unseen.read(() => Promise.reject(Error("no screen")));
  const other = unseen.read(read);
  unseen.show();
  await assert.rejects(failed, /no screen/);
  await other;
  t.mock.timers.tick(300);
  assert.deepEqual(log.splice(0), [0, "wait", "read", 1]);
  // It's back at once when it moves or clicks, and the next picture waits.
  await unseen.read(read);
  unseen.show();
  unseen.show();
  t.mock.timers.tick(300);
  await unseen.read(read);
  assert.deepEqual(log.splice(0), [0, "wait", "read", 1, 0, "wait", "read"]);
});

test("a picture doesn't wait where Windows leaves the pointer out", async () => {
  // Windows refuses for a hidden window. That was the answer Opensky kept, so
  // each picture on Windows 11 took 120 ms longer than it had to.
  let shown = false;
  const { log, read, unseen } = overlay({
    leftOut: () => shown,
    showing: () => shown,
  });
  await unseen.read(read);
  shown = true;
  for (let i = 0; i < 3; i++) await unseen.read(read);
  assert.deepEqual(log.splice(0), ["read", "read", "read", "read"]);
  // Only a label that was up without the pointer has to leave first.
  unseen.leave();
  await unseen.read(read);
  assert.deepEqual(log, ["wait", "read"]);
});
