# txha

A lightweight, expressive interpreted programming language written in pure JavaScript (ESM), with zero dependencies.

**Live Browser Playground:** [godwontsave.github.io/txha](https://godwontsave.github.io/txha/)

## Features

- **Tree-Walking Interpreter**: Lexer, recursive-descent parser (AST), lexical scope/closures, and evaluator.
- **Pipe Operator (`|>`)**: Chain transformations cleanly (`"txha" |> upper |> print`).
- **`repeat` Loops**: `repeat 5 as i { print(i) }` alongside `for` and `while`.
- **First-Class Functions & Closures**: `fn name(a, b) { ... }` and concise arrows `x => x * 2`.
- **Built-in Event System**: `on("event", handler)` and `emit("event", payload...)`.
- **Rich Diagnostics**: Source line & column pointers (`TxhaError.format`).
- **Browser-Ready**: Runs both in Node.js CLI/REPL and directly in the browser (`playground/index.html`).

## Quick Start

```bash
# Run a script
node ./bin/txha.js ./examples/hello.txha

# Start interactive REPL
node ./bin/txha.js

# Run tests
node --test ./tests/*.test.js
```

## Example

```js
const name = "txha"
name |> upper |> (s => "Welcome to " + s) |> print

repeat 3 as idx {
  print("Tick:", idx)
}
```
