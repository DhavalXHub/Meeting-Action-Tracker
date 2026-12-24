// Runs the stand-in for Supabase as a local server, so browser tests use the live app with the real database rules.
import { createServer } from "node:http";
import { createBackend } from "../tests/supabase";

const PORT = 3113;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization, apikey, content-type, x-client-info, x-supabase-api-version", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "access-control-expose-headers": "*" };

void createBackend().then(({ handle }) => {
  createServer(async (req, res) => {
    if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
    // Speech always gives the same sentence, and the text model is down, so the simple rules take over.
    if (req.url === "/groq/audio/transcriptions") return res.writeHead(200, { "content-type": "application/json" }).end('{"text":"Rahul will book the hall by Friday."}');
    if (req.url?.startsWith("/groq/")) return res.writeHead(503).end();
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part);
    const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)]));
    const reply = await handle(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers, body: parts.length ? Buffer.concat(parts) : undefined }));
    res.writeHead(reply.status, { ...Object.fromEntries(reply.headers), ...CORS }).end(Buffer.from(await reply.arrayBuffer()));
  }).listen(PORT, () => console.log(`Stand-in for Supabase on http://localhost:${PORT}`));
});
