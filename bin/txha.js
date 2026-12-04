#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Interpreter, TxhaError, formatValue, runTxha } from "../src/index.js";

const args = process.argv.slice(2);

function printHelp() {
  console.log(`txha v1.0.0 — Lightweight JS-powered interpreted language

Usage:
  txha                   Start interactive REPL
  txha <file.txha>       Execute a .txha script
  txha run <file.txha>   Execute a .txha script
  txha --help            Show this help message
`);
}

function runFile(filePath) {
  const resolved = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolved)) {
    console.error(`[txha] File not found: ${resolved}`);
    process.exit(1);
  }
  const source = fs.readFileSync(resolved, "utf8");
  try {
    runTxha(source);
  } catch (err) {
    if (err instanceof TxhaError) {
      console.error(err.format(source, path.basename(resolved)));
      process.exit(1);
    }
    throw err;
  }
}

function startRepl() {
  console.log("txha v1.0.0 REPL — type '.exit' to quit");
  const interpreter = new Interpreter();
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "txha> ",
  });

  rl.prompt();
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (trimmed === ".exit" || trimmed === "exit") {
      rl.close();
      return;
    }
    if (!trimmed) {
      rl.prompt();
      return;
    }
    try {
      const { value } = runTxha(trimmed, { interpreter });
      if (value !== null && value !== undefined) {
        console.log("=>", formatValue(value));
      }
    } catch (err) {
      if (err instanceof TxhaError) {
        console.error(err.format(trimmed, "<repl>"));
      } else {
        console.error(err);
      }
    }
    rl.prompt();
  });

  rl.on("close", () => {
    process.exit(0);
  });
}

if (args.length === 0) {
  startRepl();
} else if (args[0] === "--help" || args[0] === "-h") {
  printHelp();
} else if (args[0] === "run" && args[1]) {
  runFile(args[1]);
} else {
  runFile(args[0]);
}
