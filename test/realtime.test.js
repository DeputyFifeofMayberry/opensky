const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { Readable } = require("node:stream");
const { setImmediate: tick } = require("node:timers/promises");
const Live = require("../app/realtime");
const { longPause } = require("../app/commands");
const { trouble } = require("../app/trouble");

class Socket extends EventEmitter {
  readyState = 0;
  sent = [];
  open() {
    this.readyState = 1;
    this.emit("open");
  }
  close() {
    this.readyState = 3;
  }
  send(str) {
    this.sent.push(JSON.parse(str));
  }
}

function setup(overrides = {}) {
  const errors = [];
  const done = [];
  const acted = [];
  const client = new Live(
    "fake",
    {
      preferences: "",
      status: () => {},
      done: (s) => done.push(s),
      error: (s) => errors.push(s),
      cancel: () => {},
      frame: async () => "data:image/jpeg;base64,AA==",
      act: async (steps) => {
        acted.push(steps);
      },
      ...overrides,
    },
    Socket,
  );
  return { client, ws: client.ws, errors, done, acted };
}

test("malformed WebSocket JSON calls error callback instead of throwing uncaught SyntaxError", () => {
  const { ws, errors } = setup();
  ws.open();
  assert.doesNotThrow(() => ws.emit("message", Buffer.from("{bad json")));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Invalid OpenAI Realtime message/);
  assert.equal(ws.readyState, 3);
});

test("a closed or superseded Realtime request leaves the screen and callbacks alone", async () => {
  const calls = [];
  const { client, ws } = setup({
    arm: () => calls.push("arm"),
    cancel: () => calls.push("cancel"),
    status: () => calls.push("status"),
    frame: async () => calls.push("frame"),
  });
  await client.respond(client.generation - 1, "old request");
  client.close();
  await client.ask("late request");
  assert.deepEqual(calls, []);
  assert.deepEqual(ws.sent, []);
  assert.deepEqual(client.queue, []);
});

test("closing before socket open discards queued frames and sends nothing on late open", async () => {
  const { client, ws } = setup();
  await client.ask("Hello");
  assert.ok(client.queue.length > 0);
  client.close();
  ws.open();
  assert.deepEqual(ws.sent, []);
});

test("interrupting a queued request sends neither the old screen nor a cancellation on open", async () => {
  const { client, ws, errors } = setup();
  await client.ask("first");
  client.interrupt();
  ws.open();
  assert.deepEqual(
    ws.sent.map((event) => event.type),
    ["session.update"],
  );
  assert.deepEqual(errors, []);
});

test("replacing a queued request keeps live audio and only the latest prompt, image and controls", async () => {
  const frames = ["first", "latest"];
  const { client, ws, errors } = setup({
    frame: async () => frames.shift(),
    observe: async (frame) => "controls for " + frame,
  });
  client.audio(Uint8Array.of(1, 2));
  await client.ask("first request");
  client.audio(Uint8Array.of(3, 4));
  await client.ask("replacement");
  ws.open();
  assert.deepEqual(
    ws.sent.map((event) => event.type),
    [
      "session.update",
      "input_audio_buffer.append",
      "input_audio_buffer.append",
      "conversation.item.create",
      "response.create",
    ],
  );
  assert.deepEqual(
    ws.sent.slice(1, 3).map((event) => event.audio),
    ["AQI=", "AwQ="],
  );
  assert.deepEqual(ws.sent[3].item.content, [
    { type: "input_image", image_url: "latest" },
    { type: "input_text", text: "controls for latest" },
    { type: "input_text", text: "replacement" },
  ]);
  assert.equal(ws.sent[4].response.metadata.turn, "2");
  assert.deepEqual(errors, []);
});

