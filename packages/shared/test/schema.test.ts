import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SchemaError, s } from "../src/contracts/schema.ts";

describe("schema primitives", () => {
  it("string enforces type, length and pattern", () => {
    const code = s.string({ minLength: 2, maxLength: 4, pattern: /^[A-Z]+$/, patternMessage: "Uppercase only" });
    assert.equal(code.parse("AB"), "AB");
    assert.equal(code.safeParse(5).success, false);
    assert.equal(code.safeParse("A").success, false);
    assert.equal(code.safeParse("ABCDE").success, false);
    const result = code.safeParse("ab");
    assert.equal(result.success, false);
    if (!result.success) assert.equal(result.error.issues[0]?.message, "Uppercase only");
  });

  it("number enforces finiteness, integers and bounds", () => {
    const rank = s.number({ int: true, min: 1, max: 10 });
    assert.equal(rank.parse(3), 3);
    for (const bad of [0, 11, 2.5, Number.NaN, Number.POSITIVE_INFINITY, "3"]) {
      assert.equal(rank.safeParse(bad).success, false, String(bad));
    }
  });

  it("boolean, literal and enum accept only their values", () => {
    assert.equal(s.boolean().safeParse("true").success, false);
    assert.equal(s.literal(false).parse(false), false);
    assert.equal(s.literal(false).safeParse(true).success, false);
    assert.equal(s.enum(["ro", "en"]).parse("en"), "en");
    assert.equal(s.enum(["ro", "en"]).safeParse("tr").success, false);
  });

  it("nullable and optional widen inner schemas", () => {
    assert.equal(s.nullable(s.string()).parse(null), null);
    assert.equal(s.nullable(s.string()).safeParse(undefined).success, false);
    assert.equal(s.optional(s.string()).parse(undefined), undefined);
    assert.equal(s.optional(s.string()).safeParse(null).success, false);
  });

  it("array validates every item and reports indexed paths", () => {
    const tags = s.array(s.string(), { maxLength: 2 });
    assert.deepEqual(tags.parse(["a", "b"]), ["a", "b"]);
    assert.equal(tags.safeParse(["a", "b", "c"]).success, false);
    const result = tags.safeParse(["a", 1]);
    assert.equal(result.success, false);
    if (!result.success) assert.deepEqual(result.error.issues[0]?.path, [1]);
  });

  it("record validates values of arbitrary keys", () => {
    assert.deepEqual(s.record(s.number()).parse({ a: 1 }), { a: 1 });
    assert.equal(s.record(s.number()).safeParse({ a: "1" }).success, false);
    assert.equal(s.record(s.unknown()).safeParse([]).success, false);
  });
});

describe("object schemas", () => {
  const person = s.object({ name: s.string(), nick: s.optional(s.string()) });

  it("strips unknown keys by default and omits absent optionals", () => {
    assert.deepEqual(person.parse({ name: "Ioana", extra: true }), { name: "Ioana" });
  });

  it("rejects unknown keys in strict mode", () => {
    const strict = s.object({ name: s.string() }, { strict: true });
    const result = strict.safeParse({ name: "Ioana", user_id: "x" });
    assert.equal(result.success, false);
    if (!result.success) assert.deepEqual(result.error.issues[0], { path: ["user_id"], message: "Unknown key" });
  });

  it("collects every nested issue with its full path", () => {
    const wrapper = s.object({ people: s.array(person) });
    const result = wrapper.safeParse({ people: [{ name: 1 }, { name: "A", nick: 2 }] });
    assert.equal(result.success, false);
    if (!result.success) {
      assert.deepEqual(
        result.error.issues.map((issue) => issue.path),
        [["people", 0, "name"], ["people", 1, "nick"]],
      );
    }
  });

  it("rejects non-object inputs", () => {
    for (const bad of [null, [], "x", 1]) assert.equal(person.safeParse(bad).success, false);
  });
});

describe("parse, safeParse and refine", () => {
  const range = s
    .object({ start: s.number(), end: s.number() })
    .refine((value) => value.end > value.start, "end must follow start", ["end"]);

  it("parse throws SchemaError with readable issues", () => {
    assert.throws(
      () => range.parse({ start: 2, end: 1 }),
      (error: unknown) =>
        error instanceof SchemaError &&
        error.issues[0]?.message === "end must follow start" &&
        error.message === "end: end must follow start",
    );
  });

  it("refine runs only after the structural check passes", () => {
    const result = range.safeParse({ start: "a", end: 1 });
    assert.equal(result.success, false);
    if (!result.success) assert.deepEqual(result.error.issues[0]?.path, ["start"]);
  });

  it("refine preserves optionality", () => {
    const optionalPositive = s.optional(s.number()).refine((value) => value === undefined || value > 0, "positive");
    assert.equal(optionalPositive.isOptional, true);
    assert.equal(optionalPositive.safeParse(-1).success, false);
  });
});
