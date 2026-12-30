# CEL Benchmarking

This file is rewritten by:

```sh
pnpm --filter @protoutil/cel run benchmark
```

Generated at: `2026-12-30T14:51:29.785Z`

## Methodology

These are in-process microbenchmarks for the CEL frontend and public program API plus the `cel-go` reference implementation on the same machine. This package is measured through its **built output** in `dist`, the code published to consumers, rather than through its TypeScript sources: the test-time transform wraps every function in a name helper the shipped bundle does not carry, which understated evaluation throughput by roughly 1.8x. The benchmark script builds the package before running, so results always reflect the current sources. Core planning and evaluation reuse equivalent public programs and activations in both implementations. Diagnostic evaluation rows form a feature ladder from literals through activation lookup, dispatch, dynamic and protobuf attributes, indexing, and folds. Residual rows separately measure state-tracking partial evaluation, residual AST construction, and the combined round trip. Policy measurements use the same synchronized YAML sources and separately cover parsing, compilation and composition, optimized planning, and steady-state evaluation. Each policy program primes every prepared activation in round-robin order before policy evaluation samples begin. They are intended to provide a quick regression signal, not a universal cross-machine claim. Cross-runtime ratios are directional; changes in this package's own results over time are the primary regression signal.

### Reading these numbers

- **Ratios come from median per-operation latency**, not the mean. Eight samples are few enough that one garbage-collection or tier-up outlier moves a mean substantially while leaving the median intact.
- **`Spread`** is the coefficient of variation across a row's own samples. Rows above 10.0% are marked ⚠ and their ratios should not be read to two decimals.
- **Repeated runs of unmodified code differ by roughly 3% per row**, and occasionally more. Treat a change smaller than that as noise, and confirm any real change by re-running both sides.
- **Every scenario shares one process per implementation.** This makes call sites in the interpreter as polymorphic as they are in an application that uses many CEL features, which is deliberate: an optimization measured against a single expression in isolation can behave differently here, and this is the workload that decides.
- **The whole matrix moves together when the machine is busy.** Compare the `cel-go` columns across runs first; if they moved, the machine did, not the code.

- Runtime: `node v22.15.0`
- Go: `go1.26.2`
- cel-go: `codelab/v0.31.0-6-gef24047 (local working copy)`
- Platform: `darwin`
- Arch: `arm64`
- Samples per scenario: `8`
- Warmup samples per scenario: `2` (extended to `20000` operations or `300`ms, whichever comes first)
- Target sample duration: `15`ms (iteration count calibrated per scenario)

## Diagnostic operations

- `eval` measures value-only execution.
- `eval-details` measures the public details-returning path without state observers.
- `eval-state` enables expression-state observation.
- `partial-eval` evaluates with explicit unknown attribute patterns and state tracking.
- `residual` reuses captured state to isolate pruning, rendering, parsing, and checking.
- `residual-roundtrip` combines partial evaluation and residual construction.

## Slowest paths

The widest cel-go gaps, worst first. These are where optimization work pays off.

| Rank | Operation | Scenario | `@protoutil/cel` us/op | `cel-go` us/op | Slower by | Cost per op |
| ---: | --- | --- | ---: | ---: | ---: | ---: |
| 1 | `eval-details` | diagnostic / large map key missing | 18.84 | 0.0942 | 200.07x | +18.75 us |
| 2 | `eval` | diagnostic / large map key missing | 18.63 | 0.0941 | 197.97x | +18.53 us |
| 3 | `eval-state` | diagnostic / large map key missing | 19.03 | 0.314 | 60.61x | +18.72 us |
| 4 | `policy-eval` | nested_rule7 / valid / x=1 | 1.02 | 0.207 | 4.90x | +0.808 us |
| 5 | `policy-eval` | nested_rule7 / valid / x=2 | 1.14 | 0.242 | 4.72x | +0.900 us |
| 6 | `eval-details` | diagnostic / list index | 0.230 | 0.0496 | 4.63x | +0.180 us |
| 7 | `eval` | diagnostic / list index | 0.225 | 0.0497 | 4.54x | +0.176 us |
| 8 | `eval` | constant regex / compiled regex | 1.08 | 0.241 | 4.48x | +0.839 us |
| 9 | `unparse` | macro comprehension | 1.15 | 0.260 | 4.42x | +0.888 us |
| 10 | `eval-details` | diagnostic / protobuf field | 0.638 | 0.149 | 4.28x | +0.489 us |
| 11 | `eval` | diagnostic / protobuf field | 0.630 | 0.148 | 4.27x | +0.482 us |
| 12 | `policy-eval` | nested_rule7 / valid / x=4 | 0.494 | 0.120 | 4.12x | +0.374 us |
| 13 | `policy-eval` | nested_rule7 / valid / x=3 | 0.487 | 0.120 | 4.07x | +0.367 us |
| 14 | `eval` | protobuf field selection / baseline | 0.565 | 0.148 | 3.81x | +0.416 us |
| 15 | `eval` | protobuf field selection / optimized | 0.561 | 0.148 | 3.79x | +0.413 us |

