// The real app, a made-up AI and a made-up window, on a throwaway machine.
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), http = require("node:http");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [, , dir, scale = ""] = process.argv; const exe = process.env.EXE || "";
const out = path.resolve("shots/" + path.basename(path.resolve(dir)) + scale); fs.mkdirSync(out, { recursive: true });
let failed = 0; const say = (ok, name, more = "") => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + path.basename(path.resolve(dir)).slice(0,5) + " " + name + (scale && " @" + scale), more); };
let plan = [], n = 0, names = [], said1 = [], sent = 0;
http.createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
    const body = JSON.parse(b || "{}"); const all = JSON.stringify(body.messages || "").match(/data:image\/jpeg;base64,([^"]+)/g) || [];
    if (all.length) fs.writeFileSync(path.join(out, ++n + ".jpg"), Buffer.from(all.at(-1).split(",")[1], "base64"));
    const told = [...(body.messages || [])].filter((m) => m.role === "tool").at(-1)?.content; if (told) said1.push(typeof told === "string" ? told : JSON.stringify(told)); const next = plan.shift(); let list = [];
    { const t = (JSON.stringify(body.messages || "").replace(/\\+"/g, '"').match(/center x, center y, ref\][^\[]*(\[\[.*?\]\])/g) || []).at(-1); try { list = JSON.parse(t.slice(t.indexOf("[["))); } catch {} }
    names.push(list.map((c) => c[1]).slice(0, 14).join(", "));
    const wanted = (n) => list.find((c) => (n instanceof RegExp ? n.test(c[1]) : c[1] === n));
    const steps = typeof next === "function" ? next(wanted) : next;
    if (next && !steps) { names.push("NOT LISTED"); plan = []; } else if (steps) sent++;
    const message = steps ? { role: "assistant", content: null, tool_calls: [{ id: "c" + Date.now(), type: "function", function: { name: "desktop", arguments: JSON.stringify({ steps }) } }] } : { role: "assistant", content: "All finished." };
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ index: 0, finish_reason: steps ? "tool_calls" : "stop", message }] }));
  });
}).listen(8765, "127.0.0.1");
async function page(port, match) {
  for (let i = 0; i < 80; i++) { await wait(500);
    const p = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.url.includes(match))).catch(() => null);
    if (!p) continue;
    const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
    let id = 0; return (expression) => new Promise((resolve) => { const mine = ++id; const f = (e) => { const m = JSON.parse(e.data); if (m.id !== mine) return; ws.removeEventListener("message", f); resolve(m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description); }; ws.addEventListener("message", f); ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); });
  }
  throw Error("No page " + match);
}
(async () => {
  const extra = scale ? ["--force-device-scale-factor=" + scale] : [];
  const electron = require("electron");
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "osky-"));
  fs.writeFileSync(path.join(data, "preferences.json"), JSON.stringify({ onboarded: true, automaticUpdates: false, provider: "custom", customBaseUrl: "http://127.0.0.1:8765/v1", models: { custom: "made-up" }, reviewMode: "never", asksLess: true, voice: false, shareControls: true }));
  let errors = "";
  const app = spawn(exe || electron, [...(exe ? [] : [path.resolve(dir)]), "--user-data-dir=" + data, "--remote-debugging-port=9333", ...extra], { stdio: ["ignore", "pipe", "pipe"], cwd: exe ? path.dirname(exe) : path.resolve(dir), env: { ...process.env, DUMP: out, ELECTRON_ENABLE_LOGGING: "1" } });
  for (const s of [app.stdout, app.stderr]) s.on("data", (d) => (errors += d));
  const bar = await page(9333, "bar.html"); await wait(4000); console.log("moving", process.env.MOVE || "no", "app", exe || "source", await bar("prefs.version"));
  const ask = async (text, steps, until = 25000) => {
    plan = steps; await bar("closeSheet();closeSettings?.();show('idle');1");
    await bar(`input.focus();input.value=${JSON.stringify(text)};$("command").requestSubmit();1`);
    const seen = []; const end = Date.now() + until; let last = "";
    while (Date.now() < end) { await wait(120); last = await bar(`JSON.stringify([mode, said, $("sheet").hidden ? "" : $("sheet").innerText.slice(0,160)])`); if (seen.at(-1) !== last) seen.push(last); const [mode] = JSON.parse(last); if (seen.length > 1 && ["idle", "done", "paused"].includes(mode)) break; if (mode === "waiting") break; }
    return seen;
  };
  const { execFileSync } = require("node:child_process"); const sh = (s) => { try { return execFileSync("bash", ["-c", s], { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch (e) { return "?" + e.message.slice(0, 80); } };
  const N = +(process.env.N || 4), sum = {}; const key = (text) => ({ action: "press", text, effect: "none" }), type = (text) => ({ action: "type", text, effect: "none" });
  const by = (n) => (find) => { const c = find(n); return c && [{ action: "click", x: c[2], y: c[3], effect: "none" }]; }, ref = (n) => (find) => { const c = find(n); return c && [{ action: "click_control", ref: c[4], effect: "none" }]; };
  let child; const start = async (cmd, ...args) => { try { process.kill(-child.pid, "SIGKILL"); } catch {} await wait(800); child = spawn(cmd, args, { stdio: "ignore", detached: true }); child.on("error", () => {}); await wait(6000); if (process.env.TO) { sh("xdotool windowmove $(xdotool getactivewindow) " + process.env.TO); await wait(700); } };
  const middle = () => { const g = Object.fromEntries(sh("xdotool getactivewindow getwindowgeometry --shell").split("\n").map((l) => l.split("="))); return { x: ((+g.X + g.WIDTH / 2) * 1000) / 1280, y: ((+g.Y + g.HEIGHT / 2) * 1000) / 800 }; };
  async function scene(name, make, read, want) { let good = 0;
    for (let i = 0; i < N; i++) { const p = await make(i), all = p.length; names = []; sent = 0; said1 = []; if (!i) sh("import -window root " + path.join(out, "start-" + name.replace(/\W+/g, "-") + ".png")); const seen = await ask(name + " " + i, p.slice(), 40000); await wait(400); const left = all - sent; plan = []; const got = await read(i), right = got === want(i), done = !left && /All finished/.test(seen.at(-1)); good += done && right;
      if (!(done && right)) sh("import -window root " + path.join(out, "stop-" + name.replace(/\W+/g, "-") + "-" + i + ".png"));
      console.log((done && right ? "GOOD " : "STOP ") + name + " " + i, `| did ${all - left} of ${all} | app has ${JSON.stringify(got).slice(0, 60)} | ${JSON.parse(seen.at(-1) || "[]").filter(Boolean).join(" / ").replace(/\n+/g, " ").slice(0, 170)} | listed: ${names.at(-1)}`); await bar("closeSheet();1"); await wait(400); }
    sum[name] = good + " of " + N; }
  const file = (i) => "/tmp/note" + i + ".txt", text = (i) => "Buy milk and " + (i + 2) + " eggs.";
  const saved = async (i) => { sh("xdotool key --clearmodifiers ctrl+s"); await wait(900); try { return fs.readFileSync(file(i), "utf8").trim(); } catch { return "no file"; } };
  const note = async (i) => { fs.writeFileSync(file(i), ""); await start("gnome-text-editor", file(i)); };
  await scene("Text Editor, type", async (i) => { await note(i); return [[type(text(i))]]; }, saved, text);
  await scene("Text Editor, click then type", async (i) => { await note(i); return [[{ action: "click", ...middle(), effect: "none" }], [type(text(i))]]; }, saved, text);
  await scene("Text Editor, type twice and a key", async (i) => { await note(i); return [[type("Buy milk")], [key("space")], [type("and " + (i + 2) + " eggs.")]]; }, saved, text);
  const total = async () => { sh("xdotool key --clearmodifiers ctrl+c"); await wait(500); return sh("timeout 3 xclip -o -selection clipboard"); };
  for (const [how, f] of [["by name", ref], ["at a point", by]]) await scene("Calculator, 1111111 " + how, async () => { await start("gnome-calculator"); return Array(7).fill("1").map(f); }, total, () => "1111111");
  if (process.env.KCALC) for (const [how, f] of [["by name", ref], ["at a point", by]]) await scene("KCalc, 12 + 34 " + how, async () => { await start("kcalc"); return ["1", "2", "+", "3", "4", "="].map(f); }, total, () => "46");
  for (const [how, f] of [["by name", ref], ["at a point", by]]) await scene("Calculator, 12 + 34 " + how, async () => { await start("gnome-calculator"); return ["1", "2", "+", "3", "4", "="].map(f); }, total, () => "46");
  console.log("SUM " + JSON.stringify(sum)); failed = 0;
  try { console.log(fs.readFileSync(path.join(out, "why.log"), "utf8").split("\n").map((l) => "WHY " + l).join("\n")); } catch {} const odd = errors.split("\n").filter((l) => /TypeError|Uncaught|Unhandled/.test(l)); if (odd.length) console.log("ERRORS", odd.slice(0, 5).join("\n"));
  console.log(failed ? failed + " FAILED" : "ALL PASSED"); app.kill(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
