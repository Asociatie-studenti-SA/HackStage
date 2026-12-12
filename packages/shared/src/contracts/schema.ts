/**
 * Dependency-free runtime validators with a Zod-compatible surface:
 * `schema.parse(x)` throws `SchemaError`, `schema.safeParse(x)` returns
 * `{ success: true, data } | { success: false, error }`, and `error.issues`
 * lists `{ path, message }` entries. Object schemas strip unknown keys unless
 * created with `{ strict: true }`, matching Zod's defaults.
 */

export type IssuePath = ReadonlyArray<string | number>;

export interface Issue {
  readonly path: IssuePath;
  readonly message: string;
}

export class SchemaError extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    super(issues.map((issue) => `${formatPath(issue.path)}: ${issue.message}`).join("; "));
    this.name = "SchemaError";
    this.issues = issues;
  }
}

export type SafeParseResult<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly error: SchemaError };

type CheckResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: Issue[] };

type Check<T> = (input: unknown, path: IssuePath) => CheckResult<T>;

export interface Schema<T> {
  readonly isOptional: boolean;
  check(input: unknown, path: IssuePath): CheckResult<T>;
  parse(input: unknown): T;
  safeParse(input: unknown): SafeParseResult<T>;
  /** Adds a semantic rule evaluated after the structural check passes. */
  refine(predicate: (value: T) => boolean, message: string, path?: IssuePath): Schema<T>;
}

export interface OptionalSchema<T> extends Schema<T | undefined> {
  readonly isOptional: true;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

function formatPath(path: IssuePath): string {
  return path.length === 0 ? "(root)" : path.join(".");
}

function pass<T>(value: T): CheckResult<T> {
  return { ok: true, value };
}

function fail<T>(path: IssuePath, message: string): CheckResult<T> {
  return { ok: false, issues: [{ path, message }] };
}

function describe(input: unknown): string {
  if (input === null) return "null";
  if (Array.isArray(input)) return "array";
  return typeof input;
}

function makeSchema<T>(check: Check<T>, isOptional = false): Schema<T> {
  return {
    isOptional,
    check,
    parse(input) {
      const result = check(input, []);
      if (!result.ok) throw new SchemaError(result.issues);
      return result.value;
    },
    safeParse(input) {
      const result = check(input, []);
      return result.ok
        ? { success: true, data: result.value }
        : { success: false, error: new SchemaError(result.issues) };
    },
    refine(predicate, message, refinePath = []) {
      return makeSchema((input, path) => {
        const result = check(input, path);
        if (!result.ok || predicate(result.value)) return result;
        return fail(path.concat(refinePath), message);
      }, isOptional);
    },
  };
}

export interface StringOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: RegExp;
  readonly patternMessage?: string;
}

function string(options: StringOptions = {}): Schema<string> {
  const { minLength = 0, maxLength = Number.POSITIVE_INFINITY, pattern, patternMessage } = options;
  return makeSchema((input, path) => {
    if (typeof input !== "string") return fail(path, `Expected string, received ${describe(input)}`);
    if (input.length < minLength) return fail(path, `Expected at least ${minLength} characters`);
    if (input.length > maxLength) return fail(path, `Expected at most ${maxLength} characters`);
    if (pattern && !pattern.test(input)) return fail(path, patternMessage ?? `Expected to match ${pattern}`);
    return pass(input);
  });
}

export interface NumberOptions {
  readonly int?: boolean;
  readonly min?: number;
  readonly max?: number;
}

function number(options: NumberOptions = {}): Schema<number> {
  const { int = false, min = Number.NEGATIVE_INFINITY, max = Number.POSITIVE_INFINITY } = options;
  return makeSchema((input, path) => {
    if (typeof input !== "number" || !Number.isFinite(input)) {
      return fail(path, `Expected finite number, received ${describe(input)}`);
    }
    if (int && !Number.isInteger(input)) return fail(path, "Expected integer");
    if (input < min) return fail(path, `Expected number >= ${min}`);
    if (input > max) return fail(path, `Expected number <= ${max}`);
    return pass(input);
  });
}

