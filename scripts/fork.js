// Builds this fork for Windows and shows which commit is installed.
//   node scripts/fork.js          compare upstream, this branch and the installed app
//   node scripts/fork.js build    build an installer from the current commit
//   node scripts/fork.js install  run that installer
const { execFileSync } = require("node:child_process");
const { existsSync, readdirSync } = require("node:fs");
const { join } = require("node:path");

const project = join(__dirname, "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: project, encoding: "utf8" }).trim();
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
  const { extractFile } = require("@electron/asar");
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
    `Upstream   ${behind ? `${behind} commit(s) behind. Run: git merge upstream/main` : "up to date"}`,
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

function build() {
  // Otherwise the version would name a commit that isn't what was built.
  if (git("status", "--porcelain")) throw Error("Commit your changes first.");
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
  console.log("Built " + setup(version));
}

function install() {
  const file = setup(current());
  if (!existsSync(file)) throw Error("Build this commit first.");
  // It closes Opensky, keeps the settings and opens the new version.
  execFileSync(file, ["/S", "--force-run"], { stdio: "inherit" });
  console.log("Installed " + installed());
}

module.exports = { forkVersion };
if (require.main === module)
  try {
    const command = { status, build, install }[process.argv[2] ?? "status"];
    if (!command) throw Error("Use status, build or install.");
    command();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
