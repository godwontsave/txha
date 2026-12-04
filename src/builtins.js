import { TxhaError } from "./errors.js";

/**
 * Formats a txha runtime value into a display string.
 * @param {any} value
 * @returns {string}
 */
export function formatValue(value) {
  if (value === null) return "null";
  if (value === undefined) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "function" || value?.__txhaFn) {
    return `<fn ${value.name || "anonymous"}>`;
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => (typeof v === "string" ? `"${v}"` : formatValue(v))).join(", ")}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value).map(
      ([k, v]) => `${k}: ${typeof v === "string" ? `"${v}"` : formatValue(v)}`
    );
    return `{ ${entries.join(", ")} }`;
  }
  return String(value);
}

/**
 * Creates the built-in standard library bound to a runtime instance.
 */
export function createBuiltins({ onPrint, invokeCallable }) {
  const listeners = new Map();

  const native = (name, fn) => ({
    __txhaNative: true,
    name,
    call: fn,
  });

  const requireArray = (val, name, line, col) => {
    if (!Array.isArray(val)) {
      throw new TxhaError("TypeError", `'${name}' expects an array`, line, col);
    }
    return val;
  };

  const requireString = (val, name, line, col) => {
    if (typeof val !== "string") {
      throw new TxhaError("TypeError", `'${name}' expects a string`, line, col);
    }
    return val;
  };

  return {
    print: native("print", (args) => {
      const text = args.map((v) => formatValue(v)).join(" ");
      onPrint(text);
      return null;
    }),

    len: native("len", ([val], line, col) => {
      if (typeof val === "string" || Array.isArray(val)) return val.length;
      if (val && typeof val === "object") return Object.keys(val).length;
      throw new TxhaError("TypeError", "'len' requires a string, array, or object", line, col);
    }),

    type: native("type", ([val]) => {
      if (val === null) return "null";
      if (Array.isArray(val)) return "array";
      if (val?.__txhaFn || val?.__txhaNative) return "function";
      return typeof val;
    }),

    str: native("str", ([val]) => formatValue(val)),

    num: native("num", ([val], line, col) => {
      const n = Number(val);
      if (Number.isNaN(n)) {
        throw new TxhaError("TypeError", `Cannot convert '${val}' to number`, line, col);
      }
      return n;
    }),

    bool: native("bool", ([val]) => Boolean(val)),

    upper: native("upper", ([val], line, col) => requireString(val, "upper", line, col).toUpperCase()),
    lower: native("lower", ([val], line, col) => requireString(val, "lower", line, col).toLowerCase()),
    trim: native("trim", ([val], line, col) => requireString(val, "trim", line, col).trim()),

    split: native("split", ([val, sep = ""], line, col) =>
      requireString(val, "split", line, col).split(String(sep))
    ),

    join: native("join", ([arr, sep = ","], line, col) =>
      requireArray(arr, "join", line, col).map((v) => formatValue(v)).join(String(sep))
    ),

    replace: native("replace", ([val, search, replacement], line, col) =>
      requireString(val, "replace", line, col).replaceAll(String(search), String(replacement))
    ),

    includes: native("includes", ([target, item], line, col) => {
      if (typeof target === "string") return target.includes(String(item));
      if (Array.isArray(target)) return target.includes(item);
      throw new TxhaError("TypeError", "'includes' expects a string or array", line, col);
    }),

    push: native("push", ([arr, ...items], line, col) => {
      requireArray(arr, "push", line, col).push(...items);
      return arr.length;
    }),

    pop: native("pop", ([arr], line, col) => {
      const list = requireArray(arr, "pop", line, col);
      return list.length === 0 ? null : list.pop();
    }),

    slice: native("slice", ([target, start = 0, end], line, col) => {
      if (typeof target === "string" || Array.isArray(target)) {
        return target.slice(start, end);
      }
      throw new TxhaError("TypeError", "'slice' expects a string or array", line, col);
    }),

    range: native("range", ([start, end, step = 1], line, col) => {
      if (end === undefined) {
        end = start;
        start = 0;
      }
      if (typeof start !== "number" || typeof end !== "number" || typeof step !== "number" || step === 0) {
        throw new TxhaError("TypeError", "'range' expects numeric arguments with non-zero step", line, col);
      }
      const out = [];
      if (step > 0) {
        for (let i = start; i < end; i += step) out.push(i);
      } else {
        for (let i = start; i > end; i += step) out.push(i);
      }
      return out;
    }),

    map: native("map", ([arr, fn], line, col) => {
      const list = requireArray(arr, "map", line, col);
      return list.map((item, idx) => invokeCallable(fn, [item, idx], line, col));
    }),

    filter: native("filter", ([arr, fn], line, col) => {
      const list = requireArray(arr, "filter", line, col);
      return list.filter((item, idx) => Boolean(invokeCallable(fn, [item, idx], line, col)));
    }),

    reduce: native("reduce", ([arr, fn, initial], line, col) => {
      const list = requireArray(arr, "reduce", line, col);
      let acc = initial;
      let startIdx = 0;
      if (acc === undefined) {
        if (list.length === 0) {
          throw new TxhaError("RuntimeError", "'reduce' on empty array with no initial value", line, col);
        }
        acc = list[0];
        startIdx = 1;
      }
      for (let i = startIdx; i < list.length; i++) {
        acc = invokeCallable(fn, [acc, list[i], i], line, col);
      }
      return acc;
    }),

    keys: native("keys", ([obj], line, col) => {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new TxhaError("TypeError", "'keys' expects an object", line, col);
      }
      return Object.keys(obj);
    }),

    values: native("values", ([obj], line, col) => {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new TxhaError("TypeError", "'values' expects an object", line, col);
      }
      return Object.values(obj);
    }),

    clock: native("clock", () => Date.now() / 1000),
    random: native("random", ([min = 0, max = 1]) => {
      if (min === 0 && max === 1) return Math.random();
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }),

    floor: native("floor", ([n]) => Math.floor(Number(n))),
    ceil: native("ceil", ([n]) => Math.ceil(Number(n))),
    round: native("round", ([n]) => Math.round(Number(n))),
    abs: native("abs", ([n]) => Math.abs(Number(n))),
    min: native("min", (args) => Math.min(...args.map(Number))),
    max: native("max", (args) => Math.max(...args.map(Number))),

    jsonParse: native("jsonParse", ([text], line, col) => {
      try {
        return JSON.parse(requireString(text, "jsonParse", line, col));
      } catch (err) {
        throw new TxhaError("RuntimeError", `Invalid JSON: ${err.message}`, line, col);
      }
    }),

    jsonStringify: native("jsonStringify", ([val, pretty = false]) =>
      JSON.stringify(val, null, pretty ? 2 : 0)
    ),

    on: native("on", ([eventName, handler], line, col) => {
      const name = requireString(eventName, "on", line, col);
      if (!handler?.__txhaFn && !handler?.__txhaNative) {
        throw new TxhaError("TypeError", "'on' expects a function handler", line, col);
      }
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(handler);
      return null;
    }),

    emit: native("emit", ([eventName, ...payload], line, col) => {
      const name = requireString(eventName, "emit", line, col);
      const handlers = listeners.get(name) ?? [];
      for (const handler of handlers) {
        invokeCallable(handler, payload, line, col);
      }
      return handlers.length;
    }),

    assert: native("assert", ([cond, msg = "Assertion failed"], line, col) => {
      if (!cond) {
        throw new TxhaError("RuntimeError", String(msg), line, col);
      }
      return true;
    }),
  };
}
