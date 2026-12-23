import { createServer, type IncomingMessage, type Server } from "node:http";
import { check } from "./check.ts";

export const MAX_BODY = 1024 * 1024;

interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

/**
 * POST /verify  { "source": "..." }  →  200 CheckResult
 *
 * 證明有錯也是 200，看 body 的 ok；4xx 只代表請求本身有問題。
 * 驗證在 main thread 執行，沒有時間與記憶體上限，因此只適合給本機使用。
 */
export function createVerifyServer(): Server {
  return createServer(async (req, res) => {
    let reply: Reply;
    try {
      reply = await handle(req);
    } catch (error) {
      if (req.destroyed && !req.complete) return;     // 對方中途斷線
      console.error(error);
      reply = { status: 500, body: { error: "internal error" } };
    }
    res.writeHead(reply.status, { "content-type": "application/json; charset=utf-8", ...reply.headers });
    res.end(JSON.stringify(reply.body));
  });
}

async function handle(req: IncomingMessage): Promise<Reply> {
  if (req.url?.split("?")[0] !== "/verify") return { status: 404, body: { error: "not found" } };
  if (req.method !== "POST") return { status: 405, body: { error: "use POST" }, headers: { allow: "POST" } };

  const body = await readBody(req);
  if (!body) return { status: 413, body: { error: `body must be at most ${MAX_BODY} bytes` } };
  const source = readSource(body);
  if (source === undefined) return { status: 400, body: { error: 'body must be JSON like { "source": "..." }' } };
  return { status: 200, body: check(source) };
}

// 超過上限時回傳 undefined。仍會讀完再回應（但不保存），否則對方可能收不到 413。
async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  return size <= MAX_BODY ? Buffer.concat(chunks) : undefined;
}

function readSource(body: Buffer): string | undefined {
  try {
    const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
    if (typeof data === "object" && data !== null && "source" in data && typeof data.source === "string") return data.source;
  } catch {
    // 不是合法的 UTF-8 或 JSON
  }
  return undefined;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  createVerifyServer().listen(port, "127.0.0.1", () => {
    console.log(`listening on http://127.0.0.1:${port}/verify`);
  });
}