test("a late capture failure cannot close a replacement voice turn", async () => {
  const capture = Promise.withResolvers();
  let frames = 0;
  const { ws, errors } = setup({
    frame: async () => (++frames === 2 ? capture.promise : "screen"),
  });
  ws.open();
  const speech = (event) =>
    ws.emit("message", JSON.stringify({ type: "input_audio_buffer." + event }));
  speech("speech_started");
  // Commit before the preview resolves, forcing a fresh capture.
  speech("committed");
  assert.equal(frames, 2);
  speech("speech_started");
  await tick();
  speech("committed");
  await tick();
  capture.reject(Error("Screen capture timed out."));
  await tick();
  assert.deepEqual(errors, []);
  assert.equal(ws.readyState, 1);
  assert.deepEqual(
    ws.sent
      .filter((e) => e.type === "response.create")
      .map((e) => e.response.metadata.turn),
    ["2"],
  );
});

test("a failed preview still closes the current voice turn", async () => {
  const { ws, errors } = setup({
    frame: async () => {
      throw Error("No screen");
    },
  });
  ws.open();
  ws.emit(
    "message",
    JSON.stringify({ type: "input_audio_buffer.speech_started" }),
  );
  await tick();
  assert.deepEqual(errors, ["No screen"]);
  assert.equal(ws.readyState, 3);
});

test("Realtime gives the same advice for service errors after the connection opens", async () => {
  const { translate } = require("../app/i18n");
  for (const locale of ["en", "ko", "zh-Hans", "zh-Hant"]) {
    const tr = (text) => translate(locale, text);
    for (const [details, status] of [
      [{ code: 401 }, 401],
      [{ code: "402" }, 429],
      [{ code: "rate_limit_exceeded" }, 429],
      [{ code: "insufficient_quota" }, 429],
      [{ type: "server_error" }, 500],
      [{ code: "server_error" }, 500],
      [{ code: 503 }, 503],
      [{ code: "unknown" }, null],
      [{ code: { toString: "unknown" } }, null],
    ]) {
      let expected = tr("Response interrupted.");
      if (status) {
        const before = setup({ tr });
        before.ws.emit(
          "unexpected-response",
          {},
          { statusCode: status, resume() {} },
        );
        expected = before.errors[0];
      }
      const error = { ...details, message: "service details" };
      for (const event of [
        { type: "error", error },
        {
          type: "response.done",
          response: {
            metadata: { turn: "1" },
            status: "failed",
            status_details: { error },
          },
        },
      ]) {
        const { client, ws, errors, done, acted } = setup({ tr });
        ws.open();
        await client.ask("Hi");
        ws.emit("message", JSON.stringify(event));
        await tick();
        assert.deepEqual(errors, [expected]);
        assert.deepEqual([done, acted], [[], []]);
      }
    }
  }
});

test("a stale failure or an already cancelled response leaves the current turn alone", async () => {
  const { client, ws, errors } = setup();
  ws.open();
  await client.ask("Hi");
  await client.receive({
    type: "error",
    error: { code: "response_cancel_not_active" },
  });
  await client.receive({
    type: "response.done",
    response: {
      metadata: { turn: "0" },
      status: "failed",
      status_details: { error: { code: "server_error" } },
    },
  });
  assert.deepEqual(errors, []);
  assert.equal(ws.readyState, 1);
  client.close();
});

test("error event without nested error payload fails cleanly", async () => {
  const { client, ws, errors, done, acted } = setup();
  ws.open();
  await client.receive({ type: "error" });
  assert.equal(errors.length, 1);
  assert.ok(errors[0]);
  assert.deepEqual(done, []);
  assert.deepEqual(acted, []);
});

test("response.done rejects missing or non-array output without calling done or act", async () => {
  for (const response of [
    { metadata: { turn: "1" }, status: "completed" },
    { metadata: { turn: "1" }, status: "completed", output: null },
    { metadata: { turn: "1" }, status: "completed", output: {} },
    { metadata: { turn: "1" }, status: "completed", output: [null] },
  ]) {
    const { client, ws, done, acted } = setup();
    ws.open();
    await client.ask("Hi");
    await assert.rejects(
      client.receive({ type: "response.done", response }),
      /Invalid OpenAI Realtime response/,
    );
    assert.deepEqual(done, []);
    assert.deepEqual(acted, []);
  }

  const viaSocket = setup();
  viaSocket.ws.open();
  await viaSocket.client.ask("Hi");
  viaSocket.ws.emit(
    "message",
    Buffer.from(
      JSON.stringify({
        type: "response.done",
        response: { metadata: { turn: "1" }, status: "completed" },
      }),
    ),
  );
  await new Promise((r) => setImmediate(r));
  assert.equal(viaSocket.errors.length, 1);
  assert.match(viaSocket.errors[0], /Invalid OpenAI Realtime response/);
  assert.deepEqual(viaSocket.done, []);
  assert.deepEqual(viaSocket.acted, []);
});

