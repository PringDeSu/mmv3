import type { Sym, Term, Type } from "./kernel/index.ts";

/** 解析後的 display：文字，或參數的編號。 */
export type Template = readonly (string | number)[];

/**
 * 解析 display，例如 "( $0 \to $1 )"。"\$" 是一般的錢字號。
 * invalid 是不合法的部分，例如超出範圍的 "$2"；它們在 template 裡以 "?" 代替。
 */
export function parseDisplay(display: string, paramCount: number): { template: Template; invalid: string[] } {
  const template: (string | number)[] = [];
  const invalid: string[] = [];
  let end = 0;
  // 先吃掉 "\" 和它後面的字元，"\$" 才不會被當成參數
  for (const match of display.matchAll(/\\.|\$(\d*)/gs)) {
    const digits = match[1];
    if (digits === undefined) continue;
    template.push(display.slice(end, match.index));
    end = match.index + match[0].length;
    if (digits !== "" && Number(digits) < paramCount) {
      template.push(Number(digits));
    } else {
      template.push("?");
      invalid.push(match[0]);
    }
  }
  template.push(display.slice(end));
  return { template, invalid };
}

/** 記住每個 type 的顏色和每個 symbol 的 display，把它們轉成 LaTeX（math mode）。 */
export class Notation {
  readonly #colors: Map<Type, string> = new Map();
  readonly #templates: Map<Sym, Template> = new Map();

  addType(type: Type, color: string): void {
    this.#colors.set(type, color);
  }

  addSymbol(sym: Sym, template: Template): void {
    this.#templates.set(sym, template);
  }

  color(type: Type): string | undefined {
    return this.#colors.get(type);
  }

  /** Symbol 本身的樣子，參數以 "\cdot" 代替。 */
  symbol(sym: Sym): string {
    return this.#fill(sym, () => "\\cdot");
  }

  /**
   * Term 展開後可能非常長，所以只顯示前 limit 個 symbol，其餘以 "\cdots" 代替。
   * 有 subst 時顯示代入後的樣子，還沒有代入內容的變數是半透明的。
   * 不能先代入再顯示：代入的內容可能含有同一個變數，那樣就分不出哪些還沒代入。
   */
  term(term: Term, limit = 200, subst?: ReadonlyMap<Sym, Term>): string {
    let left = limit;
    const go = (t: Term, pattern: typeof subst): string => {
      const value = pattern?.get(t.sym);
      if (value) return go(value, undefined);
      if (left-- <= 0) return "\\cdots";
      return this.#fill(t.sym, (index) => go(t.children[index]!, pattern), pattern && "66");
    };
    return go(term, subst);
  }

  // alpha 是變數的不透明度，接在 "#RRGGBB" 後面
  #fill(sym: Sym, param: (index: number) => string, alpha = ""): string {
    let latex = "";
    for (const piece of this.#templates.get(sym) ?? []) {
      const part = typeof piece === "string" ? piece.trimStart() : param(piece);
      if (part === "") continue;
      // 參數前後要有空白，避免 "\neg$0" 變成 "\negx"
      if (latex !== "" && !latex.endsWith(" ")) latex += " ";
      latex += part;
    }
    return sym.isVar ? `\\textcolor{${this.color(sym.type)}${alpha}}{${latex}}` : latex;
  }
}
