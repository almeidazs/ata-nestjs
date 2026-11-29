# Error-policy benchmark

Built-package public `AtaPipe.transform(input, metadata)` on Node.js v24.22.3. Median of 3 rotated rounds × 5 samples; 50 ms per sample and 150 ms warmup. Each measurement uses a separate process through process.execPath.

Invalid plain-object inputs are prebuilt and reused; input allocation is excluded. Every policy uses body validation with coerce=false, additional=allow and arrayFromSingle=false. Exception construction and throwing are included. Rejection, all error counts, exact first-error parity and empty none-errors are verified before measurement. An untimed public getter probe also verifies that first can stop detailed collection before a later field.

These policies have different contracts: all returns every detail, first returns one detail, and none omits details. First has a bounded supported schema grammar and preserves schema-order behavior through fallback. Its one-time lazy first-rejection compilation is completed before warmup and excluded from these warm results. The round range is the minimum–maximum round median, not a confidence interval.

- Measured at (UTC): 2026-11-29T19:04:41.393Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0

### 64 present fields failing minimum

Eligible for bounded first-error collection; all fields are present.

| Policy | Returned errors | Median ns/op | Round range ns/op | ops/s |
| --- | ---: | ---: | ---: | ---: |
| all | 64 | 16,066 | 15,965–16,220 | 62,243 |
| first | 1 | 3,587 | 2,779–9,327 | 278,770 |
| none | 0 | 2,085 | 2,010–2,107 | 479,653 |

### 64 nested rows, two failures per row

First-error collection falls back to the full collector: array items have multiple error schema paths.

| Policy | Returned errors | Median ns/op | Round range ns/op | ops/s |
| --- | ---: | ---: | ---: | ---: |
| all | 128 | 46,260 | 45,572–63,058 | 21,617 |
| first | 1 | 44,389 | 42,714–59,000 | 22,528 |
| none | 0 | 2,033 | 2,009–3,351 | 491,799 |
