import { readFileSync, writeFileSync } from "node:fs";

const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const buildId = html.match(/name="inkboard-build" content="([^"]+)"/)?.[1];
if (!buildId) {
  throw new Error("Build stamp is missing from dist/index.html.");
}

const swPath = new URL("../dist/sw.js", import.meta.url);
const source = readFileSync(swPath, "utf8").replaceAll("__INKBOARD_BUILD_ID__", buildId);
if (source.includes("__INKBOARD_BUILD_ID__")) {
  throw new Error("Service worker build stamp was not applied.");
}
writeFileSync(swPath, `${source}\n// inkboard-build ${buildId}\n`);
