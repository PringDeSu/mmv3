import type { Report } from "./diagnostic.ts";
import type { Env, Sym, Term } from "./kernel/index.ts";
import type { Range, Sentence, Token } from "./syntax/parse.ts";

interface Located {
  term: Term;
  range: Range;
}

// 正在等參數的 symbol
interface App {
  kind: "app";
  head: Token;
  sym: Sym;
  args: Located[];
}

// 整個 sentence 或一對括號，裡面必須剛好是一個 term
interface Group {
  kind: "group";
  range: Range;
  content?: Located;
}

/**
 * 把前綴表示法的 sentence 組成 Term，有錯時 report 並回傳 undefined。
 * 用自己的 stack 而不是遞迴，避免很深的括號造成 stack overflow。
 */
export function readSentence(
  sentence: Sentence,
  env: Env,
  findSymbol: (token: Token) => Sym | undefined,    // 找不到時自己 report
  report: Report,
): Term | undefined {
  const root: Group = { kind: "group", range: sentence };
  const stack: (App | Group)[] = [root];

  // 把完成的 term 交給上一層；上一層若因此湊滿參數，也跟著完成。
  const deliver = (done: Located): boolean => {
    for (;;) {
      const top = stack[stack.length - 1]!;
      if (top.kind === "group") {
        top.content = done;
        return true;
      }
      top.args.push(done);
      if (top.args.length < top.sym.params.length) return true;
      const made = finish(top);
      if (!made) return false;
      stack.pop();
      done = made;
    }
  };

  const finish = ({ head, sym, args }: App): Located | undefined => {
    const result = env.mkTerm(sym, args.map((arg) => arg.term));
    const range = { from: head.from, to: args[args.length - 1]?.range.to ?? head.to };
    if (result.ok) return { term: result.value, range };
    const { error } = result;
    if (error.code === "TERM_TYPE") {
      report(error.code, args[error.index]!.range,
        `argument ${error.index + 1} of "${sym.name}" must be ${error.expected.name}, but this is ${error.actual.name}`);
    } else {
      report(error.code, range, `cannot build a term from "${sym.name}"`);
    }
    return undefined;
  };

  const incomplete = (): undefined => {
    const top = stack[stack.length - 1]!;
    if (top.kind === "app") {
      report("TERM_ARITY", top.head,
        `"${top.sym.name}" takes ${top.sym.params.length} argument(s), but only ${top.args.length} given`);
    } else {
      report("TERM_EMPTY", top.range, "expected a term");
    }
  };

  for (const token of sentence.tokens) {
    const top = stack[stack.length - 1]!;
    if (token.text === ")") {
      if (stack.length === 1) {     // 只會發生在有語法錯誤的宣告
        report("TERM_EXTRA", token, 'unexpected ")"');
        return undefined;
      }
      if (top.kind === "app" || !top.content) return incomplete();
      stack.pop();
      if (!deliver({ term: top.content.term, range: { from: top.range.from, to: token.to } })) return undefined;
      continue;
    }
    if (top.kind === "group" && top.content) {
      report("TERM_EXTRA", token, `unexpected "${token.text}": the term is already complete`);
      return undefined;
    }
    if (token.text === "(") {
      stack.push({ kind: "group", range: token });
      continue;
    }
    const sym = findSymbol(token);
    if (!sym) return undefined;
    const app: App = { kind: "app", head: token, sym, args: [] };
    if (sym.params.length !== 0) {
      stack.push(app);
    } else {
      const made = finish(app);
      if (!made || !deliver(made)) return undefined;
    }
  }
  return stack.length === 1 && root.content ? root.content.term : incomplete();
}

/**
 * 以原始碼的寫法顯示 term。展開後可能非常長，所以只顯示前 limit 個 symbol。
 * 有 subst 時顯示代入後的樣子，還沒有代入內容的變數前面加上 "?"。
 */
export function show(term: Term, limit = 40, subst?: ReadonlyMap<Sym, Term>): string {
  let left = limit;
  const go = (t: Term, pattern: typeof subst, isChild: boolean): string => {
    const value = pattern?.get(t.sym);
    if (value) return go(value, undefined, isChild);
    const parens = isChild && t.children.length !== 0;
    if (left-- <= 0) return parens ? "(…)" : "…";
    const name = pattern && t.sym.isVar ? `?${t.sym.name}` : t.sym.name;
    const text = [name, ...t.children.map((child) => go(child, pattern, true))].join(" ");
    return parens ? `(${text})` : text;
  };
  return go(term, subst, false);
}
