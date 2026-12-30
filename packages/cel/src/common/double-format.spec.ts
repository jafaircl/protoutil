import { describe, expect, it } from "vitest";
import { formatDouble } from "./double-format.js";

// github.com/jafaircl/protoutil/issues/14: doubles format as cel-go formats them with Go's "%g"
// verb. The expected strings are the cel-go output for the same values.
describe("formatDouble", () => {
  it.each([
    [1234567, "1.234567e+06"],
    [100000, "100000"],
    [123456.7, "123456.7"],
    [0.0001, "0.0001"],
    [0.00001, "1e-05"],
    [0.1, "0.1"],
    [-12300, "-12300"],
    [1e21, "1e+21"],
    [1e100, "1e+100"],
    [5e-324, "5e-324"],
    [0, "0"],
    [-0, "-0"],
    [Number.POSITIVE_INFINITY, "+Inf"],
    [Number.NEGATIVE_INFINITY, "-Inf"],
    [Number.NaN, "NaN"],
  ])("formats %d as %s", (input, expected) => {
    expect(formatDouble(input)).toBe(expected);
  });
});