## Summary by operation

Median cel-go-relative cost across every scenario in each operation, so a stage-level regression is
visible without reading the full matrix.

| Operation | Scenarios | Median slower by | Best scenario | Worst scenario |
| --- | ---: | ---: | --- | --- |
| `unparse` | 4 | 3.24x slower | protobuf field selection (1.38x slower) | macro comprehension (4.42x slower) |
| `eval` | 20 | 2.93x slower | diagnostic / literal (1.20x slower) | diagnostic / large map key missing (197.97x slower) |
| `eval-details` | 11 | 2.83x slower | diagnostic / literal (2.63x slower) | diagnostic / large map key missing (200.07x slower) |
| `policy-eval` | 13 | 2.77x slower | unnest / divisible by 2 / empty-set (2.39x slower) | nested_rule7 / valid / x=1 (4.90x slower) |
| `plan` | 9 | 1.75x slower | constant regex / compiled regex (1.10x faster) | macro comprehension / runtime cost (2.41x slower) |
| `check` | 4 | 1.70x slower | scalar arithmetic (1.45x slower) | macro comprehension (1.97x slower) |
| `policy-plan` | 3 | 1.61x slower | unnest (1.22x slower) | nested_rule7 (2.48x slower) |
| `partial-eval` | 3 | 1.41x slower | known branch pruning (1.03x slower) | macro pruning (1.75x slower) |
| `eval-state` | 11 | 1.33x slower | diagnostic / literal (1.31x faster) | diagnostic / large map key missing (60.61x slower) |
| `policy-compile` | 3 | 1.26x slower | nested_rule7 (1.08x faster) | unnest (1.64x slower) |
| `residual-roundtrip` | 3 | 1.07x faster | qualified attribute pruning (1.09x faster) | macro pruning (1.10x slower) |
| `residual` | 3 | 1.16x faster | qualified attribute pruning (1.23x faster) | macro pruning (1.05x slower) |
| `compile` | 4 | 1.48x faster | constant regex (1.94x faster) | macro comprehension (1.03x faster) |
| `policy-parse` | 3 | 1.69x faster | unnest (1.81x faster) | required_labels (1.65x faster) |
| `parse` | 4 | 3.29x faster | scalar arithmetic (4.24x faster) | macro comprehension (2.19x faster) |

## Results

