import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { handleAiRequest } from "./server/ai.mjs";

const root = fileURLToPath(new URL("./dist", import.meta.url));
const port = Number(process.env.PORT || 4174);
const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  if (url.pathname === "/api/ai") {
    await handleAiRequest(req, res);
    return;
  }

  const relative = normalize(url.pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  let file = join(root, relative === "/" ? "index.html" : relative);
  const insideRoot = file === root || file.startsWith(root + sep);
  if (!insideRoot || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, "index.html");
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-cache" });
    res.end("Build in progress");
    return;
  }
  const name = file.slice(file.lastIndexOf(sep) + 1);
  const hashed = file.includes(`${sep}assets${sep}`);
  const fresh = !hashed || name === "sw.js" || name.startsWith("workbox-");
  res.writeHead(200, {
    "content-type": types[extname(file)] || "application/octet-stream",
    "cache-control": fresh ? "no-cache, must-revalidate" : "public, max-age=31536000, immutable",
  });
  const stream = createReadStream(file);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-cache" });
    }
    res.end();
  });
  stream.pipe(res);
}).listen(port, "127.0.0.1", () => {
  console.log(`Inkboard preview http://127.0.0.1:${port}/`);
});
