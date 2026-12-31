// Opensky shows its own pointer and leaves the person's mouse alone. macOS and
// Windows have one real pointer and send a click to whatever is under it. So
// Opensky borrows it for a few hundredths of a second and puts it back where
// the hand would have left it.
const { setTimeout: wait } = require("node:timers/promises");

// On Windows, Chrome and apps built like it can count a scroll twice when the
// pointer got there less than about 45 milliseconds before.
const wheelRest = 100;

// A drag stays well under the second that somebody can do without their mouse.
const dragRest = 80;
const dragTravel = 300;
const tookControl = "Paused · You took control";
const stillDown =
  "Paused · Windows didn’t let go of the mouse button. Click once to let go.";
const targetChanged = "Paused · The target changed. Ask again.";

class Pointer {
  constructor({
    driver,
    cursor,
    toScreen = (p) => p,
    delay = wait,
    now = () => performance.now(),
  }) {
    Object.assign(this, { driver, cursor, toScreen, delay, now });
  }
  // Never click in the middle of somebody's drag.
  async free(check) {
    for (let i = 0; i < 100; i++) {
      await check();
      if (!this.driver.pressing?.()) return;
      await this.delay(50);
    }
    throw Error("Paused · You took control");
  }
  // `act` sends the input. It runs at most once, right after the last check.
  // `rest` is how long the pointer stays there first.
  async borrow(target, check, act, rest = 15) {
    await this.free(check);
    const home = this.cursor();
    const place = this.toScreen(target);
    // If a drag starts during the loan, let go immediately. Waiting for a
    // release here would keep the person's pointer pinned on Windows.
    const ready = async () => {
      await check();
      if (this.driver.pressing?.()) throw Error("Paused · You took control");
    };
    await this.driver.move(place);
    try {
      // Windows can keep it there, whatever the hand does.
      this.driver.pin?.(place);
      // Apps need a moment to notice what is under the pointer.
      await this.delay(rest);
      await ready();
      // A hand on the mouse may have moved it meanwhile. Moving again is safe.
      // The click itself says where it belongs.
      const now = this.cursor();
      if (now.x !== target.x || now.y !== target.y) {
        await this.driver.move(place);
        await ready();
      }
      await act(place);
      await this.delay(30);
    } finally {
      this.driver.unpin?.();
      try {
        const now = this.cursor();
        const hand = { x: now.x - target.x, y: now.y - target.y };
        // No hand gets that far in this time, or exactly back to where it
        // started. The position wasn't up to date.
        if (
          Math.hypot(hand.x, hand.y) > 200 ||
          (now.x === home.x && now.y === home.y)
        )
          hand.x = hand.y = 0;
        await this.driver.move(
          this.toScreen({
            x: Math.round(home.x + hand.x),
            y: Math.round(home.y + hand.y),
          }),
        );
      } catch {
        // Windows can refuse to read or move the pointer after a click.
        // Keep the result of the input, including any error it reported.
      }
    }
  }
  // Opensky is quitting. There is no time to wait, and nothing runs afterwards.
  letGo() {
    if (!this.dragged) return;
    try {
      this.dragged();
    } catch {
      // Windows can refuse to move it. The button still has to come up.
    }
    this.dragged = null;
    this.driver.letGo();
    this.driver.unpin();
  }
  // Windows only. `check` can be slow, so it runs before the press. While the
  // button is down, only quick looks at the desktop come between two moves.
  // `look` compares the picture. That has to happen before the pointer gets
  // there, because it can light up what's under it.
  async drag(from, to, { check, look: compare = check, signal }) {
    const { driver } = this;
    const start = this.toScreen(from),
      end = this.toScreen(to);
    // Moving the pin first lets the pointer leave its old spot. The hand can't.
    const place = (p) => {
      driver.pin(p);
      driver.move(p);
    };
    await this.free(compare);
    const home = this.toScreen(this.cursor());
    let stay = false;
    try {
      place(start);
      await this.delay(15);
      await check();
      if (driver.pressing()) throw Error(tookControl);
      signal.throwIfAborted();
      place(start);
      const source = driver.rootAt(start);
      const goal = driver.rootAt(end);
      const frame = () => JSON.stringify(driver.frameOf(source));
      const framed = frame();
      let front = driver.active();
      let clicks, strokes;
      const same = (a, b) =>
        a === b || (driver.desktop(a) && driver.desktop(b));
      driver.hold(start, end);
      this.dragged = () => place(start);
      // Returns whether the right window is in front. It can take a moment to
      // get there, and Windows then names none or the taskbar.
      const look = () => {
        // Letting go of their own button also lets go of Opensky's. This comes
        // first: after their click, nothing may move the pointer back.
        if (!driver.holding() || driver.clicks() !== clicks) {
          stay = true;
          throw Error(tookControl);
        }
        signal.throwIfAborted();
        // A key can change what a drop does. Ctrl copies instead of moving.
        if (driver.typing() || driver.strokes() !== strokes)
          throw Error(tookControl);
        const now = driver.active();
        const right = same(now, front) || same(now, source);
        if (!right && now && !driver.passing(now)) throw Error(targetChanged);
        if (same(now, source)) front = source;
        return right;
      };
      // The press can bring its window forward, right over the place to drop.
      // Moving or resizing that window is fine: then nothing is dropped.
      const uncovered = () => {
        if (!same(driver.rootAt(end), goal) && frame() === framed)
          throw Error(targetChanged);
      };
      const rest = async (ms, at) => {
        for (const until = this.now() + ms; this.now() < until;) {
          await this.delay(10);
          look();
          // Windows forgets the pin when another window comes forward.
          driver.pin(at);
        }
      };
      try {
        clicks = driver.clicks();
        strokes = driver.strokes();
        // Apps need a moment to notice the press, and later the place to drop.
        await rest(dragRest, start);
        uncovered();
        const began = this.now();
        for (let part = 0; part < 1;) {
          // A slow moment makes the next move longer. It still can't jump there.
          part = Math.min(1, part + 1 / 8, (this.now() - began) / dragTravel);
          place({
            x: Math.round(start.x + (end.x - start.x) * part),
            y: Math.round(start.y + (end.y - start.y) * part),
          });
          await this.delay(10);
          look();
        }
        await rest(dragRest, end);
        if (!look()) throw Error(targetChanged);
        uncovered();
        place(end);
      } catch (error) {
        if (!stay) {
          try {
            place(start);
          } catch {
            // Windows can refuse to move it. The button still has to come up.
          }
          await this.delay(30);
        }
        throw error;
      } finally {
        // Only the release is tried again. Until it works, the pointer stays:
        // moving it would take the item along.
        const until = this.now() + 1000;
        while (!driver.letGo()) {
          if (this.now() >= until) {
            stay = true;
            this.dragged = null;
            throw Error(stillDown);
          }
          await this.delay(50);
        }
        this.dragged = null;
      }
      // The app has to get to the release while the pointer is still there.
      await this.delay(30);
    } finally {
      driver.unpin();
      try {
        if (!stay) driver.move(home);
      } catch {
        // As above, the step itself worked or already says why it didn't.
      }
    }
  }
}

