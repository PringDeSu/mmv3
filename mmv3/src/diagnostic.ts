import type { Range } from "./syntax/parse.ts";

export interface Diagnostic {
  file: string;
  code: string;               // 穩定的代號，供程式判斷；message 只給人看
  message: string;
  range: Range;
}

export type Report = (code: string, range: Range, message: string) => void;
