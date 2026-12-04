import { TxhaError } from "./errors.js";
import { TokenType } from "./lexer.js";

/**
 * Recursive-descent parser that converts a token list into a txha AST.
 * @param {Array<{type: string, value: any, line: number, col: number}>} tokens
 */
export function parse(tokens) {
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] ?? tokens[tokens.length - 1];
  const check = (type) => peek().type === type;
  const advance = () => tokens[pos++];
  const match = (...types) => {
    for (const type of types) {
      if (check(type)) {
        return advance();
      }
    }
    return null;
  };
  const expect = (type, message) => {
    const tok = peek();
    if (tok.type === type) return advance();
    throw new TxhaError("SyntaxError", message, tok.line, tok.col);
  };
  const consumeOptionalSemicolon = () => {
    while (match(TokenType.SEMICOLON)) {
      // ignore optional semicolons
    }
  };

  function parseProgram() {
    const body = [];
    while (!check(TokenType.EOF)) {
      body.push(parseDeclaration());
      consumeOptionalSemicolon();
    }
    return { type: "Program", body };
  }

  function parseDeclaration() {
    if (check(TokenType.LET) || check(TokenType.CONST)) return parseVarDecl();
    if (check(TokenType.FN) && peek(1).type === TokenType.IDENT) return parseFnDecl();
    return parseStatement();
  }

  function parseVarDecl() {
    const kw = advance();
    const isConst = kw.type === TokenType.CONST;
    const nameTok = expect(TokenType.IDENT, "Expected variable name");
    let init = null;
    if (match(TokenType.ASSIGN)) {
      init = parseExpression();
    } else if (isConst) {
      throw new TxhaError("SyntaxError", "Constant declaration must be initialized", nameTok.line, nameTok.col);
    }
    return {
      type: "VarDecl",
      isConst,
      name: nameTok.value,
      init,
      line: kw.line,
      col: kw.col,
    };
  }

  function parseFnDecl() {
    const kw = advance();
    const nameTok = expect(TokenType.IDENT, "Expected function name");
    const params = parseParamList();
    const body = parseBlock();
    return {
      type: "FnDecl",
      name: nameTok.value,
      params,
      body,
      line: kw.line,
      col: kw.col,
    };
  }

  function parseParamList() {
    expect(TokenType.LPAREN, "Expected '(' before parameter list");
    const params = [];
    if (!check(TokenType.RPAREN)) {
      do {
        const param = expect(TokenType.IDENT, "Expected parameter name");
        params.push(param.value);
      } while (match(TokenType.COMMA));
    }
    expect(TokenType.RPAREN, "Expected ')' after parameter list");
    return params;
  }

  function parseBlock() {
    const open = expect(TokenType.LBRACE, "Expected '{'");
    const body = [];
    while (!check(TokenType.RBRACE) && !check(TokenType.EOF)) {
      body.push(parseDeclaration());
      consumeOptionalSemicolon();
    }
    expect(TokenType.RBRACE, "Expected '}'");
    return { type: "Block", body, line: open.line, col: open.col };
  }

  function parseStatement() {
    if (check(TokenType.LBRACE)) return parseBlock();
    if (check(TokenType.IF)) return parseIfStmt();
    if (check(TokenType.WHILE)) return parseWhileStmt();
    if (check(TokenType.FOR)) return parseForStmt();
    if (check(TokenType.REPEAT)) return parseRepeatStmt();
    if (check(TokenType.RETURN)) return parseReturnStmt();
    if (check(TokenType.BREAK)) {
      const tok = advance();
      return { type: "BreakStmt", line: tok.line, col: tok.col };
    }
    if (check(TokenType.CONTINUE)) {
      const tok = advance();
      return { type: "ContinueStmt", line: tok.line, col: tok.col };
    }
    const expr = parseExpression();
    return { type: "ExprStmt", expr, line: expr.line, col: expr.col };
  }

  function parseIfStmt() {
    const kw = advance();
    expect(TokenType.LPAREN, "Expected '(' after 'if'");
    const test = parseExpression();
    expect(TokenType.RPAREN, "Expected ')' after if condition");
    const consequent = parseBlock();
    let alternate = null;
    if (match(TokenType.ELSE)) {
      alternate = check(TokenType.IF) ? parseIfStmt() : parseBlock();
    }
    return { type: "IfStmt", test, consequent, alternate, line: kw.line, col: kw.col };
  }

  function parseWhileStmt() {
    const kw = advance();
    expect(TokenType.LPAREN, "Expected '(' after 'while'");
    const test = parseExpression();
    expect(TokenType.RPAREN, "Expected ')' after while condition");
    const body = parseBlock();
    return { type: "WhileStmt", test, body, line: kw.line, col: kw.col };
  }

  function parseForStmt() {
    const kw = advance();
    expect(TokenType.LPAREN, "Expected '(' after 'for'");
    let init = null;
    if (!check(TokenType.SEMICOLON)) {
      if (check(TokenType.LET) || check(TokenType.CONST)) init = parseVarDecl();
      else init = { type: "ExprStmt", expr: parseExpression() };
    }
    expect(TokenType.SEMICOLON, "Expected ';' after for-loop initializer");

    let test = null;
    if (!check(TokenType.SEMICOLON)) {
      test = parseExpression();
    }
    expect(TokenType.SEMICOLON, "Expected ';' after for-loop condition");

    let update = null;
    if (!check(TokenType.RPAREN)) {
      update = parseExpression();
    }
    expect(TokenType.RPAREN, "Expected ')' after for-loop clauses");

    const body = parseBlock();
    return { type: "ForStmt", init, test, update, body, line: kw.line, col: kw.col };
  }

  function parseRepeatStmt() {
    const kw = advance();
    const count = parseExpression();
    let indexName = null;
    if (match(TokenType.AS)) {
      indexName = expect(TokenType.IDENT, "Expected loop variable name after 'as'").value;
    }
    const body = parseBlock();
    return { type: "RepeatStmt", count, indexName, body, line: kw.line, col: kw.col };
  }

  function parseReturnStmt() {
    const kw = advance();
    let value = null;
    if (!check(TokenType.RBRACE) && !check(TokenType.SEMICOLON) && !check(TokenType.EOF)) {
      value = parseExpression();
    }
    return { type: "ReturnStmt", value, line: kw.line, col: kw.col };
  }

  function parseExpression() {
    return parseAssignment();
  }

  function parseAssignment() {
    const expr = parsePipe();
    const op = match(
      TokenType.ASSIGN,
      TokenType.PLUS_ASSIGN,
      TokenType.MINUS_ASSIGN,
      TokenType.STAR_ASSIGN,
      TokenType.SLASH_ASSIGN
    );
    if (op) {
      const value = parseAssignment();
      if (expr.type !== "Identifier" && expr.type !== "MemberExpr" && expr.type !== "IndexExpr") {
        throw new TxhaError("SyntaxError", "Invalid assignment target", op.line, op.col);
      }
      return { type: "AssignExpr", operator: op.value, target: expr, value, line: op.line, col: op.col };
    }
    return expr;
  }

  function parsePipe() {
    let expr = parseOr();
    while (match(TokenType.PIPE)) {
      const opTok = tokens[pos - 1];
      const right = parseOr();
      expr = { type: "PipeExpr", left: expr, right, line: opTok.line, col: opTok.col };
    }
    return expr;
  }

  function parseOr() {
    let expr = parseAnd();
    while (match(TokenType.OR)) {
      const op = tokens[pos - 1];
      expr = { type: "LogicalExpr", operator: op.value, left: expr, right: parseAnd(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseAnd() {
    let expr = parseEquality();
    while (match(TokenType.AND)) {
      const op = tokens[pos - 1];
      expr = { type: "LogicalExpr", operator: op.value, left: expr, right: parseEquality(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseEquality() {
    let expr = parseComparison();
    while (match(TokenType.EQ, TokenType.NEQ)) {
      const op = tokens[pos - 1];
      expr = { type: "BinaryExpr", operator: op.value, left: expr, right: parseComparison(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseComparison() {
    let expr = parseTerm();
    while (match(TokenType.LT, TokenType.LTE, TokenType.GT, TokenType.GTE)) {
      const op = tokens[pos - 1];
      expr = { type: "BinaryExpr", operator: op.value, left: expr, right: parseTerm(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseTerm() {
    let expr = parseFactor();
    while (match(TokenType.PLUS, TokenType.MINUS)) {
      const op = tokens[pos - 1];
      expr = { type: "BinaryExpr", operator: op.value, left: expr, right: parseFactor(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseFactor() {
    let expr = parseUnary();
    while (match(TokenType.STAR, TokenType.SLASH, TokenType.PERCENT)) {
      const op = tokens[pos - 1];
      expr = { type: "BinaryExpr", operator: op.value, left: expr, right: parseUnary(), line: op.line, col: op.col };
    }
    return expr;
  }

  function parseUnary() {
    const op = match(TokenType.BANG, TokenType.MINUS);
    if (op) {
      return { type: "UnaryExpr", operator: op.value, argument: parseUnary(), line: op.line, col: op.col };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let expr = parsePrimary();
    while (true) {
      if (match(TokenType.LPAREN)) {
        const parenTok = tokens[pos - 1];
        const args = [];
        if (!check(TokenType.RPAREN)) {
          do {
            args.push(parseExpression());
          } while (match(TokenType.COMMA));
        }
        expect(TokenType.RPAREN, "Expected ')' after arguments");
        expr = { type: "CallExpr", callee: expr, args, line: parenTok.line, col: parenTok.col };
      } else if (match(TokenType.DOT)) {
        const dotTok = tokens[pos - 1];
        const prop = expect(TokenType.IDENT, "Expected property name after '.'");
        expr = { type: "MemberExpr", object: expr, property: prop.value, line: dotTok.line, col: dotTok.col };
      } else if (match(TokenType.LBRACKET)) {
        const brTok = tokens[pos - 1];
        const index = parseExpression();
        expect(TokenType.RBRACKET, "Expected ']' after index expression");
        expr = { type: "IndexExpr", object: expr, index, line: brTok.line, col: brTok.col };
      } else {
        break;
      }
    }
    return expr;
  }

  function isArrowFunctionAhead() {
    if (!check(TokenType.LPAREN)) return false;
    let i = 1;
    // Empty params: () =>
    if (peek(i).type === TokenType.RPAREN) {
      return peek(i + 1).type === TokenType.ARROW;
    }
    // Identifier list: (a, b) =>
    while (true) {
      if (peek(i).type !== TokenType.IDENT) return false;
      i += 1;
      if (peek(i).type === TokenType.COMMA) {
        i += 1;
        continue;
      }
      if (peek(i).type === TokenType.RPAREN) {
        return peek(i + 1).type === TokenType.ARROW;
      }
      return false;
    }
  }

  function parsePrimary() {
    const tok = peek();

    if (match(TokenType.NUMBER, TokenType.STRING, TokenType.TRUE, TokenType.FALSE, TokenType.NULL)) {
      return { type: "Literal", value: tok.value, line: tok.line, col: tok.col };
    }

    // Anonymous fn(a, b) { ... }
    if (match(TokenType.FN)) {
      const params = parseParamList();
      const body = parseBlock();
      return { type: "FnExpr", params, body, line: tok.line, col: tok.col };
    }

    // Single-param arrow: x => expr
    if (tok.type === TokenType.IDENT && peek(1).type === TokenType.ARROW) {
      advance();
      advance();
      const body = check(TokenType.LBRACE) ? parseBlock() : parseExpression();
      return { type: "FnExpr", params: [tok.value], body, line: tok.line, col: tok.col };
    }

    if (tok.type === TokenType.IDENT) {
      advance();
      return { type: "Identifier", name: tok.value, line: tok.line, col: tok.col };
    }

    // Multi-param arrow: (a, b) => expr | { ... }
    if (isArrowFunctionAhead()) {
      const params = parseParamList();
      expect(TokenType.ARROW, "Expected '=>'");
      const body = check(TokenType.LBRACE) ? parseBlock() : parseExpression();
      return { type: "FnExpr", params, body, line: tok.line, col: tok.col };
    }

    // Grouping
    if (match(TokenType.LPAREN)) {
      const expr = parseExpression();
      expect(TokenType.RPAREN, "Expected ')' after expression");
      return expr;
    }

    // Array literal
    if (match(TokenType.LBRACKET)) {
      const elements = [];
      if (!check(TokenType.RBRACKET)) {
        do {
          if (check(TokenType.RBRACKET)) break;
          elements.push(parseExpression());
        } while (match(TokenType.COMMA));
      }
      expect(TokenType.RBRACKET, "Expected ']' after array elements");
      return { type: "ArrayLiteral", elements, line: tok.line, col: tok.col };
    }

    // Object literal
    if (match(TokenType.LBRACE)) {
      const properties = [];
      if (!check(TokenType.RBRACE)) {
        do {
          if (check(TokenType.RBRACE)) break;
          const keyTok = peek();
          if (keyTok.type !== TokenType.IDENT && keyTok.type !== TokenType.STRING) {
            throw new TxhaError("SyntaxError", "Expected property key in object literal", keyTok.line, keyTok.col);
          }
          advance();
          let value;
          if (match(TokenType.COLON)) {
            value = parseExpression();
          } else if (keyTok.type === TokenType.IDENT) {
            value = { type: "Identifier", name: keyTok.value, line: keyTok.line, col: keyTok.col };
          } else {
            throw new TxhaError("SyntaxError", "Expected ':' after string key", keyTok.line, keyTok.col);
          }
          properties.push({ key: String(keyTok.value), value });
        } while (match(TokenType.COMMA));
      }
      expect(TokenType.RBRACE, "Expected '}' after object literal");
      return { type: "ObjectLiteral", properties, line: tok.line, col: tok.col };
    }

    throw new TxhaError("SyntaxError", `Unexpected token '${tok.value ?? tok.type}'`, tok.line, tok.col);
  }

  return parseProgram();
}
