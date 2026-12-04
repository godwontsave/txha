import { TxhaError } from "./errors.js";

/**
 * Lexical scope frame with parent chain for closures and block scoping.
 */
export class Environment {
  constructor(parent = null) {
    this.parent = parent;
    this.vars = new Map();
  }

  define(name, value, isConst = false, line = 1, col = 1) {
    if (this.vars.has(name)) {
      throw new TxhaError("RuntimeError", `'${name}' is already defined in this scope`, line, col);
    }
    this.vars.set(name, { value, isConst });
    return value;
  }

  resolve(name, line = 1, col = 1) {
    if (this.vars.has(name)) return this;
    if (this.parent) return this.parent.resolve(name, line, col);
    throw new TxhaError("RuntimeError", `'${name}' is not defined`, line, col);
  }

  get(name, line = 1, col = 1) {
    return this.resolve(name, line, col).vars.get(name).value;
  }

  assign(name, value, line = 1, col = 1) {
    const scope = this.resolve(name, line, col);
    const entry = scope.vars.get(name);
    if (entry.isConst) {
      throw new TxhaError("TypeError", `Cannot reassign constant '${name}'`, line, col);
    }
    entry.value = value;
    return value;
  }
}
