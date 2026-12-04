import { tokenize } from "./lexer.js";
import { parse } from "./parser.js";
import { Interpreter } from "./interpreter.js";
import { TxhaError } from "./errors.js";
import { formatValue } from "./builtins.js";

/**
 * Evaluates a txha source string using an optional existing Interpreter instance.
 * @param {string} source
 * @param {{ interpreter?: Interpreter, onPrint?: (text: string) => void }} [options]
 */
export function runTxha(source, options = {}) {
  const interpreter = options.interpreter ?? new Interpreter({ onPrint: options.onPrint });
  const tokens = tokenize(source);
  const ast = parse(tokens);
  const value = interpreter.run(ast);
  return { value, ast, tokens, interpreter };
}

export { tokenize, parse, Interpreter, TxhaError, formatValue };