test("response.done completes normally for valid text-only responses", async () => {
  const { client, ws, done, errors, acted } = setup();
  ws.open();
  await client.ask("Hi");
  await client.receive({
    type: "response.created",
    response: { id: "r1", metadata: { turn: "1" } },
  });
  await client.receive({
    type: "response.output_text.delta",
    response_id: "r1",
    delta: "All set.",
  });
  await client.receive({
    type: "response.done",
    response: {
      metadata: { turn: "1" },
      status: "completed",
      output: [{ type: "message", role: "assistant" }],
    },
  });
  assert.deepEqual(done, ["All set."]);
  assert.deepEqual(errors, []);
  assert.deepEqual(acted, []);
});

test("malformed function_call arguments surface a clean tool error", async () => {
  const { client, ws } = setup();
  ws.open();
  await client.ask("Hi");
  const malformed = (call_id) =>
    client.receive({
      type: "response.done",
      response: {
        metadata: { turn: "1" },
        status: "completed",
        output: [
          {
            type: "function_call",
            name: "desktop",
            arguments: "null",
            call_id,
          },
        ],
      },
    });
  await malformed("c1");
  await assert.rejects(malformed("c2"), /Expected 1–8 actions/);
});

test("an invalid later tool cannot leak its arguments or run a partial batch", async () => {
  const { client, ws, done, acted } = setup();
  ws.open();
  await client.ask("Go down");
  const call = {
    type: "function_call",
    name: "desktop",
    call_id: "one",
    arguments: JSON.stringify({
      steps: [{ action: "scroll", effect: "none", dy: 200 }],
    }),
  };
  const reply = (one, two) =>
    client.receive({
      type: "response.done",
      response: {
        metadata: { turn: "1" },
        status: "completed",
        output: [
          { ...call, call_id: one },
          { ...call, call_id: two, arguments: "private, broken JSON" },
        ],
      },
    });
  await reply("one", "two");
  assert.deepEqual(acted, []);
  assert.doesNotMatch(JSON.stringify(ws.sent), /private/);
  await assert.rejects(reply("three", "four"), {
    message: "Invalid tool arguments from OpenAI.",
  });
  assert.deepEqual(acted, []);
  assert.deepEqual(done, []);
});

// OpenAI answers before the live connection opens, and only its code says why.
test("Realtime tells a location that OpenAI doesn’t serve from a wrong key", async () => {
  const { translate } = require("../app/i18n");
  const other = "Check your OpenAI API key and access to this Realtime model.";
  const error = (code) =>
    JSON.stringify({ error: { code, message: "private" } });
  for (const locale of ["en", "ko", "zh-Hans", "zh-Hant"])
    for (const [body, message] of [
      [
        error("unsupported_country_region_territory"),
        "OpenAI isn’t available in your location. Choose another AI.",
      ],
      [error("model_not_found"), other],
      ["{private", other],
      ["", other],
    ]) {
      const tr = (text) => translate(locale, text);
      const { ws, errors } = setup({ tr });
      const res = Readable.from(body ? [Buffer.from(body)] : []);
      ws.emit(
        "unexpected-response",
        {},
        Object.assign(res, { statusCode: 403 }),
      );
      for (let i = 0; i < 50 && !errors.length; i++) await tick();
      assert.deepEqual(errors, [tr(message)]);
    }
  // Stopped before the reason arrived: nothing more to say.
  const { client, ws, errors } = setup();
  const res = new Readable({ read() {} });
  ws.emit("unexpected-response", {}, Object.assign(res, { statusCode: 403 }));
  client.close();
  res.push(error("unsupported_country_region_territory"));
  res.push(null);
  for (let i = 0; i < 20; i++) await tick();
  assert.deepEqual(errors, []);
});

