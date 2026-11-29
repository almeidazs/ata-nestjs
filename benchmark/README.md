# Benchmarks

ata-nestjs against the validation setups NestJS apps actually use, doing the same work on the same inputs.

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

bun run bench:bun          # the same on Bun     -> results/pipes.bun.md
bun run bench:http:bun     #                     -> results/http.bun.md
bun run bench:returns:bun  #                     -> results/returns.bun.md
bun run bench:verify   # parity check only
```

`bench:http` reads `BENCH_DURATION` (seconds, default 4), `BENCH_WARMUP` (1), `BENCH_CONNECTIONS` (50) and `BENCH_ROUNDS` (3); `bench` reads `BENCH_ROUNDS` (3).

Everything runs against the built package (`dist/`), not the sources, on Node.js or Bun: the same compiled benchmark, so the two reports compare directly. The README quotes Bun.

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

- **Same work.** Every run starts with [`verify.ts`](./verify.ts): each contender must return the expected value for valid input and reject invalid input, through its pipe and over HTTP. A run where contenders disagree fails before measuring.
- **Same app.** One controller for all contenders ([`shared/app.ts`](./shared/app.ts)), with Nest's own `@Body()`, `@Query()` and `@Param()`, the contender's DTO as the parameter type and its pipe registered globally. Handlers echo the validated value.
- **Each library as documented**, with options only where needed for equal work: ata-nestjs strips unknown query keys (it rejects them by default), the others strip by default or with `whitelist`.
- **Isolation.** Each pipe measurement runs in its own Node process, so JIT state and GC pressure never leak between contenders. Each HTTP contender runs in its own server process.
- **Order.** The full matrix repeats in rotated order (`BENCH_ROUNDS`) and the reports take the median, so no contender always runs first or last.

## Responses

[`returns.ts`](./returns.ts) measures `@Returns` against the serializers people pair with Nest: class-transformer (`plainToInstance` with `excludeExtraneousValues`, then `instanceToPlain`) and nestjs-zod (`schema.parse`, as `ZodSerializerInterceptor` does). The input is an entity class with internal fields at the root, in a nested object and in every array item; outputs are verified equal before measuring, and every contender runs through the same rxjs `map` an interceptor uses. ata-nestjs runs in production mode (strip only); zod also validates while it strips.

## Reading the results

- **Pipe** (`results/pipes.md`): nanoseconds per `pipe.transform(input, metadata)`, awaited, as Nest calls it. Building the input and awaiting is the `no validation` row; it is included in every row.
- **HTTP** (`results/http.md`): requests per second, p50 and p99 latency. Express and Nest cost tens of microseconds per request, so on small payloads every fast validator lands near `no validation`, and differences inside the `range` column (slowest to fastest round) are noise. The gaps that survive are the ones validation causes: large payloads and 400s.
- autocannon runs on the same machine as the server. Compare contenders within one report, not absolute numbers across machines.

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
├── server.ts          server process for http.ts
├── verify.ts          parity check
└── results/           latest reports
```

## Adding a contender

Create `contenders/<name>.ts` exporting a `Contender` (a pipe factory and a DTO class per scenario), add it to `CONTENDERS` in `contenders/index.ts`, and run `bun run bench:verify` until it does the same work as the others.
