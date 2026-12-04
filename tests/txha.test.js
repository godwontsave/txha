import test from "node:test";
import assert from "node:assert/strict";
import { TxhaError, runTxha } from "../src/index.js";

function evalWithOutput(source) {
  const output = [];
  const res = runTxha(source, { onPrint: (line) => output.push(line) });
  return { value: res.value, output };
}

test("arithmetic, variables, and constants", () => {
  const { value } = evalWithOutput(`
    const tax = 2
    let price = 10 + 5 * tax
    price += 5
    price
  `);
  assert.equal(value, 25);
});

test("const reassignment throws TypeError", () => {
  assert.throws(
    () => evalWithOutput(`const x = 1; x = 2`),
    (err) => err instanceof TxhaError && err.kind === "TypeError"
  );
});

test("functions, closures, and arrow syntax", () => {
  const { value } = evalWithOutput(`
    fn makeAdder(base) {
      return x => base + x
    }
    const addTen = makeAdder(10)
    addTen(7)
  `);
  assert.equal(value, 17);
});

test("pipe operator passes left value as first argument", () => {
  const { output } = evalWithOutput(`
    fn wrap(s, prefix) {
      return prefix + s
    }
    "txha" |> upper |> wrap("lang:") |> print
  `);
  assert.deepEqual(output, ["lang:TXHA"]);
});

test("repeat, while, for, break, and continue", () => {
  const { output } = evalWithOutput(`
    let sum = 0
    repeat 5 as i {
      if (i == 2) { continue }
      sum += i
    }
    print(sum)

    let k = 0
    for (let j = 0; j < 10; j += 1) {
      if (j == 4) { break }
      k += 1
    }
    print(k)
  `);
  assert.deepEqual(output, ["8", "4"]);
});

test("arrays, objects, higher-order builtins, and events", () => {
  const { output } = evalWithOutput(`
    const items = [1, 2, 3, 4]
    const total = items |> filter(n => n > 1) |> map(n => n * 2) |> reduce((a, b) => a + b, 0)
    print(total)

    let hit = ""
    on("ping", (who, ms) => {
      hit = who + ":" + str(ms)
    })
    emit("ping", "srv", 12)
    print(hit)
  `);
  assert.deepEqual(output, ["18", "srv:12"]);
});

test("formatted syntax and runtime errors include line and col", () => {
  try {
    evalWithOutput(`let a = 1\nprint(missingVar)`);
    assert.fail("Expected TxhaError");
  } catch (err) {
    assert.ok(err instanceof TxhaError);
    assert.equal(err.line, 2);
    assert.match(err.format(`let a = 1\nprint(missingVar)`, "test.txha"), /test\.txha:2:/);
  }
});