| Operation | Scenario | Implementation | Iterations | Median us/op | Mean us/op | Std dev us/op | Spread | Relative | Notes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `check` | constant regex | `@protoutil/cel` | 3521 | 2.76 | 2.76 | 0.0356 | 1.3% | 1.87x slower | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | constant regex | `cel-go` | 9657 | 1.48 | 1.48 | 0.0269 | 1.8% | baseline | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | macro comprehension | `@protoutil/cel` | 527 | 17.66 | 17.72 | 0.341 | 1.9% | 1.97x slower | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | macro comprehension | `cel-go` | 1602 | 8.98 | 9.07 | 0.218 | 2.4% | baseline | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | protobuf field selection | `@protoutil/cel` | 1199 | 5.95 | 5.99 | 0.105 | 1.8% | 1.56x slower | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | protobuf field selection | `cel-go` | 3159 | 3.81 | 3.82 | 0.0575 | 1.5% | baseline | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | scalar arithmetic | `@protoutil/cel` | 501 | 6.27 | 6.26 | 0.314 | 5.0% | 1.45x slower | Reuses one parsed AST and public environment to isolate checker cost. |
| `check` | scalar arithmetic | `cel-go` | 2559 | 4.32 | 4.34 | 0.123 | 2.8% | baseline | Reuses one parsed AST and public environment to isolate checker cost. |
| `compile` | constant regex | `@protoutil/cel` | 2286 | 6.58 | 6.56 | 0.0879 | 1.3% | 1.94x faster | Runs parse plus check through one public environment. |
| `compile` | constant regex | `cel-go` | 1247 | 12.78 | 12.74 | 0.379 | 3.0% | baseline | Runs parse plus check through one public environment. |
| `compile` | macro comprehension | `@protoutil/cel` | 420 | 26.73 | 26.88 | 0.415 | 1.5% | 1.03x faster | Runs parse plus check through one public environment. |
| `compile` | macro comprehension | `cel-go` | 639 | 27.43 | 27.48 | 0.364 | 1.3% | baseline | Runs parse plus check through one public environment. |
| `compile` | protobuf field selection | `@protoutil/cel` | 1397 | 11.26 | 11.28 | 0.183 | 1.6% | 1.48x faster | Runs parse plus check through one public environment. |
| `compile` | protobuf field selection | `cel-go` | 877 | 16.62 | 16.57 | 0.418 | 2.5% | baseline | Runs parse plus check through one public environment. |
| `compile` | scalar arithmetic | `@protoutil/cel` | 1692 | 8.93 | 8.90 | 0.0881 | 1.0% | 1.49x faster | Runs parse plus check through one public environment. |
| `compile` | scalar arithmetic | `cel-go` | 1226 | 13.26 | 13.29 | 0.260 | 2.0% | baseline | Runs parse plus check through one public environment. |
| `eval-details` | diagnostic / binary call | `@protoutil/cel` | 98987 | 0.156 | 0.155 | 0.0016 | 1.0% | 3.15x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / binary call | `cel-go` | 298940 | 0.0494 | 0.0493 | 0.0005 | 0.9% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / dynamic map selection | `@protoutil/cel` | 59110 | 0.248 | 0.247 | 0.0026 | 1.1% | 2.74x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / dynamic map selection | `cel-go` | 180750 | 0.0905 | 0.0900 | 0.0012 | 1.3% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / fold early exit | `@protoutil/cel` | 799 | 18.49 | 18.51 | 0.258 | 1.4% | 2.79x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / fold early exit | `cel-go` | 2309 | 6.63 | 6.61 | 0.0976 | 1.5% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / fold full scan | `@protoutil/cel` | 444 | 34.34 | 34.50 | 0.325 | 0.9% | 2.83x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / fold full scan | `cel-go` | 1277 | 12.14 | 12.11 | 0.150 | 1.2% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / identifier | `@protoutil/cel` | 132984 | 0.112 | 0.112 | 0.0014 | 1.3% | 3.09x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / identifier | `cel-go` | 414042 | 0.0363 | 0.0363 | 0.0002 | 0.6% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / large map key found | `@protoutil/cel` | 60059 | 0.254 | 0.252 | 0.0035 | 1.4% | 2.65x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / large map key found | `cel-go` | 165323 | 0.0957 | 0.103 | 0.0145 | 14.1% ⚠ | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / large map key missing | `@protoutil/cel` | 787 | 18.84 | 18.90 | 0.247 | 1.3% | 200.07x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / large map key missing | `cel-go` | 182767 | 0.0942 | 0.0945 | 0.0010 | 1.1% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / list index | `@protoutil/cel` | 63102 | 0.230 | 0.230 | 0.0017 | 0.7% | 4.63x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / list index | `cel-go` | 308510 | 0.0496 | 0.0497 | 0.0005 | 1.0% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / literal | `@protoutil/cel` | 274903 | 0.0506 | 0.0506 | 0.0004 | 0.9% | 2.63x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / literal | `cel-go` | 752543 | 0.0193 | 0.0193 | 0.0002 | 0.8% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / member call | `@protoutil/cel` | 75982 | 0.198 | 0.198 | 0.0008 | 0.4% | 2.77x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / member call | `cel-go` | 223715 | 0.0714 | 0.0710 | 0.0011 | 1.6% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-details` | diagnostic / protobuf field | `@protoutil/cel` | 23346 | 0.638 | 0.637 | 0.0107 | 1.7% | 4.28x slower | Reuses one baseline program and activation while allocating public evaluation details. |
| `eval-details` | diagnostic / protobuf field | `cel-go` | 103503 | 0.149 | 0.149 | 0.0021 | 1.4% | baseline | Reuses one baseline program and activation while returning public evaluation details. |
| `eval-state` | diagnostic / binary call | `@protoutil/cel` | 30429 | 0.311 | 0.311 | 0.0044 | 1.4% | 1.25x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / binary call | `cel-go` | 46758 | 0.249 | 0.249 | 0.0077 | 3.1% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / dynamic map selection | `@protoutil/cel` | 23746 | 0.437 | 0.439 | 0.0073 | 1.7% | 1.30x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / dynamic map selection | `cel-go` | 42990 | 0.335 | 0.333 | 0.0089 | 2.7% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / fold early exit | `@protoutil/cel` | 238 | 31.73 | 31.54 | 0.656 | 2.1% | 2.56x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / fold early exit | `cel-go` | 1233 | 12.39 | 12.37 | 0.168 | 1.4% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / fold full scan | `@protoutil/cel` | 256 | 59.15 | 59.35 | 0.770 | 1.3% | 2.59x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / fold full scan | `cel-go` | 646 | 22.88 | 22.83 | 0.262 | 1.1% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / identifier | `@protoutil/cel` | 35604 | 0.214 | 0.214 | 0.0030 | 1.4% | 1.05x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / identifier | `cel-go` | 57131 | 0.203 | 0.204 | 0.0039 | 1.9% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / large map key found | `@protoutil/cel` | 26557 | 0.459 | 0.461 | 0.0056 | 1.2% | 1.33x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / large map key found | `cel-go` | 39474 | 0.345 | 0.345 | 0.0116 | 3.4% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / large map key missing | `@protoutil/cel` | 786 | 19.03 | 19.09 | 0.180 | 0.9% | 60.61x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / large map key missing | `cel-go` | 43251 | 0.314 | 0.310 | 0.0089 | 2.9% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / list index | `@protoutil/cel` | 26418 | 0.457 | 0.459 | 0.0146 | 3.2% | 1.70x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / list index | `cel-go` | 49253 | 0.268 | 0.266 | 0.0054 | 2.0% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / literal | `@protoutil/cel` | 22785 | 0.147 | 0.146 | 0.0054 | 3.7% | 1.31x faster | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / literal | `cel-go` | 55995 | 0.192 | 0.193 | 0.0051 | 2.6% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / member call | `@protoutil/cel` | 41858 | 0.357 | 0.357 | 0.0026 | 0.7% | 1.29x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / member call | `cel-go` | 48210 | 0.277 | 0.278 | 0.0050 | 1.8% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / protobuf field | `@protoutil/cel` | 10290 | 1.23 | 1.23 | 0.0202 | 1.6% | 2.42x slower | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval-state` | diagnostic / protobuf field | `cel-go` | 27126 | 0.507 | 0.506 | 0.0096 | 1.9% | baseline | Reuses one state-tracking program and activation to isolate observer overhead. |
| `eval` | constant regex / baseline | `@protoutil/cel` | 216 | 7.51 | 7.68 | 0.582 | 7.6% | 3.60x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | constant regex / baseline | `cel-go` | 7847 | 2.08 | 2.08 | 0.0270 | 1.3% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | constant regex / compiled regex | `@protoutil/cel` | 8820 | 1.08 | 1.07 | 0.0117 | 1.1% | 4.48x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | constant regex / compiled regex | `cel-go` | 64299 | 0.241 | 0.240 | 0.0028 | 1.2% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | diagnostic / binary call | `@protoutil/cel` | 102528 | 0.150 | 0.149 | 0.0010 | 0.6% | 3.04x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / binary call | `cel-go` | 296182 | 0.0493 | 0.0494 | 0.0005 | 1.0% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / dynamic map selection | `@protoutil/cel` | 10094 | 0.239 | 0.241 | 0.0087 | 3.6% | 2.65x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / dynamic map selection | `cel-go` | 180789 | 0.0902 | 0.0903 | 0.0009 | 1.0% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / fold early exit | `@protoutil/cel` | 509 | 18.28 | 18.18 | 0.220 | 1.2% | 2.75x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / fold early exit | `cel-go` | 2336 | 6.64 | 6.65 | 0.0587 | 0.9% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / fold full scan | `@protoutil/cel` | 371 | 34.35 | 34.32 | 0.349 | 1.0% | 2.84x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / fold full scan | `cel-go` | 1257 | 12.11 | 12.13 | 0.0816 | 0.7% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / identifier | `@protoutil/cel` | 45190 | 0.110 | 0.110 | 0.0023 | 2.1% | 3.06x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / identifier | `cel-go` | 412198 | 0.0358 | 0.0360 | 0.0003 | 1.0% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / large map key found | `@protoutil/cel` | 42961 | 0.247 | 0.247 | 0.0055 | 2.2% | 2.59x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / large map key found | `cel-go` | 157165 | 0.0951 | 0.0952 | 0.0010 | 1.0% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / large map key missing | `@protoutil/cel` | 700 | 18.63 | 18.68 | 0.198 | 1.1% | 197.97x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / large map key missing | `cel-go` | 181624 | 0.0941 | 0.0941 | 0.0017 | 1.8% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / list index | `@protoutil/cel` | 26124 | 0.225 | 0.226 | 0.0076 | 3.4% | 4.54x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / list index | `cel-go` | 296808 | 0.0497 | 0.0497 | 0.0005 | 0.9% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / literal | `@protoutil/cel` | 233677 | 0.0233 | 0.0233 | 0.0010 | 4.4% | 1.20x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / literal | `cel-go` | 784732 | 0.0194 | 0.0194 | 0.0002 | 0.8% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / member call | `@protoutil/cel` | 36340 | 0.194 | 0.194 | 0.0050 | 2.6% | 2.70x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / member call | `cel-go` | 220363 | 0.0718 | 0.0715 | 0.0010 | 1.4% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / protobuf field | `@protoutil/cel` | 11472 | 0.630 | 0.631 | 0.0117 | 1.8% | 4.27x slower | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | diagnostic / protobuf field | `cel-go` | 100916 | 0.148 | 0.148 | 0.0009 | 0.6% | baseline | Reuses one baseline program and activation to expose incremental runtime feature cost. |
| `eval` | macro comprehension / baseline | `@protoutil/cel` | 142 | 17.17 | 17.23 | 0.176 | 1.0% | 2.59x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | macro comprehension / baseline | `cel-go` | 2327 | 6.62 | 6.59 | 0.0985 | 1.5% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | macro comprehension / optimized | `@protoutil/cel` | 656 | 16.93 | 16.95 | 0.166 | 1.0% | 2.58x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | macro comprehension / optimized | `cel-go` | 2286 | 6.56 | 6.59 | 0.111 | 1.7% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | macro comprehension / runtime cost | `@protoutil/cel` | 33 | 99.14 | 99.62 | 3.06 | 3.1% | 3.06x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | macro comprehension / runtime cost | `cel-go` | 454 | 32.43 | 32.48 | 0.612 | 1.9% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | protobuf field selection / baseline | `@protoutil/cel` | 5106 | 0.565 | 0.568 | 0.0189 | 3.3% | 3.81x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | protobuf field selection / baseline | `cel-go` | 95919 | 0.148 | 0.149 | 0.0026 | 1.8% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | protobuf field selection / optimized | `@protoutil/cel` | 27021 | 0.561 | 0.563 | 0.0068 | 1.2% | 3.79x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | protobuf field selection / optimized | `cel-go` | 100339 | 0.148 | 0.148 | 0.0011 | 0.7% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | scalar arithmetic / baseline | `@protoutil/cel` | 17283 | 0.131 | 0.133 | 0.0073 | 5.5% | 2.62x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | scalar arithmetic / baseline | `cel-go` | 311709 | 0.0501 | 0.0501 | 0.0003 | 0.6% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `eval` | scalar arithmetic / optimized | `@protoutil/cel` | 113844 | 0.129 | 0.130 | 0.0035 | 2.6% | 2.58x slower | Reuses one public program and activation to isolate steady-state evaluation. |
| `eval` | scalar arithmetic / optimized | `cel-go` | 297444 | 0.0501 | 0.0501 | 0.0004 | 0.8% | baseline | Reuses one planned program and activation to isolate steady-state evaluation. |
| `parse` | constant regex | `@protoutil/cel` | 2135 | 3.09 | 3.09 | 0.0336 | 1.1% | 3.49x faster | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | constant regex | `cel-go` | 1455 | 10.78 | 10.83 | 0.282 | 2.6% | baseline | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | macro comprehension | `@protoutil/cel` | 679 | 7.81 | 7.81 | 0.153 | 2.0% | 2.19x faster | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | macro comprehension | `cel-go` | 903 | 17.15 | 17.23 | 0.405 | 2.4% | baseline | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | protobuf field selection | `@protoutil/cel` | 1654 | 3.95 | 3.99 | 0.0717 | 1.8% | 3.09x faster | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | protobuf field selection | `cel-go` | 1308 | 12.23 | 12.23 | 0.214 | 1.7% | baseline | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | scalar arithmetic | `@protoutil/cel` | 237 | 1.85 | 1.89 | 0.130 | 6.9% | 4.24x faster | Reuses one public environment to isolate steady-state parse throughput. |
| `parse` | scalar arithmetic | `cel-go` | 1463 | 7.82 | 7.84 | 0.164 | 2.1% | baseline | Reuses one public environment to isolate steady-state parse throughput. |
| `partial-eval` | known branch pruning | `@protoutil/cel` | 3682 | 1.12 | 1.12 | 0.0280 | 2.5% | 1.03x slower | Reuses one state-tracking partial program and inferred unknown activation. |
| `partial-eval` | known branch pruning | `cel-go` | 11408 | 1.09 | 1.08 | 0.0149 | 1.4% | baseline | Reuses one state-tracking partial program and inferred unknown activation. |
| `partial-eval` | macro pruning | `@protoutil/cel` | 863 | 5.57 | 5.65 | 0.170 | 3.0% | 1.75x slower | Reuses one state-tracking partial program and inferred unknown activation. |
| `partial-eval` | macro pruning | `cel-go` | 4224 | 3.18 | 3.18 | 0.0518 | 1.6% | baseline | Reuses one state-tracking partial program and inferred unknown activation. |
| `partial-eval` | qualified attribute pruning | `@protoutil/cel` | 3158 | 1.85 | 1.86 | 0.0247 | 1.3% | 1.41x slower | Reuses one state-tracking partial program and inferred unknown activation. |
| `partial-eval` | qualified attribute pruning | `cel-go` | 10034 | 1.31 | 1.31 | 0.0235 | 1.8% | baseline | Reuses one state-tracking partial program and inferred unknown activation. |
| `plan` | constant regex / baseline | `@protoutil/cel` | 7517 | 0.983 | 0.995 | 0.0352 | 3.5% | 1.75x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | constant regex / baseline | `cel-go` | 15219 | 0.561 | 0.561 | 0.0226 | 4.0% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | constant regex / compiled regex | `@protoutil/cel` | 2556 | 2.73 | 2.73 | 0.0327 | 1.2% | 1.10x faster | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | constant regex / compiled regex | `cel-go` | 4851 | 3.01 | 3.03 | 0.0559 | 1.8% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | macro comprehension / baseline | `@protoutil/cel` | 1827 | 2.14 | 2.12 | 0.0808 | 3.8% | 1.46x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | macro comprehension / baseline | `cel-go` | 12332 | 1.46 | 1.46 | 0.0371 | 2.5% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | macro comprehension / optimized | `@protoutil/cel` | 3480 | 3.29 | 3.28 | 0.0749 | 2.3% | 1.90x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | macro comprehension / optimized | `cel-go` | 9053 | 1.74 | 1.73 | 0.0344 | 2.0% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | macro comprehension / runtime cost | `@protoutil/cel` | 1277 | 5.37 | 5.51 | 0.469 | 8.5% | 2.41x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | macro comprehension / runtime cost | `cel-go` | 6644 | 2.23 | 2.20 | 0.0633 | 2.9% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | protobuf field selection / baseline | `@protoutil/cel` | 3313 | 1.36 | 1.35 | 0.0303 | 2.2% | 1.34x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | protobuf field selection / baseline | `cel-go` | 13111 | 1.01 | 1.02 | 0.0382 | 3.8% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | protobuf field selection / optimized | `@protoutil/cel` | 5966 | 1.97 | 1.97 | 0.0478 | 2.4% | 1.78x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | protobuf field selection / optimized | `cel-go` | 12717 | 1.11 | 1.10 | 0.0234 | 2.1% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | scalar arithmetic / baseline | `@protoutil/cel` | 12 | 0.696 | 0.704 | 0.0192 | 2.7% | 1.37x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | scalar arithmetic / baseline | `cel-go` | 26016 | 0.508 | 0.503 | 0.0170 | 3.4% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `plan` | scalar arithmetic / optimized | `@protoutil/cel` | 4145 | 1.19 | 1.19 | 0.0396 | 3.3% | 1.89x slower | Reuses one checked AST and environment to isolate public program planning cost. |
| `plan` | scalar arithmetic / optimized | `cel-go` | 25826 | 0.631 | 0.633 | 0.0207 | 3.3% | baseline | Reuses one checked AST and environment to isolate program planning cost. |
| `policy-compile` | nested_rule7 | `@protoutil/cel` | 57 | 214.76 | 215.48 | 4.47 | 2.1% | 1.08x faster | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-compile` | nested_rule7 | `cel-go` | 56 | 231.11 | 233.10 | 6.62 | 2.8% | baseline | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-compile` | required_labels | `@protoutil/cel` | 9 | 1,297.07 | 1,299.86 | 35.56 | 2.7% | 1.26x slower | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-compile` | required_labels | `cel-go` | 15 | 1,032.47 | 1,035.78 | 41.45 | 4.0% | baseline | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-compile` | unnest | `@protoutil/cel` | 4 | 1,464.06 | 1,512.58 | 162.09 | 10.7% ⚠ | 1.64x slower | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-compile` | unnest | `cel-go` | 15 | 893.91 | 888.99 | 20.45 | 2.3% | baseline | Reuses one parsed policy and configured environment to isolate policy compilation. |
| `policy-eval` | nested_rule7 / valid / x=1 | `@protoutil/cel` | 13968 | 1.02 | 1.02 | 0.0089 | 0.9% | 4.90x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=1 | `cel-go` | 71303 | 0.207 | 0.208 | 0.0019 | 0.9% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=2 | `@protoutil/cel` | 12757 | 1.14 | 1.14 | 0.0116 | 1.0% | 4.72x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=2 | `cel-go` | 60985 | 0.242 | 0.243 | 0.0054 | 2.2% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=3 | `@protoutil/cel` | 30376 | 0.487 | 0.488 | 0.0069 | 1.4% | 4.07x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=3 | `cel-go` | 129441 | 0.120 | 0.120 | 0.0021 | 1.8% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=4 | `@protoutil/cel` | 30449 | 0.494 | 0.492 | 0.0078 | 1.6% | 4.12x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | nested_rule7 / valid / x=4 | `cel-go` | 132542 | 0.120 | 0.120 | 0.0014 | 1.2% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / invalid / env | `@protoutil/cel` | 1940 | 8.24 | 8.17 | 0.164 | 2.0% | 2.86x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / invalid / env | `cel-go` | 4910 | 2.88 | 2.88 | 0.0599 | 2.1% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / missing / env | `@protoutil/cel` | 3573 | 4.21 | 4.20 | 0.0579 | 1.4% | 2.64x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / missing / env | `cel-go` | 9647 | 1.60 | 1.59 | 0.0305 | 1.9% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / missing / experiment | `@protoutil/cel` | 3656 | 4.18 | 4.20 | 0.0785 | 1.9% | 2.63x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / missing / experiment | `cel-go` | 8312 | 1.59 | 1.59 | 0.0227 | 1.4% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / valid / matching | `@protoutil/cel` | 2297 | 6.50 | 6.50 | 0.0771 | 1.2% | 2.81x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | required_labels / valid / matching | `cel-go` | 5669 | 2.32 | 2.33 | 0.0523 | 2.2% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / empty-set | `@protoutil/cel` | 2274 | 6.81 | 6.80 | 0.0553 | 0.8% | 2.39x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / empty-set | `cel-go` | 5014 | 2.85 | 2.87 | 0.0527 | 1.8% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / false | `@protoutil/cel` | 1189 | 12.00 | 12.05 | 0.149 | 1.2% | 2.76x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / false | `cel-go` | 3705 | 4.35 | 4.38 | 0.0979 | 2.2% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / true | `@protoutil/cel` | 3735 | 3.76 | 3.77 | 0.0734 | 1.9% | 2.77x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 2 / true | `cel-go` | 12084 | 1.36 | 1.37 | 0.0324 | 2.4% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 4 / true | `@protoutil/cel` | 2509 | 6.15 | 6.14 | 0.0571 | 0.9% | 2.61x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / divisible by 4 / true | `cel-go` | 3711 | 2.36 | 2.36 | 0.0559 | 2.4% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / power of 6 / true | `@protoutil/cel` | 1723 | 9.10 | 9.16 | 0.120 | 1.3% | 2.53x slower | Reuses one optimized policy program and prepared activation. |
| `policy-eval` | unnest / power of 6 / true | `cel-go` | 4086 | 3.59 | 3.61 | 0.0452 | 1.3% | baseline | Reuses one optimized policy program and prepared activation. |
| `policy-parse` | nested_rule7 | `@protoutil/cel` | 550 | 20.19 | 20.18 | 0.162 | 0.8% | 1.69x faster | Parses the synchronized upstream YAML policy source. |
| `policy-parse` | nested_rule7 | `cel-go` | 429 | 34.08 | 34.13 | 0.513 | 1.5% | baseline | Parses the synchronized upstream YAML policy source. |
| `policy-parse` | required_labels | `@protoutil/cel` | 250 | 23.91 | 23.97 | 0.988 | 4.1% | 1.65x faster | Parses the synchronized upstream YAML policy source. |
| `policy-parse` | required_labels | `cel-go` | 367 | 39.38 | 39.29 | 1.12 | 2.8% | baseline | Parses the synchronized upstream YAML policy source. |
| `policy-parse` | unnest | `@protoutil/cel` | 137 | 19.44 | 19.42 | 0.683 | 3.5% | 1.81x faster | Parses the synchronized upstream YAML policy source. |
| `policy-parse` | unnest | `cel-go` | 444 | 35.18 | 35.54 | 1.05 | 2.9% | baseline | Parses the synchronized upstream YAML policy source. |
| `policy-plan` | nested_rule7 | `@protoutil/cel` | 1312 | 9.83 | 9.81 | 0.215 | 2.2% | 2.48x slower | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `policy-plan` | nested_rule7 | `cel-go` | 3386 | 3.96 | 4.00 | 0.106 | 2.7% | baseline | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `policy-plan` | required_labels | `@protoutil/cel` | 321 | 26.52 | 26.67 | 0.703 | 2.6% | 1.61x slower | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `policy-plan` | required_labels | `cel-go` | 698 | 16.50 | 16.73 | 1.03 | 6.2% | baseline | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `policy-plan` | unnest | `@protoutil/cel` | 144 | 34.15 | 34.00 | 1.07 | 3.1% | 1.22x slower | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `policy-plan` | unnest | `cel-go` | 432 | 27.89 | 28.37 | 1.13 | 4.0% | baseline | Reuses one compiled policy AST and environment to isolate optimized planning. |
| `residual-roundtrip` | known branch pruning | `@protoutil/cel` | 1060 | 14.40 | 14.44 | 0.303 | 2.1% | 1.07x faster | Measures partial evaluation followed by residual AST construction. |
| `residual-roundtrip` | known branch pruning | `cel-go` | 760 | 15.40 | 15.38 | 0.285 | 1.9% | baseline | Measures partial evaluation followed by residual AST construction. |
| `residual-roundtrip` | macro pruning | `@protoutil/cel` | 310 | 41.20 | 41.44 | 0.824 | 2.0% | 1.10x slower | Measures partial evaluation followed by residual AST construction. |
| `residual-roundtrip` | macro pruning | `cel-go` | 424 | 37.58 | 37.64 | 1.06 | 2.8% | baseline | Measures partial evaluation followed by residual AST construction. |
| `residual-roundtrip` | qualified attribute pruning | `@protoutil/cel` | 784 | 20.93 | 21.02 | 0.376 | 1.8% | 1.09x faster | Measures partial evaluation followed by residual AST construction. |
| `residual-roundtrip` | qualified attribute pruning | `cel-go` | 596 | 22.88 | 22.77 | 0.522 | 2.3% | baseline | Measures partial evaluation followed by residual AST construction. |
| `residual` | known branch pruning | `@protoutil/cel` | 712 | 12.19 | 12.21 | 0.250 | 2.0% | 1.16x faster | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `residual` | known branch pruning | `cel-go` | 1143 | 14.17 | 14.15 | 0.321 | 2.3% | baseline | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `residual` | macro pruning | `@protoutil/cel` | 267 | 34.07 | 34.09 | 0.494 | 1.4% | 1.05x slower | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `residual` | macro pruning | `cel-go` | 411 | 32.38 | 32.44 | 0.566 | 1.7% | baseline | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `residual` | qualified attribute pruning | `@protoutil/cel` | 553 | 17.18 | 17.16 | 0.334 | 1.9% | 1.23x faster | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `residual` | qualified attribute pruning | `cel-go` | 625 | 21.14 | 21.10 | 0.691 | 3.3% | baseline | Reuses one evaluated state to isolate prune, render, parse, and re-check cost. |
| `unparse` | constant regex | `@protoutil/cel` | 9129 | 0.852 | 0.852 | 0.0162 | 1.9% | 3.11x slower | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | constant regex | `cel-go` | 60639 | 0.274 | 0.274 | 0.0034 | 1.2% | baseline | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | macro comprehension | `@protoutil/cel` | 5532 | 1.15 | 1.15 | 0.0269 | 2.3% | 4.42x slower | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | macro comprehension | `cel-go` | 59084 | 0.260 | 0.260 | 0.0019 | 0.7% | baseline | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | protobuf field selection | `@protoutil/cel` | 9781 | 0.914 | 0.915 | 0.0179 | 2.0% | 1.38x slower | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | protobuf field selection | `cel-go` | 22801 | 0.660 | 0.660 | 0.0071 | 1.1% | baseline | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | scalar arithmetic | `@protoutil/cel` | 5460 | 0.501 | 0.509 | 0.0178 | 3.5% | 3.38x slower | Reuses one parsed AST to isolate unparser cost. |
| `unparse` | scalar arithmetic | `cel-go` | 108376 | 0.148 | 0.148 | 0.0019 | 1.3% | baseline | Reuses one parsed AST to isolate unparser cost. |