// How late the shared screen can be on Windows. It sends up to 24 pictures a
// second, and what changed was in them 25 to 113 milliseconds later when
// measured.
const pictureLag = 120;

// Opensky checks that nothing changed at a target before it clicks, and its own
// pointer is right there. macOS and Windows 11 leave it out of pictures of the
// screen. Windows 10 can't do that for a see-through window, so it fades there
// until the picture is taken.
class Unseen {
  // Windows refuses while the window is hidden, even if it agrees as soon as it
  // shows. So `leftOut` asks for every picture, which takes no time.
  constructor({ win, leftOut, showing, delay = wait }) {
    Object.assign(this, { win, leftOut, showing, delay, reading: 0 });
  }
  async read(picture) {
    if (this.win.isDestroyed() || !this.showing()) return picture();
    if (this.leftOut()) {
      await this.settled;
      return picture();
    }
    this.reading++;
    clearTimeout(this.timer);
    if (!this.gone) {
      this.win.setOpacity(0);
      this.gone = this.delay(pictureLag);
    }
    try {
      await this.gone;
      return await picture();
    } finally {
      // The next picture often follows soon. It stays away until then, or each
      // of them would wait again.
      if (!--this.reading) this.timer = setTimeout(() => this.show(), 300);
    }
  }
  // From now on, Windows leaves out what was in its pictures before, such as a
  // label. The latest one can still have it.
  leave() {
    this.settled = this.delay(pictureLag);
  }
  // Right away, such as when it starts to move. Never in a picture.
  show() {
    if (this.reading || !this.gone) return;
    clearTimeout(this.timer);
    this.gone = null;
    if (!this.win.isDestroyed()) this.win.setOpacity(1);
  }
}

// Use the driver's coordinate space. Grid 1000 is the last pixel of this
// display, even when a different display starts immediately beside it. A place
// belongs to the pixel that it's in. Rounded up, the last half pixel of
// Maximize would be on Close. The tiny amount makes up for how numbers are
// stored, so a pixel's own place always leads back to it.
function gridPoint(bounds, { x, y }) {
  const offset = (value, extent) =>
    Math.min(extent - 1, Math.floor((value * extent) / 1000 + 1e-6));
  return {
    x: bounds.x + offset(x, bounds.width),
    y: bounds.y + offset(y, bounds.height),
  };
}

module.exports = {
  Pointer,
  Unseen,
  gridPoint,
  pictureLag,
  stillDown,
  wheelRest,
};
