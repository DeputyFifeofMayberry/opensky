// Partly from #791 by @matthex-nara.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  InvalidPlan,
  modelSteps,
  modelTool,
  mutates,
  repeats,
  tool,
  validate,
} = require("../app/commands");
const { needsReview, upToNextLook } = require("../app/controls/guard");

const client = { drag: true };
const drag = {
  action: "drag",
  x: 320,
  y: 340,
  toX: 680,
  toY: 720,
  effect: "none",
};
const click = { action: "click", x: 500, y: 500, effect: "none" };

test("a drag needs two different points on the screen, or nothing in the batch runs", () => {
  const steps = [drag];
  assert.equal(modelSteps(steps, client), steps);
  for (const x of [0, 1000]) validate([{ ...drag, x }], client);
  for (const wrong of [
    ...["x", "y", "toX", "toY"].flatMap((name) =>
      [undefined, null, NaN, "5", -1, 1001].map((value) => ({ [name]: value })),
    ),
    { toX: drag.x, toY: drag.y },
    // Other names aren't guessed.
    { x: undefined, y: undefined, fromX: 320, fromY: 340 },
  ])
    assert.throws(
      () => modelSteps([click, { ...drag, ...wrong }], client),
      (error) =>
        error instanceof InvalidPlan &&
        /x and y.*toX and toY.*0 to 1000/.test(error.hint),
      JSON.stringify(wrong),
    );
  assert.throws(
    () => modelSteps([{ ...drag, effect: undefined }], client),
    /invalid response/,
  );
});

test("a drag that would end on the pixel where it starts is refused", () => {
  // It would be a click.
  const on = (width, height = 1080) => ({
    ...client,
    pixels: () => ({ x: -width, y: 0, width, height }),
  });
  const short = { ...drag, x: 500, y: 500, toX: 500.2, toY: 500 };
  for (const wrong of [short, { ...short, toX: 500, toY: 500.2 }])
    assert.throws(
      () => modelSteps([click, wrong], on(1920)),
      (error) => error instanceof InvalidPlan && /pixel/.test(error.hint),
    );
  // On a larger screen, the same points are two pixels.
  modelSteps([short], on(3840));
  modelSteps([{ ...short, toX: 501 }], on(1920));
  // A small screen has fewer pixels than the grid has points.
  assert.throws(
    () => modelSteps([{ ...drag, x: 2, y: 0, toX: 3, toY: 0 }], on(800, 600)),
    /Invalid position/,
  );
});

test("only a client with drag gets it, and nobody else can send one", () => {
  for (const other of [undefined, {}, { drag: false }, { drag: "true" }]) {
    assert.equal(modelTool(other), tool);
    assert.throws(() => modelSteps([drag], other), /Unsupported action/);
    assert.throws(() => validate([click, drag], other), /Unsupported action/);
  }
  assert.doesNotMatch(JSON.stringify(tool), /drag|toX|toY/);
  const { properties } = modelTool(client).parameters.properties.steps.items;
  assert(properties.action.enum.includes("drag"));
  for (const name of ["toX", "toY"]) {
    assert.equal(properties[name].minimum, 0);
    assert.equal(properties[name].maximum, 1000);
  }
  // Offering it leaves the shared tool alone.
  assert.doesNotMatch(JSON.stringify(tool), /drag|toX|toY/);
});

test("the tool says when a drag moves something", () => {
  assert.match(
    modelTool(client).description,
    /effect move .*file, message, event or card/,
  );
});

test("a drag after a change needs a new picture, and so does a click after a drag", () => {
  assert(needsReview(drag));
  assert(mutates(drag));
  const type = { action: "type", text: "a", effect: "none" };
  for (const first of [click, type, drag]) {
    const { steps, note } = upToNextLook([first, drag]);
    assert.deepEqual(steps, [first]);
    assert.match(note, /Step 2 and later were not sent\. A drag needs/);
  }
  const { steps, note } = upToNextLook([drag, click]);
  assert.deepEqual(steps, [drag]);
  assert.match(note, /A click needs/);
  // Text can replace what the drag selected.
  assert.deepEqual(upToNextLook([drag, type]), { steps: [drag, type] });
});

test("a drag to another place isn’t the same drag", () => {
  assert(repeats([drag], [{ ...drag, x: 330, toY: 710 }]));
  assert(!repeats([drag], [{ ...drag, toX: 500 }]));
  assert(!repeats([drag], [{ ...drag, toY: 500 }]));
});
