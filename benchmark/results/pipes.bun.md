# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 5 samples of 50 ms, after 150 ms warmup, one child process per measurement using the reported runtime. "no validation" is the harness floor: building the input and awaiting the call. Round range shows the fastest and slowest round; small differences within that spread may be noise.

- Measured at (UTC): 2026-11-29T19:06:53.439Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 213 | 199–233 | 4,701,890 |  |
| class-validator | 75,053 | 69,557–114,093 | 13,324 | 352.9x slower |
| nestjs-zod | 567 | 562–612 | 1,762,472 | 2.7x slower |
| no validation | 84 | 81–92 | 11,883,295 |  |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,960 | 4,862–5,806 | 201,607 |  |
| class-validator | 832,803 | 735,752–956,068 | 1,201 | 167.9x slower |
| nestjs-zod | 21,329 | 20,260–21,442 | 46,885 | 4.3x slower |
| no validation | 2,380 | 2,262–2,718 | 420,163 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 175 | 156–207 | 5,727,980 |  |
| class-validator | 46,091 | 45,980–46,248 | 21,696 | 264.0x slower |
| nestjs-zod | 551 | 512–570 | 1,813,843 | 3.2x slower |
| no validation | 52 | 51–54 | 19,216,599 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 174 | 142–210 | 5,745,528 |  |
| class-validator | 22,503 | 21,436–23,162 | 44,439 | 129.3x slower |
| nestjs-zod | 310 | 296–316 | 3,229,273 | 1.8x slower |
| no validation | 50 | 48–55 | 19,981,827 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 3,590 | 3,181–3,600 | 278,524 |  |
| class-validator | 103,411 | 99,790–113,488 | 9,670 | 28.8x slower |
| nestjs-zod | 19,938 | 18,449–21,765 | 50,155 | 5.6x slower |
| no validation | 51 | 51–58 | 19,421,977 |  |
