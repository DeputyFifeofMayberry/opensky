// How long an app takes to answer a press, and what Opensky makes of it.
const { spawn } = require("node:child_process"); const fs = require("node:fs"), path = require("node:path");
const { platformAccess } = require(path.resolve(process.argv[2], "app/controls/platform")); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const log = path.resolve("log.txt");
  for (const kit of (process.env.KITS || "gtk qt").split(" ")) for (let round = 0; round < 3; round++) for (const name of ["Count", "Ask", "Browse", "Slow"]) {
    const access = platformAccess(); fs.writeFileSync(log, ""); const app = spawn("/usr/bin/python3", [`tmp-linux/${kit}.py`, log], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, QT_ACCESSIBILITY: "1", QT_LINUX_ACCESSIBILITY_ALWAYS_ON: "1" } }); await wait(2500);
    let seen; for (let i = 0; i < 6 && !(seen = await access.run("snapshot"))?.controls.some((c) => c.name === name); i++) await wait(400);
    const control = seen?.controls.find((c) => c.name === name); if (!control) { console.log("CASE", kit, name, "NOT LISTED", JSON.stringify(seen)?.slice(0, 300)); if (!round) try { console.log(require("node:child_process").execFileSync("/usr/bin/python3", ["tmp-linux/look.py"], { encoding: "utf8" })); } catch (e) { console.log(e.message); } app.kill("SIGKILL"); await wait(300); continue; }
    const at = performance.now(); const answer = await access.run("press", { window: seen.window, control, check: async () => true }); const took = Math.round(performance.now() - at); await wait(700);
    const after = await access.run("snapshot"); console.log("CASE", kit, name, "| said", answer, "| took", took, "ms | app got", JSON.stringify(fs.readFileSync(log, "utf8").trim().split("\n")), "| now listed", JSON.stringify(after?.controls.map((c) => c.name).slice(0, 6))); app.kill("SIGKILL"); access.close(); await wait(400);
  }
  process.exit(0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
