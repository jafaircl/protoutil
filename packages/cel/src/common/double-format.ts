/**
 * formatDouble formats a double as Go's "%g" verb does, because cel-go uses that verb for
 * string(double) and for double literals in unparsed source. Go uses exponent notation when the
 * decimal exponent is less than -4 or at least 6, with a signed exponent of at least two digits.
 */
export function formatDouble(value: number): string {
  if (Number.isNaN(value)) {
    return "NaN";
  }
  if (value === Number.POSITIVE_INFINITY) {
    return "+Inf";
  }
  if (value === Number.NEGATIVE_INFINITY) {
    return "-Inf";
  }
  if (Object.is(value, -0)) {
    return "-0";
  }
  // toExponential without a precision gives the shortest digits that round-trip, as Go does.
  const exponential = value.toExponential();
  const exponentStart = exponential.indexOf("e");
  const exponent = Number(exponential.slice(exponentStart + 1));
  if (exponent >= -4 && exponent < 6) {
    // In this range JavaScript also uses plain decimal notation with the shortest digits.
    return String(value);
  }
  const mantissa = exponential.slice(0, exponentStart);
  const exponentSign = exponent < 0 ? "-" : "+";
  const exponentDigits = String(Math.abs(exponent)).padStart(2, "0");
  return `${mantissa}e${exponentSign}${exponentDigits}`;
}
