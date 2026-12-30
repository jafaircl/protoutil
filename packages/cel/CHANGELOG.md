# @protoutil/cel

## 0.3.4

### Patch Changes

- Report unterminated struct literals and struct field errors as cel-go does. Format doubles as cel-go does, so `string(1234567.0)` now returns `1.234567e+06`. Find map keys without a scan of every entry. Require `@bufbuild/re2` 0.6.2 or later. Document how JavaScript numbers map to CEL types.
- Updated dependencies
  - @protoutil/core@0.3.4

## 0.3.3

### Patch Changes

- Release the CEL parser, checker, interpreter, runtime-only entry point, environment composition, extensions, and policy support. Preserve protobuf scalar and map semantics, reject unsafe external ASTs, and improve async cancellation. Native regex extraction and replacement are disabled by default; trusted hosts may explicitly enable allowUnsafeNativeRegex.
- Updated dependencies
  - @protoutil/core@0.3.3

## 0.3.2

- Initial package scaffold.
