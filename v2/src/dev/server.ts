import http from "node:http";
import { handleGenerateMock } from "../http/handler.js";

const port = Number(process.env.PORT ?? 8080);

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

  if (request.method === "OPTIONS") {
    response.writeHead(204, corsHeaders());
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/ping") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ message: "Server warm up." }));
    return;
  }

  if (request.method !== "POST" || url.pathname !== "/generate-mock") {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not found" }));
    return;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }

  const webRequest = new Request(`http://localhost${url.pathname}`, {
    method: "POST",
    headers: toHeaders(request.headers),
    body: Buffer.concat(chunks),
  });

  const webResponse = await handleGenerateMock(webRequest);
  const headers = Object.fromEntries(webResponse.headers.entries());
  response.writeHead(webResponse.status, { ...headers, ...corsHeaders() });
  response.end(Buffer.from(await webResponse.arrayBuffer()));
});

server.listen(port, () => {
  console.log(`Structo v2 dev server listening on http://localhost:${port}`);
});

function corsHeaders(): Record<string, string> {
  return {
    "access-control-allow-origin": "http://localhost:3000",
    "access-control-allow-methods": "POST, GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-expose-headers": "x-structo-seed, x-structo-language, x-structo-root",
  };
}

function toHeaders(headers: http.IncomingHttpHeaders): Headers {
  const result = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) result.append(key, item);
    } else {
      result.set(key, value);
    }
  }
  return result;
}
