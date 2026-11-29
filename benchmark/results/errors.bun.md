# Error-policy benchmark

Built-package public `AtaPipe.transform(input, metadata)` on Bun 1.4.4. Median of 3 rotated rounds × 5 samples; 50 ms per sample and 150 ms warmup. Each measurement uses a separate process through process.execPath.

Invalid plain-object inputs are prebuilt and reused; input allocation is excluded. Every policy uses body validation with coerce=false, additional=allow and arrayFromSingle=false. Exception construction and throwing are included. Rejection, all error counts, exact first-error parity and empty none-errors are verified before measurement. An untimed public getter probe also verifies that first can stop detailed collection before a later field.

These policies have different contracts: all returns every detail, first returns one detail, and none omits details. First has a bounded supported schema grammar and preserves schema-order behavior through fallback. Its one-time lazy first-rejection compilation is completed before warmup and excluded from these warm results. The round range is the minimum–maximum round median, not a confidence interval.

- Measured at (UTC): 2026-11-29T19:04:54.655Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0

### 64 present fields failing minimum

Eligible for bounded first-error collection; all fields are present.

| Policy | Returned errors | Median ns/op | Round range ns/op | ops/s |
| --- | ---: | ---: | ---: | ---: |
| all | 64 | 19,094 | 17,772–58,937 | 52,373 |
| first | 1 | 2,539 | 2,167–2,634 | 393,823 |
| none | 0 | 679 | 607–740 | 1,473,126 |

### 64 nested rows, two failures per row

First-error collection falls back to the full collector: array items have multiple error schema paths.

| Policy | Returned errors | Median ns/op | Round range ns/op | ops/s |
| --- | ---: | ---: | ---: | ---: |
| all | 128 | 73,588 | 68,079–74,041 | 13,589 |
| first | 1 | 56,281 | 51,363–88,609 | 17,768 |
| none | 0 | 748 | 603–802 | 1,337,052 |
