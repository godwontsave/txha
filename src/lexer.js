import { TxhaError } from "./errors.js";

export const TokenType = Object.freeze({
  // Literals & Identifiers
  NUMBER: "NUMBER",
  STRING: "STRING",
  IDENT: "IDENT",

  // Keywords
  LET: "LET",
  CONST: "CONST",
  FN: "FN",
  RETURN: "RETURN",
  IF: "IF",
  ELSE: "ELSE",
  WHILE: "WHILE",
  FOR: "FOR",
  REPEAT: "REPEAT",
  AS: "AS",
  BREAK: "BREAK",
  CONTINUE: "CONTINUE",
  TRUE: "TRUE",
  FALSE: "FALSE",
  NULL: "NULL",

  // Operators
  PLUS: "PLUS",
  MINUS: "MINUS",
  STAR: "STAR",
  SLASH: "SLASH",
  PERCENT: "PERCENT",
  ASSIGN: "ASSIGN",
  PLUS_ASSIGN: "PLUS_ASSIGN",
  MINUS_ASSIGN: "MINUS_ASSIGN",
  STAR_ASSIGN: "STAR_ASSIGN",
  SLASH_ASSIGN: "SLASH_ASSIGN",
  EQ: "EQ",
  NEQ: "NEQ",
  LT: "LT",
  LTE: "LTE",
  GT: "GT",
  GTE: "GTE",
  AND: "AND",
  OR: "OR",
  BANG: "BANG",
  PIPE: "PIPE",
  ARROW: "ARROW",

  // Delimiters
  LPAREN: "LPAREN",
  RPAREN: "RPAREN",
  LBRACE: "LBRACE",
  RBRACE: "RBRACE",
  LBRACKET: "LBRACKET",
  RBRACKET: "RBRACKET",
  COMMA: "COMMA",
  DOT: "DOT",
  COLON: "COLON",
  SEMICOLON: "SEMICOLON",
  EOF: "EOF",
});

const KEYWORDS = new Map([
  ["let", TokenType.LET],
  ["const", TokenType.CONST],
  ["fn", TokenType.FN],
  ["return", TokenType.RETURN],
  ["if", TokenType.IF],
  ["else", TokenType.ELSE],
  ["while", TokenType.WHILE],
  ["for", TokenType.FOR],
  ["repeat", TokenType.REPEAT],
  ["as", TokenType.AS],
  ["break", TokenType.BREAK],
  ["continue", TokenType.CONTINUE],
  ["true", TokenType.TRUE],
  ["false", TokenType.FALSE],
  ["null", TokenType.NULL],
]);

/**
 * Tokenizes txha source code into a flat token array.
 * @param {string} source
 * @returns {Array<{type: string, value: any, line: number, col: number}>}
 */
export function tokenize(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const peek = (offset = 0) => source[i + offset] ?? "\0";
  const advance = () => {
    const ch = source[i++];
    if (ch === "\n") {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
    return ch;
  };

  const add = (type, value, startLine, startCol) => {
    tokens.push({ type, value, line: startLine, col: startCol });
  };

  while (i < source.length) {
    const ch = peek();

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // Single-line comment
    if (ch === "/" && peek(1) === "/") {
      while (i < source.length && peek() !== "\n") advance();
      continue;
    }

    // Multi-line comment
    if (ch === "/" && peek(1) === "*") {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      while (i < source.length && !(peek() === "*" && peek(1) === "/")) {
        advance();
      }
      if (i >= source.length) {
        throw new TxhaError("SyntaxError", "Unterminated block comment", startLine, startCol);
      }
      advance();
      advance();
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Strings
    if (ch === '"' || ch === "'") {
      const quote = advance();
      let str = "";
      while (i < source.length && peek() !== quote) {
        const c = advance();
        if (c === "\n") {
          throw new TxhaError("SyntaxError", "Unterminated string literal", startLine, startCol);
        }
        if (c === "\\") {
          const esc = advance();
          if (esc === "n") str += "\n";
          else if (esc === "t") str += "\t";
          else if (esc === "r") str += "\r";
          else if (esc === "\\") str += "\\";
          else if (esc === quote) str += quote;
          else str += esc;
        } else {
          str += c;
        }
      }
      if (i >= source.length) {
        throw new TxhaError("SyntaxError", "Unterminated string literal", startLine, startCol);
      }
      advance();
      add(TokenType.STRING, str, startLine, startCol);
      continue;
    }

    // Numbers
    if (ch >= "0" && ch <= "9") {
      let numStr = "";
      let hasDot = false;
      while (i < source.length) {
        const c = peek();
        if (c >= "0" && c <= "9") {
          numStr += advance();
        } else if (c === "." && !hasDot && peek(1) >= "0" && peek(1) <= "9") {
          hasDot = true;
          numStr += advance();
        } else {
          break;
        }
      }
      add(TokenType.NUMBER, Number(numStr), startLine, startCol);
      continue;
    }

    // Identifiers and keywords
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$") {
      let ident = "";
      while (i < source.length) {
        const c = peek();
        if (
          (c >= "a" && c <= "z") ||
          (c >= "A" && c <= "Z") ||
          (c >= "0" && c <= "9") ||
          c === "_" ||
          c === "$"
        ) {
          ident += advance();
        } else {
          break;
        }
      }
      const kw = KEYWORDS.get(ident);
      if (kw) {
        const val =
          kw === TokenType.TRUE ? true : kw === TokenType.FALSE ? false : kw === TokenType.NULL ? null : ident;
        add(kw, val, startLine, startCol);
      } else {
        add(TokenType.IDENT, ident, startLine, startCol);
      }
      continue;
    }

    // Two-character operators
    const two = ch + peek(1);
    const twoMap = {
      "|>": TokenType.PIPE,
      "=>": TokenType.ARROW,
      "==": TokenType.EQ,
      "!=": TokenType.NEQ,
      "<=": TokenType.LTE,
      ">=": TokenType.GTE,
      "&&": TokenType.AND,
      "||": TokenType.OR,
      "+=": TokenType.PLUS_ASSIGN,
      "-=": TokenType.MINUS_ASSIGN,
      "*=": TokenType.STAR_ASSIGN,
      "/=": TokenType.SLASH_ASSIGN,
    };
    if (twoMap[two]) {
      advance();
      advance();
      add(twoMap[two], two, startLine, startCol);
      continue;
    }

    // Single-character tokens
    const oneMap = {
      "+": TokenType.PLUS,
      "-": TokenType.MINUS,
      "*": TokenType.STAR,
      "/": TokenType.SLASH,
      "%": TokenType.PERCENT,
      "=": TokenType.ASSIGN,
      "<": TokenType.LT,
      ">": TokenType.GT,
      "!": TokenType.BANG,
      "(": TokenType.LPAREN,
      ")": TokenType.RPAREN,
      "{": TokenType.LBRACE,
      "}": TokenType.RBRACE,
      "[": TokenType.LBRACKET,
      "]": TokenType.RBRACKET,
      ",": TokenType.COMMA,
      ".": TokenType.DOT,
      ":": TokenType.COLON,
      ";": TokenType.SEMICOLON,
    };
    if (oneMap[ch]) {
      advance();
      add(oneMap[ch], ch, startLine, startCol);
      continue;
    }

    throw new TxhaError("SyntaxError", `Unexpected character '${ch}'`, startLine, startCol);
  }

  add(TokenType.EOF, null, line, col);
  return tokens;
}
