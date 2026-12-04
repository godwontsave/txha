import { Environment } from "./environment.js";
import { createBuiltins } from "./builtins.js";
import { BreakSignal, ContinueSignal, ReturnSignal, TxhaError } from "./errors.js";

const MAX_LOOP_ITERATIONS = 1_000_000;

/**
 * Tree-walking interpreter for txha AST programs.
 */
export class Interpreter {
  constructor(options = {}) {
    this.onPrint = options.onPrint ?? ((text) => console.log(text));
    this.globalEnv = new Environment();

    const builtins = createBuiltins({
      onPrint: this.onPrint,
      invokeCallable: (callee, args, line, col) => this.callValue(callee, args, line, col),
    });

    for (const [name, fn] of Object.entries(builtins)) {
      this.globalEnv.define(name, fn, true);
    }
  }

  run(program) {
    let lastValue = null;
    for (const stmt of program.body) {
      lastValue = this.evalNode(stmt, this.globalEnv);
    }
    return lastValue;
  }

  evalBlock(blockNode, env) {
    const blockEnv = new Environment(env);
    let lastValue = null;
    for (const stmt of blockNode.body) {
      lastValue = this.evalNode(stmt, blockEnv);
    }
    return lastValue;
  }

  callValue(callee, args, line, col) {
    if (callee?.__txhaNative) {
      return callee.call(args, line, col);
    }
    if (callee?.__txhaFn) {
      const fnEnv = new Environment(callee.closure);
      for (let i = 0; i < callee.params.length; i++) {
        fnEnv.define(callee.params[i], args[i] ?? null, false, line, col);
      }
      if (callee.body.type === "Block") {
        try {
          this.evalBlock(callee.body, fnEnv);
        } catch (signal) {
          if (signal instanceof ReturnSignal) {
            return signal.value;
          }
          throw signal;
        }
        return null;
      }
      // Concise arrow expression body
      return this.evalNode(callee.body, fnEnv);
    }
    throw new TxhaError("TypeError", "Attempted to call a non-function value", line, col);
  }

  evalNode(node, env) {
    switch (node.type) {
      case "Program":
        return this.run(node);

      case "Block":
        return this.evalBlock(node, env);

      case "VarDecl": {
        const val = node.init ? this.evalNode(node.init, env) : null;
        return env.define(node.name, val, node.isConst, node.line, node.col);
      }

      case "FnDecl": {
        const fnObj = {
          __txhaFn: true,
          name: node.name,
          params: node.params,
          body: node.body,
          closure: env,
        };
        return env.define(node.name, fnObj, false, node.line, node.col);
      }

      case "FnExpr":
        return {
          __txhaFn: true,
          name: "anonymous",
          params: node.params,
          body: node.body,
          closure: env,
        };

      case "ExprStmt":
        return this.evalNode(node.expr, env);

      case "IfStmt": {
        if (this.isTruthy(this.evalNode(node.test, env))) {
          return this.evalBlock(node.consequent, env);
        }
        if (node.alternate) {
          return node.alternate.type === "IfStmt"
            ? this.evalNode(node.alternate, env)
            : this.evalBlock(node.alternate, env);
        }
        return null;
      }

      case "WhileStmt": {
        let guard = 0;
        while (this.isTruthy(this.evalNode(node.test, env))) {
          if (++guard > MAX_LOOP_ITERATIONS) {
            throw new TxhaError("RuntimeError", "Loop iteration limit exceeded", node.line, node.col);
          }
          try {
            this.evalBlock(node.body, env);
          } catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) continue;
            throw signal;
          }
        }
        return null;
      }

