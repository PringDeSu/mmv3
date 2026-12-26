import type { Diagnostic } from "./diagnostic.ts";
import type { EnabledMacro, Macro, MacroTable } from "./macro.ts";
import { resolvePath } from "./path.ts";

// 書的設定檔：從哪個檔案開始檢查，以及可以使用哪些 macro。格式見 docs/macro.md

const NAME = "book.settings.json";

/** path 是不是設定檔，由檔名決定。 */
export function isBookSettings(path: string): boolean {
  return path === NAME || path.endsWith(`/${NAME}`);
}

/** 設定檔裡的 entry，正規化後的路徑，不管檔案存不存在。設定檔有錯、不知道書從哪裡開始時是 undefined。 */
export function bookEntry(path: string, source: string): string | undefined {
  return readSettings(path, source, []).entry;
}

export interface Settings {
  entry: string | undefined;  // 不知道書從哪裡開始時是 undefined，原因在 diagnostics
  macros: MacroTable;
  diagnostics: Diagnostic[];
}

/**
 * path 是正規化後的路徑，available 是所有可以啟用的 macro。任何內容都不會 throw。
 * 只要知道 entry，其他地方有錯時仍然可以檢查這本書。
 */
export function readSettings(path: string, source: string, available: readonly Macro[]): Settings {
  const diagnostics: Diagnostic[] = [];
  // JSON.parse 不提供可靠的位置，所以都標在開頭
  const report = (code: string, message: string) => void diagnostics.push({ file: path, code, message, range: { from: 0, to: 0 } });
  const macros = new Map<string, EnabledMacro | undefined>();

  let json: unknown;
  try {
    json = JSON.parse(source.replace(/^\uFEFF/, ""));       // 有些編輯器會在開頭加上 BOM
  } catch (error) {
    report("SETTINGS_INVALID", `not valid JSON: ${(error as Error).message}`);
    return { entry: undefined, macros, diagnostics };
  }
  if (!isObject(json)) {
    report("SETTINGS_INVALID", 'expected an object like { "entry": "./book.mmv3" }');
    return { entry: undefined, macros, diagnostics };
  }

  const { entry: specifier, macros: listed = {}, ...others } = json;
  let entry: string | undefined;
  if (typeof specifier !== "string") {
    report("SETTINGS_INVALID", '"entry" must be the path of the first file, like "./book.mmv3"');
  } else {
    entry = resolvePath(path, specifier);
    if (entry === undefined) report("PATH_INVALID", `path must start with "./" or "../": "${specifier}"`);
  }
  for (const name of Object.keys(others)) report("SETTINGS_INVALID", `unknown setting "${name}"`);
  if (!isObject(listed)) report("SETTINGS_INVALID", '"macros" must be an object with the settings of each macro');
  for (const [name, value] of isObject(listed) ? Object.entries(listed) : []) {
    const macro = available.find((macro) => macro.name === name);
    if (!macro) report("MACRO_UNKNOWN", `there is no macro "${name}"`);
    macros.set(name, macro && enable(macro, value, report));
  }
  return { entry, macros, diagnostics };
}

function enable(macro: Macro, json: unknown, report: (code: string, message: string) => void): EnabledMacro | undefined {
  try {
    const settings = macro.readSettings(json);
    if (settings.ok) return { macro, settings: settings.value };
    report("MACRO_SETTINGS", `${macro.name}: ${settings.message}`);
  } catch (error) {
    report("MACRO_SETTINGS", `${macro.name}: unexpected error: ${error instanceof Error ? error.message : String(error)}`);
  }
  return undefined;
}

function isObject(json: unknown): json is Record<string, unknown> {
  return typeof json === "object" && json !== null && !Array.isArray(json);
}
