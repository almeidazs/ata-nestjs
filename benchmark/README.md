# Benchmarks

NestJS request validation and response projection comparisons, plus ata-nestjs error-policy measurements. Each report states its workload and validation settings.

| Contender         | Setup                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| `ata-nestjs`      | `AtaDTO` classes + `AtaGlobalPipe`                                       |
| `class-validator` | decorated DTOs + `ValidationPipe({ whitelist: true, transform: true })`, the setup in Nest's docs |
| `nestjs-zod`      | `createZodDto` classes + `ZodValidationPipe`, zod 4                      |
| `no validation`   | the same app with a pipe that returns its input: the floor               |

## Run

```bash
bun run bench          # pipe cost per call      -> results/pipes.md
bun run bench:http     # requests per second     -> results/http.md
bun run bench:returns  # @Returns serialization  -> results/returns.md
bun run bench:errors   # error policies          -> results/errors.md

bun run bench:bun          # the same on Bun     -> results/pipes.bun.md
bun run bench:http:bun     #                     -> results/http.bun.md
bun run bench:returns:bun  #                     -> results/returns.bun.md
bun run bench:errors:bun   #                     -> results/errors.bun.md
bun run bench:verify   # parity check only
```

Pipe, response and error-policy benchmarks read `BENCH_ROUNDS` (default 3), `BENCH_SAMPLES` (10), `BENCH_SAMPLE_MS` (200) and `BENCH_WARMUP_MS` (500). HTTP reads `BENCH_ROUNDS` (3), `BENCH_DURATION` (seconds, default 4), `BENCH_WARMUP` (seconds, default 1) and `BENCH_CONNECTIONS` (50). Settings are validated before the run; each report records its sampling settings. Warmup accepts zero; other settings require positive integers.

The public comparison runs against the built package (`dist/`) on Node.js or Bun. Both runtimes use the same compiled benchmark, but write separate reports: `*.md` for Node.js and `*.bun.md` for Bun. Compare contenders within a runtime's report and keep that runtime attached to any quoted result. Checked-in reports describe the build and settings recorded in them; after source changes, they remain historical measurements until regenerated.

### Lower-impact runs

On Linux, use a permitted CPU number for `BENCH_CPU`, lower the process priority, and run each command to completion before starting the next. Affinity and priority also apply to benchmark child processes. Build once before running the compiled benchmarks:

```bash
export BENCH_CPU=15 # example CPU; replace with one available to your process
export BENCH_ROUNDS=3 BENCH_SAMPLES=5 BENCH_SAMPLE_MS=50 BENCH_WARMUP_MS=150

nice -n 15 taskset -c "$BENCH_CPU" bun run bench:build
nice -n 15 taskset -c "$BENCH_CPU" node benchmark/.out/pipes.js
nice -n 15 taskset -c "$BENCH_CPU" node benchmark/.out/returns.js
nice -n 15 taskset -c "$BENCH_CPU" node benchmark/.out/errors.js
nice -n 15 taskset -c "$BENCH_CPU" env BENCH_DURATION=1 BENCH_WARMUP=1 BENCH_CONNECTIONS=5 node benchmark/.out/http.js

nice -n 15 taskset -c "$BENCH_CPU" bun benchmark/.out/pipes.js
nice -n 15 taskset -c "$BENCH_CPU" bun benchmark/.out/returns.js
nice -n 15 taskset -c "$BENCH_CPU" bun benchmark/.out/errors.js
nice -n 15 taskset -c "$BENCH_CPU" env BENCH_DURATION=1 BENCH_WARMUP=1 BENCH_CONNECTIONS=5 bun benchmark/.out/http.js
```

These shorter runs reduce CPU time and concurrency. They also make small differences harder to distinguish from noise. Use the same settings for comparisons and longer samples when a conclusion depends on a small gap. Pinning HTTP to one CPU puts the server and autocannon on that same CPU: they compete for time, so the resulting RPS describes this constrained setup.

