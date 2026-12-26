import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getOrderByState } from "./orderService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.resolve(ROOT_DIR, "public");
const INVOICE_PATH = path.resolve(ROOT_DIR, "data", "invoice-demo.pdf");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendPdf(res, disposition, filename) {
  fs.readFile(INVOICE_PATH, (err, data) => {
    if (err) {
      sendJson(res, 500, { error: "Не удалось прочитать файл счёта" });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Length": data.length,
      "Content-Disposition": `${disposition}; filename="${filename}"`,
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

function serveStatic(res, rawPathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPathname);
  } catch {
    sendJson(res, 400, { error: "Некорректный адрес" });
    return;
  }

  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, relativePath);

  // Отсекаем попытки выйти за пределы каталога public.
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    sendJson(res, 404, { error: "Не найдено" });
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    sendJson(res, 404, { error: "Не найдено" });
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: "Не найдено" });
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": data.length,
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300",
    });
    res.end(data);
  });
}

export function createAppServer() {
  return http.createServer((req, res) => {
    if (!req.url) {
      sendJson(res, 400, { error: "Некорректный запрос" });
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "Метод не поддерживается" });
      return;
    }

    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;

    if (pathname === "/api/health") {
      sendJson(res, 200, { status: "ok" }, { "Cache-Control": "no-store" });
      return;
    }

    if (pathname === "/api/order") {
      const state = url.searchParams.get("state") || "in_progress";
      const order = getOrderByState(state);
      if (!order) {
        sendJson(res, 400, { error: "Неизвестное состояние заявки" });
        return;
      }

      sendJson(res, 200, order, { "Cache-Control": "no-store" });
      return;
    }

    if (pathname === "/api/order/invoice") {
      sendPdf(res, "attachment", "invoice-DEMO-853933.pdf");
      return;
    }

    if (pathname === "/materials/invoice-demo.pdf") {
      sendPdf(res, "inline", "invoice-demo.pdf");
      return;
    }

    serveStatic(res, pathname);
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`Сервер запущен на http://localhost:${port}`);
  });
}