      case "ForStmt": {
        const forEnv = new Environment(env);
        if (node.init) this.evalNode(node.init, forEnv);
        let guard = 0;
        while (node.test ? this.isTruthy(this.evalNode(node.test, forEnv)) : true) {
          if (++guard > MAX_LOOP_ITERATIONS) {
            throw new TxhaError("RuntimeError", "Loop iteration limit exceeded", node.line, node.col);
          }
          try {
            this.evalBlock(node.body, forEnv);
          } catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) {
              if (node.update) this.evalNode(node.update, forEnv);
              continue;
            }
            throw signal;
          }
          if (node.update) this.evalNode(node.update, forEnv);
        }
        return null;
      }

      case "RepeatStmt": {
        const count = this.evalNode(node.count, env);
        if (typeof count !== "number" || count < 0 || !Number.isFinite(count)) {
          throw new TxhaError("TypeError", "'repeat' count must be a non-negative number", node.line, node.col);
        }
        const limit = Math.floor(count);
        if (limit > MAX_LOOP_ITERATIONS) {
          throw new TxhaError("RuntimeError", "Loop iteration limit exceeded", node.line, node.col);
        }
        for (let i = 0; i < limit; i++) {
          const iterEnv = new Environment(env);
          if (node.indexName) {
            iterEnv.define(node.indexName, i, false, node.line, node.col);
          }
          try {
            this.evalBlock(node.body, iterEnv);
          } catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) continue;
            throw signal;
          }
        }
        return null;
      }

      case "ReturnStmt":
        throw new ReturnSignal(node.value ? this.evalNode(node.value, env) : null);

      case "BreakStmt":
        throw new BreakSignal();

      case "ContinueStmt":
        throw new ContinueSignal();

      case "Literal":
        return node.value;

      case "Identifier":
        return env.get(node.name, node.line, node.col);

      case "ArrayLiteral":
        return node.elements.map((el) => this.evalNode(el, env));

      case "ObjectLiteral": {
        const obj = {};
        for (const prop of node.properties) {
          obj[prop.key] = this.evalNode(prop.value, env);
        }
        return obj;
      }

      case "MemberExpr": {
        const obj = this.evalNode(node.object, env);
        if (obj === null || obj === undefined) {
          throw new TxhaError("TypeError", `Cannot read property '${node.property}' of null`, node.line, node.col);
        }
        if ((typeof obj === "string" || Array.isArray(obj)) && node.property === "length") {
          return obj.length;
        }
        const val = obj[node.property];
        return val === undefined ? null : val;
      }

      case "IndexExpr": {
        const target = this.evalNode(node.object, env);
        const idx = this.evalNode(node.index, env);
        if (target === null || target === undefined) {
          throw new TxhaError("TypeError", "Cannot index into null", node.line, node.col);
        }
        const val = target[idx];
        return val === undefined ? null : val;
      }

      case "AssignExpr":
        return this.evalAssign(node, env);

      case "UnaryExpr": {
        const arg = this.evalNode(node.argument, env);
        if (node.operator === "!") return !this.isTruthy(arg);
        if (node.operator === "-") {
          if (typeof arg !== "number") {
            throw new TxhaError("TypeError", "Unary '-' requires a number", node.line, node.col);
          }
          return -arg;
        }
        throw new TxhaError("RuntimeError", `Unknown unary operator '${node.operator}'`, node.line, node.col);
      }

      case "LogicalExpr": {
        const left = this.evalNode(node.left, env);
        if (node.operator === "&&") return this.isTruthy(left) ? this.evalNode(node.right, env) : left;
        if (node.operator === "||") return this.isTruthy(left) ? left : this.evalNode(node.right, env);
        throw new TxhaError("RuntimeError", `Unknown logical operator '${node.operator}'`, node.line, node.col);
      }

      case "BinaryExpr":
        return this.evalBinary(node, env);

      case "PipeExpr": {
        const leftVal = this.evalNode(node.left, env);
        // Support `x |> fn(extraArg)` as well as `x |> fn`
        if (node.right.type === "CallExpr") {
          const callee = this.evalNode(node.right.callee, env);
          const extraArgs = node.right.args.map((a) => this.evalNode(a, env));
          return this.callValue(callee, [leftVal, ...extraArgs], node.line, node.col);
        }
        const fnVal = this.evalNode(node.right, env);
        return this.callValue(fnVal, [leftVal], node.line, node.col);
      }

      case "CallExpr": {
        const callee = this.evalNode(node.callee, env);
        const args = node.args.map((arg) => this.evalNode(arg, env));
        return this.callValue(callee, args, node.line, node.col);
      }

      default:
        throw new TxhaError("RuntimeError", `Unknown AST node '${node.type}'`, node.line, node.col);
    }
  }

  evalAssign(node, env) {
    const rhs = this.evalNode(node.value, env);
    const applyCompound = (current) => {
      switch (node.operator) {
        case "=":
          return rhs;
        case "+=":
          return current + rhs;
        case "-=":
          return current - rhs;
        case "*=":
          return current * rhs;
        case "/=":
          if (rhs === 0) throw new TxhaError("RuntimeError", "Division by zero", node.line, node.col);
          return current / rhs;
        default:
          throw new TxhaError("RuntimeError", `Unknown assignment operator '${node.operator}'`, node.line, node.col);
      }
    };

    if (node.target.type === "Identifier") {
      if (node.operator === "=") {
        return env.assign(node.target.name, rhs, node.line, node.col);
      }
      const cur = env.get(node.target.name, node.line, node.col);
      return env.assign(node.target.name, applyCompound(cur), node.line, node.col);
    }

    if (node.target.type === "MemberExpr") {
      const obj = this.evalNode(node.target.object, env);
      if (!obj || typeof obj !== "object") {
        throw new TxhaError("TypeError", "Cannot set property on non-object", node.line, node.col);
      }
      const next = node.operator === "=" ? rhs : applyCompound(obj[node.target.property] ?? 0);
      obj[node.target.property] = next;
      return next;
    }

    if (node.target.type === "IndexExpr") {
      const target = this.evalNode(node.target.object, env);
      const idx = this.evalNode(node.target.index, env);
      if (!target || typeof target !== "object") {
        throw new TxhaError("TypeError", "Cannot index-assign on non-object/array", node.line, node.col);
      }
      const next = node.operator === "=" ? rhs : applyCompound(target[idx] ?? 0);
      target[idx] = next;
      return next;
    }

    throw new TxhaError("SyntaxError", "Invalid assignment target", node.line, node.col);
  }

  evalBinary(node, env) {
    const left = this.evalNode(node.left, env);
    const right = this.evalNode(node.right, env);

    switch (node.operator) {
      case "+":
        if (typeof left === "string" || typeof right === "string") {
          return String(left) + String(right);
        }
        return this.requireNumbers(left, right, "+", node) ? left + right : null;
      case "-":
        this.requireNumbers(left, right, "-", node);
        return left - right;
      case "*":
        this.requireNumbers(left, right, "*", node);
        return left * right;
      case "/":
        this.requireNumbers(left, right, "/", node);
        if (right === 0) throw new TxhaError("RuntimeError", "Division by zero", node.line, node.col);
        return left / right;
      case "%":
        this.requireNumbers(left, right, "%", node);
        if (right === 0) throw new TxhaError("RuntimeError", "Modulo by zero", node.line, node.col);
        return left % right;
      case "==":
        return left === right;
      case "!=":
        return left !== right;
      case "<":
        return left < right;
      case "<=":
        return left <= right;
      case ">":
        return left > right;
      case ">=":
        return left >= right;
      default:
        throw new TxhaError("RuntimeError", `Unknown binary operator '${node.operator}'`, node.line, node.col);
    }
  }

  requireNumbers(left, right, op, node) {
    if (typeof left !== "number" || typeof right !== "number") {
      throw new TxhaError("TypeError", `Operator '${op}' requires two numbers`, node.line, node.col);
    }
    return true;
  }

  isTruthy(val) {
    return Boolean(val);
  }
}
