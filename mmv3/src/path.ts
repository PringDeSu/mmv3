// 路徑只當成字串處理，不碰檔案系統，所以在瀏覽器也能用。分隔符號一律是 "/"。

/** 去掉多餘的 "."、".." 和 "/"，讓同一個檔案只有一種寫法。 */
export function normalizePath(path: string): string {
  const absolute = path.startsWith("/");
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.length !== 0 && parts.at(-1) !== "..") parts.pop();
    else if (!absolute) parts.push("..");
  }
  return (absolute ? "/" : "") + parts.join("/");
}

/** import 和 include 只接受以 "./" 或 "../" 開頭的相對路徑，其他寫法回傳 undefined。 */
export function resolvePath(from: string, specifier: string): string | undefined {
  if (!/^\.\.?\//.test(specifier)) return undefined;
  return normalizePath(from.slice(0, from.lastIndexOf("/") + 1) + specifier);
}
