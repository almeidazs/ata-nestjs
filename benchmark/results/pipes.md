# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 5 samples of 50 ms, after 150 ms warmup, one child process per measurement using the reported runtime. "no validation" is the harness floor: building the input and awaiting the call. Round range shows the fastest and slowest round; small differences within that spread may be noise.

- Measured at (UTC): 2026-11-29T19:06:03.492Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 401 | 303–423 | 2,491,646 |  |
| class-validator | 88,335 | 79,706–106,654 | 11,321 | 220.1x slower |
| nestjs-zod | 1,033 | 993–1,307 | 967,630 | 2.6x slower |
| no validation | 125 | 112–130 | 8,026,579 |  |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 12,070 | 9,147–13,271 | 82,847 |  |
| class-validator | 854,680 | 832,794–867,016 | 1,170 | 70.8x slower |
| nestjs-zod | 24,466 | 22,345–26,811 | 40,872 | 2.0x slower |
| no validation | 4,698 | 4,471–4,957 | 212,869 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 232 | 200–241 | 4,313,419 |  |
| class-validator | 89,621 | 60,260–102,297 | 11,158 | 386.6x slower |
| nestjs-zod | 527 | 473–1,173 | 1,898,357 | 2.3x slower |
| no validation | 103 | 98–109 | 9,739,175 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 319 | 284–326 | 3,138,475 |  |
| class-validator | 33,319 | 27,958–39,997 | 30,013 | 104.6x slower |
| nestjs-zod | 318 | 296–347 | 3,144,814 | 1.0x faster |
| no validation | 102 | 92–112 | 9,826,795 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 7,059 | 6,810–7,842 | 141,670 |  |
| class-validator | 148,981 | 142,352–149,341 | 6,712 | 21.1x slower |
| nestjs-zod | 41,659 | 39,883–41,913 | 24,004 | 5.9x slower |
| no validation | 114 | 107–131 | 8,758,112 |  |
