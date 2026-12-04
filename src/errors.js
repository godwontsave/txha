export class TxhaError extends Error {
  /**
   * @param {"SyntaxError"|"RuntimeError"|"TypeError"} kind
   * @param {string} message
   * @param {number} line
   * @param {number} col
   */
  constructor(kind, message, line = 1, col = 1) {
    super(message);
    this.name = "TxhaError";
    this.kind = kind;
    this.line = line;
    this.col = col;
  }

  /**
   * Formats a human-readable error message with source line context.
   * @param {string} [source]
   * @param {string} [file]
   */
  format(source = "", file = "<repl>") {
    const header = `[txha ${this.kind}] ${file}:${this.line}:${this.col} -> ${this.message}`;
    if (!source) return header;

    const lines = source.split(/\r?\n/);
    const targetLine = lines[this.line - 1];
    if (targetLine === undefined) return header;

    const lineNum = String(this.line);
    const pad = " ".repeat(lineNum.length);
    const pointer = " ".repeat(Math.max(0, this.col - 1)) + "^";
    return `${header}\n ${pad} |\n ${lineNum} | ${targetLine}\n ${pad} | ${pointer}`;
  }
}

export class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

export class BreakSignal {}
export class ContinueSignal {}