The current refresh also used `NODE_OPTIONS=--max-old-space-size=256` for Node processes and `UV_THREADPOOL_SIZE=1`. The Node option limits the old-generation V8 heap, not total process memory, and does not set Bun's heap policy. Keep runtime and memory settings consistent when comparing runs.

## Scenarios

Defined once in [`shared/scenarios.ts`](./shared/scenarios.ts) with the input and the expected output:

| Scenario       | Request                                    | Work                                                                    |
| -------------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| `create-user`  | `POST /users`                              | 5 fields: length, email format, integer range, enum, optional boolean; strip an unknown key |
| `create-order` | `POST /orders`                             | nested customer (uuid, email) + 20 line items (pattern, ranges); strip an unknown key |
| `list-users`   | `GET /users?page=2&limit=20&sort=name&tags=admin` | coerce two integers, enum, wrap a single `tags` into an array    |
| `find-user`    | `GET /users/:id`                           | uuid format                                                             |
| `invalid-user` | `POST /users`                              | 4 errors, 400 response                                                  |

## Fairness

- **Verified output.** Pipe and HTTP runs start with [`verify.ts`](./verify.ts): each contender must return the expected value for valid input and reject invalid input, through its pipe and over HTTP. Response and error-policy runs verify their own output contracts before timing.
- **Same app.** One controller for all contenders ([`shared/app.ts`](./shared/app.ts)), with Nest's own `@Body()`, `@Query()` and `@Param()`, the contender's DTO as the parameter type and its pipe registered globally. Handlers echo the validated value.
- **Each library as documented**, with options only where needed for equal work: ata-nestjs strips unknown query keys (it rejects them by default), the others strip by default or with `whitelist`.
- **Isolation.** Each pipe or response measurement runs in its own process under the selected runtime, so JIT state and GC pressure never leak between contenders. Each HTTP contender runs in its own server process. Run benchmark commands serially to avoid interference between reports.
- **Order.** The full matrix repeats in rotated order (`BENCH_ROUNDS`) and the reports take the median, so no contender always runs first or last.

## Responses

[`returns.ts`](./returns.ts) measures `@Returns` against the serializers people pair with Nest: class-transformer (`plainToInstance` with `excludeExtraneousValues`, then `instanceToPlain`) and nestjs-zod (`schema.parse`, as `ZodSerializerInterceptor` does). The input is an entity class with internal fields at the root, in a nested object and in every array item; outputs are verified equal before measuring, and every contender runs through the same rxjs `map` an interceptor uses. ata-nestjs runs in production mode (strip only); zod also validates while it strips.

The response benchmark measures the interceptor's production serialization path. Its parity check compares JSON-roundtripped outputs before timing; JSON encoding and decoding are outside the timed operation. It does not measure `@Returns(schema, { validate: true })`, the default validation outside production, or a full HTTP JSON response. Validation checks a JSON-roundtripped copy of the response and has a different cost. Equal output here does not imply equal validation work.

## Reading the results

- **Pipe** (`results/pipes.md`, `results/pipes.bun.md`): nanoseconds per `pipe.transform(input, metadata)`, awaited, as Nest calls it. Building the input and awaiting is the `no validation` row; it is included in every row. Warmup precedes timed samples, so this measures repeated requests rather than cold compilation.
- **Responses** (`results/returns.md`, `results/returns.bun.md`): nanoseconds per serialization, including entity construction and the rxjs pipeline. Interceptor setup and schema compilation happen before the timed samples.
- **HTTP** (`results/http.md`, `results/http.bun.md`): requests per second, p50 and p99 latency after server startup and warmup. Nest, the HTTP adapter and the load generator contribute to the result. Differences within the `range` column (slowest to fastest round) do not establish a performance improvement.
- **Error policies** (`results/errors.md`, `results/errors.bun.md`): repeated rejected calls under `all`, `first` and `none`. These policies return different amounts of detail, so the rows do not represent equal reporting work.
- autocannon runs on the same machine as the server. Compare contenders within one report, not absolute numbers across machines. CPU affinity, connection count, background load and shared load-generator CPU time affect RPS; a faster isolated validation operation does not promise a corresponding HTTP throughput gain.