test("Realtime connection failures use fixed messages without upstream text", () => {
  const { translate } = require("../app/i18n");
  const unreachable =
    "Could not reach OpenAI Realtime. Check your network or proxy settings.";
  const certificate =
    "Could not verify the OpenAI Realtime server certificate. Check your device clock or contact your network administrator.";
  const failed = "OpenAI Realtime connection failed. Try again.";
  const unavailable =
    "OpenAI Realtime is temporarily unavailable. Try again shortly.";
  for (const locale of ["en", "ko", "zh-Hans", "zh-Hant"]) {
    const tr = (text) => translate(locale, text);
    for (const [status, message] of [
      [401, "Check your OpenAI API key."],
      [
        429,
        "OpenAI rate limit or quota reached. Check your usage and try again.",
      ],
      [500, unavailable],
      [503, unavailable],
      [404, "OpenAI Realtime refused the connection."],
    ]) {
      const { ws, errors } = setup({ tr });
      let resumed = false;
      ws.emit(
        "unexpected-response",
        {},
        { statusCode: status, resume: () => (resumed = true) },
      );
      ws.emit("error", Error("Unexpected server response: " + status));
      ws.emit("close");
      assert.ok(resumed);
      assert.deepEqual(errors, [tr(message)]);
      if (locale !== "en") assert.notEqual(tr(message), message);
    }
    for (const [error, message] of [
      [
        { code: "ENOTFOUND" },
        "Could not resolve OpenAI Realtime. Check your network and DNS.",
      ],
      [{ code: "ECONNREFUSED" }, unreachable],
      [{ code: "ECONNRESET" }, unreachable],
      [{ code: "EHOSTUNREACH" }, unreachable],
      [{ code: "CERT_HAS_EXPIRED" }, certificate],
      [{ code: "ERR_TLS_CERT_ALTNAME_INVALID" }, certificate],
      [
        { message: "Opening handshake has timed out" },
        "OpenAI Realtime connection timed out. Try again.",
      ],
      [{ code: "CERT_UNKNOWN" }, failed],
      [{}, failed],
    ]) {
      const { ws, errors } = setup({ tr });
      ws.emit(
        "error",
        Object.assign(
          Error(error.message ?? "connect 192.0.2.1:443 api.openai.com"),
          error,
        ),
      );
      assert.deepEqual(errors, [tr(message)]);
      if (locale !== "en") assert.notEqual(tr(message), message);
    }
  }
});

test("Realtime validates the completed response before spending one screen", async () => {
  const sent = [];
  const { client, ws, acted } = setup({
    bind: (frame) => async (steps) => void sent.push({ frame, steps }),
  });
  ws.open();
  await client.ask("move down");
  const metadata = { turn: "1" };
  const response = { metadata, status: "completed", id: "r1" };
  const steps = [{ action: "scroll", effect: "none", dy: 200 }];
  const call = {
    type: "function_call",
    status: "completed",
    name: "desktop",
    call_id: "a",
    arguments: JSON.stringify({ steps }),
  };
  await client.receive({ type: "response.created", response });
  await client.receive({
    type: "response.output_item.done",
    response_id: "r1",
    item: call,
  });
  assert.deepEqual(sent, []);
  const frame = "data:image/jpeg;base64,AA==";
  await client.receive({
    type: "response.done",
    response: { ...response, output: [call, { ...call, call_id: "b" }] },
  });
  assert.deepEqual(sent.splice(0), [{ frame, steps }]);
  const outputs = ws.sent
    .map((m) => (typeof m === "string" ? JSON.parse(m) : m))
    .filter((m) => m.item?.type === "function_call_output")
    .map(({ item }) => [item.call_id, item.output]);
  assert.deepEqual(outputs[0], ["a", "Executed"]);
  assert.equal(outputs[1][0], "b");
  assert.match(outputs[1][1], /^Not sent\./);
  await client.ask("move down");
  await client.receive({
    type: "response.done",
    response: { metadata: { turn: "2" }, status: "completed", output: [call] },
  });
  assert.deepEqual(acted, []);
  assert.deepEqual(sent, [{ frame: "data:image/jpeg;base64,AA==", steps }]);
  client.close();
});

