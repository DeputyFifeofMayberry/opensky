const test = require("node:test");
const assert = require("node:assert/strict");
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
