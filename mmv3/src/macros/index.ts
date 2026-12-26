import type { Macro } from "../macro.ts";
import { deduction, inference } from "./hilbert.ts";

/** 內建的 macro。要在設定檔列出才能使用。 */
export const builtinMacros: readonly Macro[] = [inference, deduction];