test("Realtime silence cannot confirm a click held for a new picture", async () => {
  const { upToNextLook } = require("../app/controls/guard");
  const ran = [];
  const { client, ws, done } = setup({
    bind: () => async (plan) => {
      const { steps, note } = upToNextLook(plan);
      ran.push(...steps);
      return note;
    },
  });
  ws.open();
  const first = { action: "open", effect: "none", text: "calculator" };
  const second = { action: "click", effect: "none", x: 800, y: 100 };
  let id = 0;
  const send = (turn, ...calls) =>
    client.receive({
      type: "response.done",
      response: {
        metadata: { turn: String(turn) },
        status: "completed",
        output: calls.map((steps) => ({
          type: "function_call",
          name: "desktop",
          call_id: "call" + ++id,
          arguments: JSON.stringify({ steps }),
        })),
      },
    });
  await client.ask("Open Calculator and click 8");
  await send(1, [first, second]);
  await send(1);
  assert.deepEqual(ran, [first]);
  assert.deepEqual(done, ["Paused. Ask to continue."]);
  await client.ask("Open Calculator and click 8");
  await send(2, [first], [second]);
  await send(2);
  assert.deepEqual(ran, [first, first]);
  assert.equal(done[1], "Paused. Ask to continue.");
  await client.ask("Open Calculator and click 8");
  await send(3, [first, second]);
  await send(3, [second]);
  await send(3);
  assert.equal(done[2], "Done");
  assert.deepEqual(ran, [first, first, first, second]);
  client.close();
});

test("instructions name the folder record saves to on each system", () => {
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  const file = require.resolve("../app/realtime");
  const folder = (value) => {
    Object.defineProperty(process, "platform", { value });
    delete require.cache[file];
    try {
      return /record saves a WebM in (\w+)\./.exec(
        require("../app/realtime").instructions,
      )?.[1];
    } finally {
      Object.defineProperty(process, "platform", platform);
      delete require.cache[file];
    }
  };
  // The app saves to app.getPath("videos"), which is Movies on a Mac.
  assert.equal(folder("darwin"), "Movies");
  assert.equal(folder("win32"), "Videos");
  assert.equal(folder("linux"), "Videos");
});

test("Realtime restricts a control click to the opted-in screen binding", async () => {
  for (const shared of [true, false]) {
    const sent = [];
    const steps = [
      { action: "click_control", ref: "c111111111111-1", effect: "none" },
    ];
    const { client, ws, acted } = setup({
      controlRefs: shared,
      observe: async () => (shared ? "Latest control" : ""),
      bind: () => async (batch) => sent.push(batch),
      zoom: assert.fail,
    });
    ws.open();
    const schema = JSON.stringify(ws.sent[0].session.tools);
    assert.equal(schema.includes("click_control"), shared);
    assert.doesNotMatch(schema, /"zoom"/);
    await client.ask("Select the menu");
    const request = client.receive({
      type: "response.done",
      response: {
        metadata: { turn: "1" },
        status: "completed",
        output: [
          {
            type: "function_call",
            status: "completed",
            name: "desktop",
            call_id: "ref",
            arguments: JSON.stringify({ steps }),
          },
        ],
      },
    });
    if (shared) await request;
    else await assert.rejects(request, /Unsupported action/);
    assert.deepEqual(sent, shared ? [steps] : []);
    assert.deepEqual(acted, []);
    client.close();
  }
});

const click = (x) => ({ action: "click", effect: "none", x, y: 5 });
const plan = (call_id, steps, more) => ({
  type: "function_call",
  status: "completed",
  name: "desktop",
  call_id,
  arguments: JSON.stringify({ steps }),
  ...more,
});
const popup = (message) =>
  trouble(message, { connection: "openai", platform: "win32", tr: (s) => s })
    .id;
