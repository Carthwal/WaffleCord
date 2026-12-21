"use strict";
const fs = require("node:fs");
const { getPackage, unpack } = require("../WaffleCord-Native/releases.cjs");

const runtime = {
  url: "https://stable.dl2.discordapp.net/distro/phoenix/stable/win/x64/2.0.101989/full.distro",
  size: 231400509,
  hash: "4872f0c8317f39320c6374387dd04417b77ea5ba38b9755d575bc2268393d9cb",
};

async function main() {
  const dest = process.argv[2];
  if (!dest || process.argv.length !== 3) throw Error("Expected a new staging directory");
  fs.mkdirSync(dest);
  console.log("Fetching verified Discord Phoenix 2.0.101989 runtime");
  await unpack(await getPackage(runtime), dest);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
