import { createServer, type IncomingMessage, type Server } from "node:http";
import { check, checkBook, checkProject, type CheckResult } from "./check.ts";
import { toJson } from "./json.ts";
import { normalizePath } from "./path.ts";
import { isBookSettings } from "./settings.ts";

export const MAX_BODY = 1024 * 1024;

interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

/**
 * POST /verify  →  200 JsonResult
 *   { "source": "..." }                                 單一檔案
 *   { "entry": "a.mmv3", "files": { "a.mmv3": "..." } }   多個檔案，只會從 files 裡找，不會讀硬碟
 *
 * entry 也可以是 book.settings.json，只能使用內建的 macro。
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
  const result = verify(parseJson(body));
  if (!result) {
    return { status: 400, body: { error: 'body must be JSON like { "source": "..." } or { "entry": "a.mmv3", "files": { "a.mmv3": "..." } }' } };
  }
  return { status: 200, body: toJson(result) };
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

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return undefined;         // 不是合法的 UTF-8 或 JSON
  }
}

// 格式不對時回傳 undefined
function verify(request: unknown): CheckResult | undefined {
  if (typeof request !== "object" || request === null) return undefined;
  if ("source" in request) return typeof request.source === "string" ? check(request.source) : undefined;

  if (!("entry" in request && "files" in request)) return undefined;
  const { entry, files } = request;
  if (typeof entry !== "string" || typeof files !== "object" || files === null) return undefined;
  const sources: Map<string, unknown> = new Map(Object.entries(files));
  if (!sources.has(normalizePath(entry))) return undefined;
  if (![...sources.values()].every((source) => typeof source === "string")) return undefined;
  return (isBookSettings(entry) ? checkBook : checkProject)(entry, (path) => sources.get(path) as string | undefined);
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  createVerifyServer().listen(port, "127.0.0.1", () => {
    console.log(`listening on http://127.0.0.1:${port}/verify`);
  });
}