// One session with scripted replies. A step can start before its reply ends.
function talk(overrides = {}) {
  let frames = 0,
    replies = 0;
  const bound = [];
  const all = setup({
    frame: async () => "frame-" + ++frames,
    ...(overrides.early
      ? {}
      : {
          bind: (frame) => async (steps) => void bound.push([frame, steps]),
        }),
    ...overrides,
  });
  const { client, ws } = all;
  ws.open();
  const send = async (event) => {
    ws.emit("message", Buffer.from(JSON.stringify(event)));
    for (let i = 0; i < 4; i++) await tick();
  };
  const reply = async (output, more = {}) => {
    const id = "r" + ++replies;
    const metadata = { turn: String(client.generation) };
    await send({ type: "response.created", response: { id, metadata } });
    for (const item of output)
      if (item.type === "function_call")
        await send({
          type: "response.output_item.done",
          response_id: id,
          item,
        });
    await send({
      type: "response.done",
      response: { id, metadata, status: "completed", output, ...more },
    });
  };
  const says = async (delta) => {
    const id = "r" + ++replies;
    const metadata = { turn: String(client.generation) };
    await send({ type: "response.created", response: { id, metadata } });
    await send({ type: "response.output_text.delta", response_id: id, delta });
    await send({
      type: "response.done",
      response: {
        id,
        metadata,
        status: "completed",
        output: [{ type: "message" }],
      },
    });
  };
  const heard = () =>
    ws.sent
      .filter(({ item }) => item?.type === "function_call_output")
      .map(({ item }) => [item.call_id, item.output]);
  return { ...all, bound, reply, says, heard, send };
}
const cutOff = (reason = "max_output_tokens") => ({
  status: "incomplete",
  status_details: { type: "incomplete", reason },
});

test("Realtime can correct every rejected plan that follows a usable one", async () => {
  for (const early of [false, true]) {
    const live = talk({ early });
    await live.client.ask("Click Save");
    for (const [i, x] of [1920, 100, 300, 1920, 500].entries())
      await live.reply([plan("call-" + i, [click(x)])]);
    await live.says("Saved");
    assert.deepEqual([live.errors, live.done], [[], ["Saved"]]);
    const acted = [100, 300, 500].map((x) => [click(x)]);
    // Each correction was made with a new picture.
    const frames = ["frame-2", "frame-3", "frame-5"];
    if (early) assert.deepEqual(live.acted, acted);
    else
      assert.deepEqual(
        live.bound,
        acted.map((steps, i) => [frames[i], steps]),
      );
    assert.equal(live.ws.readyState, 1);
    assert.deepEqual(
      live.heard().map(([id, text]) => [id, /^Nothing ran\. /.test(text)]),
      [0, 1, 2, 3, 4].map((i) => ["call-" + i, i === 0 || i === 3]),
    );
    live.client.close();
  }
});

test("Realtime can correct a reply that can’t be used once", async () => {
  const good = plan("fine", [click(5)]);
  for (const [output, more] of [
    [[plan("bad", [click(1920)])]],
    [[plan("bad", [{ ...click(5), effect: undefined }])]],
    [[plan("bad", undefined)]],
    [[plan("bad", [], { arguments: '{"private' })]],
    [[plan("bad", [click(5)], { name: "private_tool" })]],
    [[plan("bad", [click(5)], { status: "incomplete" })]],
    [[good, plan("bad", [click(5)], { name: "private_tool" })]],
    [[plan("bad", [click(5)], { status: "incomplete" })], cutOff()],
    [[], cutOff()],
    [[{ type: "message" }], cutOff()],
    [[]],
    [[{ type: "message" }]],
  ]) {
    const calls = output.filter(({ call_id }) => call_id);
    const again = output.map((item) =>
      item.call_id ? { ...item, call_id: item.call_id + "-again" } : item,
    );
    for (const second of [[plan("good", [click(7)])], again]) {
      const live = talk();
      await live.client.ask("Click Save");
      await live.reply(output, more);
      assert.deepEqual([live.bound, live.done, live.errors], [[], [], []]);
      assert.deepEqual(
        live.heard().map(([id]) => id),
        calls.map(({ call_id }) => call_id),
      );
      for (const [, text] of live.heard())
        assert.match(text, /^Nothing ran\. \S/);
      assert.doesNotMatch(JSON.stringify(live.ws.sent), /private/);
      if (second === again) {
        await live.reply(again, more);
        assert.deepEqual(live.bound, []);
        // Silence twice pauses the request, and the conversation goes on.
        if (!calls.length && !more) {
          assert.deepEqual(
            [live.done, live.errors],
            [["Paused. Ask to continue."], []],
          );
          live.client.close();
          continue;
        }
        assert.deepEqual(live.done, []);
        assert.equal(live.errors.length, 1);
        assert.equal(live.ws.readyState, 3);
        if (!more) assert.equal(popup(live.errors[0]), "unusable");
        continue;
      }
      await live.reply(second);
      await live.says("Saved");
      assert.deepEqual(live.bound, [["frame-2", [click(7)]]]);
      assert.deepEqual([live.done, live.errors], [["Saved"], []]);
      live.client.close();
    }
  }
});

