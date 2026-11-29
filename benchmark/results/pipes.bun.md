# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 10 samples, one Node process per measurement. "no validation" is the harness floor: building the input and awaiting the call.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 157 | 6,359,079 |  |
| class-validator | 12,815 | 78,034 | 81.5x slower |
| nestjs-zod | 451 | 2,215,610 | 2.9x slower |
| no validation | 73 | 13,786,583 |  |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 3,344 | 299,077 |  |
| class-validator | 198,381 | 5,041 | 59.3x slower |
| nestjs-zod | 9,299 | 107,539 | 2.8x slower |
| no validation | 1,842 | 542,895 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 122 | 8,174,325 |  |
| class-validator | 11,720 | 85,321 | 95.8x slower |
| nestjs-zod | 421 | 2,377,597 | 3.4x slower |
| no validation | 37 | 26,829,258 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 89 | 11,242,312 |  |
| class-validator | 4,004 | 249,768 | 45.0x slower |
| nestjs-zod | 165 | 6,068,558 | 1.9x slower |
| no validation | 35 | 28,323,977 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 1,186 | 843,105 |  |
| class-validator | 18,399 | 54,350 | 15.5x slower |
| nestjs-zod | 4,315 | 231,736 | 3.6x slower |
| no validation | 40 | 24,730,987 |  |
