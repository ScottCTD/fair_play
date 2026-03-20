import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, extname, join, normalize } from "node:path";

const DIST_DIR = fileURLToPath(new URL("../dist/", import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function resolveRequestPath(urlPath) {
  const rawPath = decodeURIComponent(urlPath.split("?")[0] || "/");
  const normalized = normalize(rawPath).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  const requestedPath = join(DIST_DIR, normalized);
  const directHtmlPath = `${requestedPath}.html`;

  if (existsSync(directHtmlPath)) {
    return directHtmlPath;
  }

  if (existsSync(requestedPath)) {
    const stats = statSync(requestedPath);
    if (stats.isDirectory()) {
      const indexPath = join(requestedPath, "index.html");
      if (existsSync(indexPath)) {
        return indexPath;
      }
      return null;
    }
    return requestedPath;
  }

  const htmlPath = join(DIST_DIR, normalized, "index.html");
  if (existsSync(htmlPath)) {
    return htmlPath;
  }

  const dynamicHtmlPath = join(DIST_DIR, dirname(normalized), "[id].html");
  if (existsSync(dynamicHtmlPath)) {
    return dynamicHtmlPath;
  }

  return join(DIST_DIR, "sign-in.html");
}

createServer((request, response) => {
  const filePath = resolveRequestPath(request.url || "/");
  if (!filePath) {
    response.statusCode = 404;
    response.end("Not found");
    return;
  }
  const extension = extname(filePath);
  const contentType = CONTENT_TYPES[extension] ?? "application/octet-stream";

  response.statusCode = 200;
  response.setHeader("Content-Type", contentType);
  const stream = createReadStream(filePath);
  stream.on("error", () => {
    response.statusCode = 404;
    response.end("Not found");
  });
  stream.pipe(response);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Serving dist on http://127.0.0.1:${PORT}`);
});