test("an empty Realtime reply after a step is the end, but not after a slip", async () => {
  const done = talk();
  await done.client.ask("Click Save");
  await done.reply([plan("a", [click(5)])]);
  await done.reply([]);
  assert.deepEqual([done.done, done.errors], [["Done"], []]);
  // The next request starts from the beginning.
  await done.client.ask("Click Save again");
  await done.reply([]);
  assert.deepEqual([done.done, done.errors], [["Done"], []]);

  const missing = talk();
  await missing.client.ask("Click Save");
  await missing.reply([plan("a", [click(5)])]);
  await missing.reply([plan("b", [click(1920)])]);
  await missing.reply([]);
  assert.deepEqual(
    [missing.done, missing.errors],
    [["Paused. Ask to continue."], []],
  );
});

test("Realtime never corrects a used ID, an unknown control, a filter or a started call", async () => {
  const ref = {
    action: "click_control",
    ref: "c111111111111-1",
    effect: "none",
  };
  for (const [output, more] of [
    [[plan("a", [click(1920)])]],
    [[plan("", [click(1920)])]],
    [[plan("b", [ref])]],
    [[plan("b", [click(1920)]), plan("c", [ref])]],
    [[plan("b", [click(1920)]), plan("b", [click(5)])]],
    [[], cutOff("content_filter")],
    [[], { status: "failed" }],
  ]) {
    const live = talk();
    await live.client.ask("Click Save");
    await live.reply([plan("a", [click(5)])]);
    const sent = live.ws.sent.length;
    await live.reply(output, more);
    assert.deepEqual([live.bound.length, live.errors.length], [1, 1]);
    assert.equal(live.ws.sent.length, sent);
  }
  // Without a binding, the first call starts before the rest is known.
  const started = talk({ early: true });
  await started.client.ask("Click Save");
  await started.reply([plan("a", [click(5)]), plan("b", [click(1920)])]);
  assert.deepEqual(started.acted, [[click(5)]]);
  assert.deepEqual([started.errors.length, started.done], [1, []]);
  assert.equal(started.ws.readyState, 3);
});

test("Stop, new speech or a new request discards a Realtime correction", async () => {
  for (const stop of [
    ({ client }) => client.interrupt(),
    ({ send }) => send({ type: "input_audio_buffer.speech_started" }),
    ({ client }) => void client.ask("Something else"),
  ]) {
    const held = Promise.withResolvers();
    let looks = 0;
    const live = talk({
      observe: async () => {
        if (++looks === 2) await held.promise;
        return "";
      },
    });
    await live.client.ask("Click Save");
    const { generation } = live.client;
    await live.reply([plan("bad", [click(1920)])]);
    const asked = () =>
      live.ws.sent.filter(
        ({ response }) => response?.metadata.turn === String(generation),
      ).length;
    assert.equal(asked(), 1);
    await stop(live);
    held.resolve();
    for (let i = 0; i < 4; i++) await tick();
    assert.equal(asked(), 1);
    await live.send({
      type: "response.done",
      response: {
        metadata: { turn: String(generation) },
        status: "completed",
        output: [plan("late", [click(7)])],
      },
    });
    assert.deepEqual([live.bound, live.errors], [[], []]);
    live.client.close();
  }
});

