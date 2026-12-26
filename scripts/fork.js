// Keeps the installed Windows app equal to this fork.
//   node scripts/fork.js          compare upstream, this branch and the installed app
//   node scripts/fork.js update   merge upstream, test, build, check and install
//   node scripts/fork.js build    only build and check an installer
//   node scripts/fork.js install  only run that installer
// Each step has to pass before the next one, so a failure leaves the installed
// app alone. Nothing is pushed.
const { execFileSync, execSync } = require("node:child_process");
const { existsSync, readdirSync, rmSync, statSync } = require("node:fs");
const { join } = require("node:path");
const { checkPackage } = require("./fork-check");

const project = join(__dirname, "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: project, encoding: "utf8" }).trim();
const show = (command) => execSync(command, { cwd: project, stdio: "inherit" });
const clean = () => {
  // Otherwise the version would name a commit that isn't what was built.
  if (git("status", "--porcelain")) throw Error("Commit your changes first.");
};
const count = (range) => Number(git("rev-list", "--count", range));

// The commit is part of the version, so Settings shows what is running. The
// updater only accepts x.y.z, so an official release never replaces this build.
const forkVersion = (base, commits, commit) =>
  `${base}-fork.${commits}.g${commit.slice(0, 9)}`;
const current = () =>
  forkVersion(
    require("../package.json").version,
    count("HEAD"),
    git("rev-parse", "HEAD"),
  );
const setup = (version) =>
  join(project, "dist", `Opensky-${version}-win-x64-Setup.exe`);

function installed() {
  const archive = join(
    process.env.LOCALAPPDATA,
    "Programs/opensky/resources/app.asar",
  );
  if (!existsSync(archive)) return "nothing";
  const { extractFile, uncache } = require("@electron/asar");
  // It remembers the layout of the archive, which an install replaces.
  uncache(archive);
  return JSON.parse(extractFile(archive, "package.json")).version;
}

function status() {
  git("fetch", "--quiet", "--all");
  const branch = git("branch", "--show-current");
  const behind = count("HEAD..upstream/main");
  const pushed = git("branch", "-r", "--contains", "HEAD").includes("origin/");
  const dirty = git("status", "--porcelain");
  const version = current();
  const running = installed();
  console.log(`Branch     ${branch}, ${version}`);
  console.log(
    `Upstream   ${behind ? `${behind} commit(s) behind. Run: node scripts/fork.js update` : "up to date"}`,
  );
  console.log(
    `Your fork  ${pushed ? "has this commit" : "doesn’t have this commit. Run: git push"}`,
  );
  if (dirty) console.log("Changes    uncommitted, so they can’t be built yet");
  console.log(
    `Installed  ${running}${running === version ? ", the latest" : `, not this commit. Run: node scripts/fork.js ${existsSync(setup(version)) ? "install" : "build"}`}`,
  );
}

// Visual Studio Build Tools has CMake but doesn't add it to the PATH.
function cmakeFolder() {
  const root = join(
    process.env["ProgramFiles(x86)"],
    "Microsoft Visual Studio",
  );
  const tool = "Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin";
  if (!existsSync(root)) return "";
  return (
    readdirSync(root)
      .map((version) => join(root, version, "BuildTools", tool))
      .find((folder) => existsSync(join(folder, "cmake.exe"))) ?? ""
  );
}

async function build() {
  clean();
  const version = current();
  const options = { cwd: project, stdio: "inherit" };
  const path = [process.env.PATH, cmakeFolder()].join(";");
  // Windows can also spell it Path, and only one of them would count.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^path$/i.test(name)),
  );
  for (const args of [
    ["scripts/whisper.js"],
    ["scripts/llama.js"],
    ["scripts/windows-helper.js"],
    [
      "node_modules/electron-builder/cli.js",
      ...["--win", "nsis", "--x64", "--publish", "never"],
      "--config.extraMetadata.version=" + version,
      // cross-spawn 7.1.2 breaks quotes for the makensis.cmd of the newer tools.
      // This older set runs makensis.exe itself.
      "--config.toolsets.nsis=0.0.0",
    ],
  ])
    execFileSync(process.execPath, args, {
      ...options,
      env: { ...env, PATH: path },
    });
  await checkPackage(join(project, "dist/win-unpacked/Opensky.exe"), version);
  console.log("Built " + setup(version));
}

function install() {
  const version = current();
  const before = installed();
  const file = setup(version);
  if (!existsSync(file)) throw Error("Build this commit first.");
  // It closes Opensky, keeps the settings and opens the new version.
  execFileSync(file, ["/S", "--force-run"], { stdio: "inherit" });
  if (installed() !== version)
    throw Error(`The installer ran, but ${installed()} is still installed.`);
  console.log("Installed " + version);
  // Each installer is almost 200 MB. Keep this one and the one before it.
  const dist = join(project, "dist");
  for (const name of readdirSync(dist))
    if (
      /^Opensky-.+-fork\..+-Setup\.exe/.test(name) &&
      ![version, before].some((kept) => name.includes(kept + "-"))
    )
      rmSync(join(dist, name));
}

function merge() {
  if (git("branch", "--show-current") === "main")
    throw Error("main only follows upstream. Switch to your own branch first.");
  git("fetch", "--quiet", "--all");
  try {
    git("merge", "--no-edit", "upstream/main");
  } catch (error) {
    const files = git("diff", "--name-only", "--diff-filter=U");
    if (!files) throw error;
    git("merge", "--abort");
    throw Error(
      "Upstream changed the same lines as this fork. The merge was undone, and nothing was installed. Merge upstream/main by hand in:\n" +
        files,
    );
  }
  const time = (file) => statSync(join(project, file)).mtimeMs;
  const known = "node_modules/.package-lock.json";
  if (
    !existsSync(join(project, known)) ||
    time("package-lock.json") > time(known)
  ) {
    show("node scripts/check-lockfile.js");
    show("npm ci --ignore-scripts");
  }
}

async function update() {
  clean();
  merge();
  if (installed() !== current()) {
    show("npm run check");
    await build();
    install();
  }
  status();
}

module.exports = { forkVersion };
if (require.main === module) {
  const commands = { status, update, build, install };
  const command = commands[process.argv[2] ?? "status"];
  Promise.resolve()
    .then(() => {
      if (!command) throw Error("Use status, update, build or install.");
      return command();
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
