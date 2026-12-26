// Starts a packaged Opensky in a throwaway profile, with a fake AI on this
// computer that sends bad replies. It only draws labels: no click, no key, no
// model call. Your own settings and keys aren't read.
const { spawn } = require("node:child_process");
const {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { createServer } = require("node:http");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

let calls = 0;
const label = (x) => {
  const steps = [{ action: "label", effect: "none", x, y: 100, text: "Hi" }];
  const args = { name: "desktop", arguments: JSON.stringify({ steps }) };
  const call = { id: "call-" + ++calls, type: "function", function: args };
  return { message: { tool_calls: [call] }, finish_reason: "tool_calls" };
};
const say = (content) => ({ message: { content }, finish_reason: "stop" });
const outside = 1920;
// What the AI sends, and what the bar has to say after exactly those replies.
const cases = {
  "a correction after each bad plan": [
    [label(outside), label(300), label(outside), label(500), say("Saved it")],
    /Saved it/,
  ],
  "silence after a step": [
    [label(300), say(""), say("")],
    /can’t tell if it’s finished/,
  ],
  "an empty first reply": [[say(""), say("All fine")], /All fine/],
  "two bad plans in a row": [[label(outside), label(outside)], /can’t use/],
};

async function until(test, what, seconds = 20) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    const result = await test();
    if (result) return result;
    await wait(200);
  }
  throw Error("The packaged app failed: " + what);
}

async function checkPackage(exe, version) {
  let replies = [];
  let extra = 0;
  const server = createServer((request, response) => {
    request.resume().on("end", () => {
      response.setHeader("content-type", "application/json");
      if (request.method === "GET")
        return response.end('{"data":[{"id":"fake"}]}');
      if (!replies.length) extra++;
      const choices = [replies.shift() ?? say("Unexpected request")];
      response.end(JSON.stringify({ choices }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const customBaseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const profile = mkdtempSync(join(tmpdir(), "opensky-package-"));
  writeFileSync(
    join(profile, "preferences.json"),
    JSON.stringify({
      onboarded: true,
      provider: "custom",
      customBaseUrl,
      models: { custom: "fake" },
      automaticUpdates: false,
    }),
  );
  const env = {
    ...process.env,
    OPENSKY_CUSTOM_API_KEY: "synthetic",
    OPENSKY_CUSTOM_BASE_URL: customBaseUrl,
    OPENSKY_MODEL: "fake",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(
    exe,
    ["--user-data-dir=" + profile, "--remote-debugging-port=0"],
    { env, stdio: "ignore" },
  );
  const exited = new Promise((resolve) => app.once("exit", resolve));
  try {
    const portFile = join(profile, "DevToolsActivePort");
    const page = await until(async () => {
      if (!existsSync(portFile)) return;
      const port = readFileSync(portFile, "utf8").split("\n")[0];
      const pages = await fetch(`http://127.0.0.1:${port}/json`)
        .then((response) => response.json())
        .catch(() => []); // It isn't listening yet.
      return pages.find(({ url }) => url.endsWith("bar.html"));
    }, "the bar didn't open");
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) =>
      Object.assign(socket, { onopen: resolve, onerror: reject }),
    );
    const waiting = new Map();
    socket.onmessage = ({ data }) => {
      const { id, result } = JSON.parse(data);
      waiting.get(id)?.(result);
    };
    const run = async (expression) => {
      const id = waiting.size + 1;
      const params = { expression, awaitPromise: true, returnByValue: true };
      const { result, exceptionDetails } = await new Promise((resolve) => {
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params }));
      });
      if (exceptionDetails) throw Error(exceptionDetails.text);
      return result.value;
    };
    await until(
      async () =>
        (await run('sky.invoke("settings").then((s) => s.version)')) ===
        version,
      "it isn't version " + version,
    );
    // The bar takes the keyboard a moment after it opens. After a request, that
    // would count as a takeover.
    await until(
      () => run("document.hasFocus()"),
      "the bar didn't get the keyboard",
    );
    for (const [name, [answers, expected]] of Object.entries(cases)) {
      replies = [...answers];
      await run(
        'input.value = "Mark the button for me"; $("command").requestSubmit()',
      );
      await until(
        async () =>
          !replies.length &&
          expected.test(await run("document.body.innerText")),
        name,
      );
      if (extra) throw Error("The packaged app failed: " + name);
      console.log("Packaged app handles " + name);
    }
  } finally {
    app.kill();
    await Promise.race([exited, wait(5000)]);
    server.close();
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 200,
    });
  }
}
module.exports = { checkPackage };