test("Realtime corrections count toward the 20 rounds", async () => {
  const live = talk();
  await live.client.ask("Play the game");
  for (let i = 0; i <= 20; i++)
    await live.reply([plan("call-" + i, [click(i % 2 ? i : 1920)])]);
  assert.equal(live.bound.length, 10);
  assert.deepEqual(live.errors, [longPause]);
});

test("a valid call after a rejected one never starts early", async () => {
  const live = talk({ early: true });
  await live.client.ask("Click Save");
  await live.reply([plan("bad", [click(1920)]), plan("rest", [click(5)])]);
  assert.deepEqual([live.acted, live.errors], [[], []]);
  await live.reply([plan("good", [click(7)])]);
  assert.deepEqual([live.acted, live.errors], [[[click(7)]], []]);
  live.client.close();
});

test("a noise that Realtime has no answer to isn’t a failed request", async () => {
  const missed = [];
  const live = talk({ missed: (brief) => missed.push(brief) });
  const hear = async () => {
    await live.send({ type: "input_audio_buffer.speech_started" });
    await live.send({ type: "input_audio_buffer.committed" });
  };
  await hear();
  await live.reply([]);
  assert.deepEqual(missed, []);
  await live.reply([]);
  assert.deepEqual([missed, live.done, live.errors], [[true], [], []]);
  assert.equal(live.ws.readyState, 1);
  // A spoken request with a step that can’t run pauses.
  await hear();
  await live.reply([plan("bad", [click(1920)])]);
  await live.reply([]);
  assert.deepEqual(
    [missed.length, live.done, live.errors],
    [1, ["Paused. Ask to continue."], []],
  );
});

test("function_call arguments without any steps get a clean answer", async () => {
  const { client, ws, errors, acted } = setup();
  ws.open();
  await client.ask("Hi");
  await client.receive({
    type: "response.done",
    response: {
      metadata: { turn: "1" },
      status: "completed",
      output: [
        {
          type: "function_call",
          name: "desktop",
          arguments: "null",
          call_id: "c1",
        },
      ],
    },
  });
  const answer = ws.sent.find((m) => m.item?.type === "function_call_output");
  assert.match(answer.item.output, /^Nothing ran\. Expected 1–8 actions\./);
  assert.deepEqual([errors, acted], [[], []]);
  client.close();
});

test("Realtime hears why a plan can't run and plans again, but not twice in a row", async () => {
  const ran = [];
  const { client, ws, done, errors } = setup({
    bind:
      () =>
      async ([{ x }]) =>
        void ran.push(x),
  });
  ws.open();
  await client.ask("Click Save");
  let id = 0;
  const send = async (turn, ...plans) => {
    const from = ws.sent.length;
    await client.receive({
      type: "response.done",
      response: {
        metadata: { turn: String(turn) },
        status: "completed",
        output: plans.map((step) => ({
          type: "function_call",
          status: "completed",
          name: "desktop",
          call_id: "c" + ++id,
          arguments: JSON.stringify({ steps: [{ effect: "none", ...step }] }),
        })),
      },
    });
    return ws.sent
      .slice(from)
      .filter((m) => m.item?.type === "function_call_output")
      .map((m) => m.item.output);
  };
  const click = (x) => ({ action: "click", x, y: 5 });
  const wrong = { action: "open", text: "Blender" };
  for (const x of [100, 300]) {
    // A wrong second plan stops the first one too.
    const outputs = await send(1, click(x), wrong);
    assert.equal(outputs.length, 2);
    for (const output of outputs)
      assert.match(output, /^Nothing ran\. Unsupported app\. Use open only/);
    assert.equal(ws.sent.at(-1).type, "response.create");
    assert.deepEqual(await send(1, click(x)), ["Executed"]);
  }
  assert.deepEqual([ran, done, errors], [[100, 300], [], []]);
  await send(1, wrong);
  await assert.rejects(send(1, click(1920)), /Invalid position/);
  // A new request starts with its own chance.
  await client.ask("Click Save");
  assert.equal((await send(2, wrong)).length, 1);
  // Nothing ran, so silence doesn't mean that it's done.
  await send(2);
  assert.deepEqual([ran, done], [[100, 300], ["Paused. Ask to continue."]]);
  client.close();
});