function boolean(): Schema<boolean> {
  return makeSchema((input, path) =>
    typeof input === "boolean" ? pass(input) : fail(path, `Expected boolean, received ${describe(input)}`),
  );
}

function literal<const T extends string | number | boolean>(expected: T): Schema<T> {
  return makeSchema((input, path) =>
    input === expected ? pass(expected) : fail(path, `Expected ${JSON.stringify(expected)}`),
  );
}

function enumeration<const T extends readonly [string, ...string[]]>(values: T): Schema<T[number]> {
  return makeSchema((input, path) =>
    typeof input === "string" && values.includes(input)
      ? pass(input as T[number])
      : fail(path, `Expected one of ${values.join(" | ")}`),
  );
}

function unknownValue(): Schema<unknown> {
  return makeSchema((input) => pass(input));
}

function nullable<T>(inner: Schema<T>): Schema<T | null> {
  return makeSchema((input, path) => (input === null ? pass(null) : inner.check(input, path)));
}

function optional<T>(inner: Schema<T>): OptionalSchema<T> {
  return makeSchema<T | undefined>(
    (input, path) => (input === undefined ? pass(undefined) : inner.check(input, path)),
    true,
  ) as OptionalSchema<T>;
}

export interface ArrayOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
}

function array<T>(item: Schema<T>, options: ArrayOptions = {}): Schema<T[]> {
  const { minLength = 0, maxLength = Number.POSITIVE_INFINITY } = options;
  return makeSchema((input, path) => {
    if (!Array.isArray(input)) return fail(path, `Expected array, received ${describe(input)}`);
    if (input.length < minLength) return fail(path, `Expected at least ${minLength} items`);
    if (input.length > maxLength) return fail(path, `Expected at most ${maxLength} items`);
    const values: T[] = [];
    const issues: Issue[] = [];
    input.forEach((element, index) => {
      const result = item.check(element, path.concat(index));
      if (result.ok) values.push(result.value);
      else issues.push(...result.issues);
    });
    return issues.length > 0 ? { ok: false, issues } : pass(values);
  });
}

function isPlainObject(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function record<T>(value: Schema<T>): Schema<Record<string, T>> {
  return makeSchema((input, path) => {
    if (!isPlainObject(input)) return fail(path, `Expected object, received ${describe(input)}`);
    const output: Record<string, T> = {};
    const issues: Issue[] = [];
    for (const [key, entry] of Object.entries(input)) {
      const result = value.check(entry, path.concat(key));
      if (result.ok) output[key] = result.value;
      else issues.push(...result.issues);
    }
    return issues.length > 0 ? { ok: false, issues } : pass(output);
  });
}

export type Shape = Readonly<Record<string, Schema<unknown>>>;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type OptionalKeys<S extends Shape> = { [K in keyof S]: S[K] extends { readonly isOptional: true } ? K : never }[keyof S];

export type InferShape<S extends Shape> = Simplify<
  { [K in Exclude<keyof S, OptionalKeys<S>>]: Infer<S[K]> } & { [K in OptionalKeys<S>]?: Infer<S[K]> }
>;

export interface ObjectOptions {
  /** Reject unknown keys instead of stripping them (use for client-writable request bodies). */
  readonly strict?: boolean;
}

function object<const S extends Shape>(shape: S, options: ObjectOptions = {}): Schema<InferShape<S>> {
  return makeSchema((input, path) => {
    if (!isPlainObject(input)) return fail(path, `Expected object, received ${describe(input)}`);
    const output: Record<string, unknown> = {};
    const issues: Issue[] = [];
    for (const [key, field] of Object.entries(shape)) {
      const result = field.check(input[key], path.concat(key));
      if (!result.ok) issues.push(...result.issues);
      else if (result.value !== undefined) output[key] = result.value;
    }
    if (options.strict) {
      for (const key of Object.keys(input)) {
        if (!(key in shape)) issues.push({ path: path.concat(key), message: "Unknown key" });
      }
    }
    return issues.length > 0 ? { ok: false, issues } : pass(output as InferShape<S>);
  });
}

export const s = {
  string,
  number,
  boolean,
  literal,
  enum: enumeration,
  unknown: unknownValue,
  nullable,
  optional,
  array,
  record,
  object,
} as const;