### Local performance diagnostics

[`results/quick-wins.json`](./results/quick-wins.json) compares the recorded baseline commit with modified source transpiled with SWC on Node.js. It records paired timing samples, sampled V8 allocation estimates and garbage-collection checks. It is a local before/after diagnostic, separate from the built-package library comparisons above, and contains no HTTP load test. Its ratios must not be quoted as Node/Bun library comparison or HTTP RPS improvements.

The diagnostic includes different kinds of work. `compile-*` measures runner or copier construction, and `report-100-shared-schema-rows` measures bootstrap reporting with a shared schema. These improvements reduce compilation, allocations or repeated engine probes; they are not per-request speedups. Request and response cases measure repeated operations after warmup. Sampled allocation estimates show trends rather than exact bytes allocated by every call, and timing ranges overlap for some small changes.

| Source diagnostic | Before | After | Scope |
| --- | ---: | ---: | --- |
| `first`, 64 failing fields | 14.2 µs | 4.5 µs | Warm rejection with the same one-error response |
| Runner compilation with a large shared registry | 915 µs | 13.8 µs | Construction; avoids serializing the registry for an unused defaults check |
| String-field runner compilation | 6.4 µs | 2.6 µs | Construction; missing-field validator is deferred |
| Reporter, 100 rows sharing one schema | 3.07 ms | 0.46 ms | Bootstrap collection; one engine probe per schema |
| `first`, sampled allocation per 64-field rejection | 14,343 bytes | 1,293 bytes | V8 allocation estimate; not retained heap size |

The global-pipe diagnostic also records a tradeoff: first-instance validation rose from 57 ns to 83 ns (+26 ns) after the changes, while unused pipes became collectible even when their schemas and DTOs remain reachable. The cache ownership change fixes that retention; the combined before/after timing does not isolate a universal cache-lookup cost or latency gain.

## Error policies

[`errors.ts`](./errors.ts) measures a flat object with 64 failing numeric fields and an array of 64 objects with two failing fields each. The flat object exercises the specialized `first` collector; the nested array exercises its fallback. Before timing, each policy must reject the input, `first` must match the first error from `all`, and `none` must return an empty error list. An untimed public-API probe also checks that the compatible collector avoids reading a later failing property.

For `errors: 'first'`, a specialized detailed-error collector can stop once the first compatible error is found after the normal validator rejects. It is limited to schemas whose declaration order matches the collector's error order. References, unions and other composition, configured custom formats or schema registries, incompatible keyword order, and arrays with multiple item error sites keep the existing collector. Unsupported cases and blocked code generation also fall back. The first rejection lazily emits the specialized collector, shared by schema identity, so that first failure can cost more than the warmed rejection samples show.

These reports measure the current built package's policies. They do not compare the previous implementation with the current implementation, and they do not measure allocation bytes. The separate `quick-wins.json` source diagnostic records that earlier before/after experiment.

## Layout

```
benchmark/
├── contenders/        one file per library + the no-validation baseline
├── shared/
│   ├── app.ts         the Nest app every contender runs in
│   ├── contender.ts   Contender interface and ArgumentMetadata per scenario
│   ├── env.ts         machine and package versions for the reports
│   ├── scenarios.ts   inputs and expected outputs
│   ├── stats.ts       median and the time-boxed sampler
│   └── table.ts       Markdown tables
├── pipes.ts           pipe benchmark
├── http.ts            HTTP benchmark (autocannon)
├── returns.ts         @Returns benchmark
├── errors.ts          detailed error policies and fallback benchmark
├── server.ts          server process for http.ts
├── verify.ts          parity check
└── results/           recorded comparison reports and local quick-wins diagnostics
```

## Adding a contender

Create `contenders/<name>.ts` exporting a `Contender` (a pipe factory and a DTO class per scenario), add it to `CONTENDERS` in `contenders/index.ts`, and run `bun run bench:verify` until it does the same work as the others.
