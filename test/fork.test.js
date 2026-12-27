const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { forkVersion } = require("../scripts/fork");
const { findUpdate } = require("../app/updates");

test("an official release never replaces a build of this fork", () => {
  const version = forkVersion("0.9.17", 2000, "0123456789abcdef");
  assert.equal(version, "0.9.17-fork.2000.g012345678");
  const release = {
    tag_name: "v9.0.0",
    assets: ["Opensky-9.0.0-win-x64-Setup.exe", "latest.yml"].map((name) => ({
      name,
      state: "uploaded",
    })),
  };
  assert.equal(
    findUpdate([release], "0.9.17", "win32", "x64").version,
    "9.0.0",
  );
  assert.throws(() => findUpdate([release], version, "win32", "x64"));
});

// A throwaway fork that is one commit behind its upstream, with fake checks.
function fork(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-fork-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "repo");
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  const write = (name, text) => {
    const file = path.join(repo, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const commit = (name, text) => {
    write(name, text);
    git("add", "--all");
    git("commit", "--quiet", "-m", name);
  };
  fs.mkdirSync(repo);
  git("init", "--quiet", "--initial-branch=master");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  for (const name of ["fork.js", "fork-check.js"])
    write(
      "scripts/" + name,
      fs.readFileSync(path.join(__dirname, "../scripts", name), "utf8"),
    );
  write(".gitignore", "node_modules\n");
  write("package-lock.json", "{}");
  write("node_modules/.package-lock.json", "{}");
  commit(
    "package.json",
    JSON.stringify({ version: "1.0.0", scripts: { check: "node check.js" } }),
  );
  commit("check.js", "");
  for (const name of ["origin", "upstream"]) {
    const remote = path.join(root, name);
    git("init", "--quiet", "--bare", remote);
    git("remote", "add", name, remote);
  }
  git("push", "--quiet", "origin", "master");
  git("switch", "--quiet", "-c", "dev");
  commit("ours.txt", "ours");
  git("switch", "--quiet", "-c", "theirs", "master");
  commit("theirs.txt", "theirs");
  git("push", "--quiet", "upstream", "theirs:main");
  git("switch", "--quiet", "dev");
  const run = (command) =>
    spawnSync(process.execPath, ["scripts/fork.js", command], {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, LOCALAPPDATA: root },
    });
  const masters = () => [
    git("rev-parse", "master"),
    git("ls-remote", "origin", "refs/heads/master").split("\t")[0],
  ];
  return { commit, git, masters, run };
}

test("an update of the fork only changes dev", (t) => {
  const { git, masters, run } = fork(t);
  const before = masters();
  const result = run("update");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git("rev-list", "--count", "dev..upstream/main"), "0");
  assert.deepEqual(masters(), before);
});

test("a release of the fork needs dev and passing checks before master moves", (t) => {
  const { commit, git, masters, run } = fork(t);
  const before = masters();
  commit("check.js", "process.exit(1)");
  const failed = run("release");
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /npm run check/);
  git("switch", "--quiet", "theirs");
  const elsewhere = run("release");
  assert.equal(elsewhere.status, 1);
  assert.match(elsewhere.stderr, /git switch dev/);
  assert.deepEqual(masters(), before);
});

test("the announcement stays out of the fork when upstream changes it", (t) => {
  const { commit, git, run } = fork(t);
  const theirs = (name, text) => {
    git("switch", "--quiet", "theirs");
    commit(name, text);
    git("push", "--quiet", "upstream", "theirs:main");
    git("switch", "--quiet", "dev");
  };
  theirs("ANNOUNCEMENT.md", "first");
  assert.equal(run("update").status, 0);
  git("rm", "--quiet", "ANNOUNCEMENT.md");
  git("commit", "--quiet", "-m", "Remove it");
  theirs("ANNOUNCEMENT.md", "second");
  theirs("later.txt", "later");
  const result = run("update");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git("ls-files", "ANNOUNCEMENT.md"), "");
  assert.equal(git("ls-files", "later.txt"), "later.txt");
  assert.equal(git("status", "--porcelain"), "");
});
