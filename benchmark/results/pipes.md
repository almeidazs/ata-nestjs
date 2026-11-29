# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 10 samples, one Node process per measurement. "no validation" is the harness floor: building the input and awaiting the call.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 143 | 7,006,783 |  |
| class-validator | 8,427 | 118,667 | 59.0x slower |
| nestjs-zod | 414 | 2,415,967 | 2.9x slower |
| no validation | 60 | 16,800,321 |  |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 2,968 | 336,917 |  |
| class-validator | 114,423 | 8,740 | 38.6x slower |
| nestjs-zod | 8,557 | 116,858 | 2.9x slower |
| no validation | 2,056 | 486,483 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 99 | 10,112,864 |  |
| class-validator | 5,920 | 168,931 | 59.9x slower |
| nestjs-zod | 343 | 2,911,852 | 3.5x slower |
| no validation | 49 | 20,394,018 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 139 | 7,219,415 |  |
| class-validator | 2,719 | 367,788 | 19.6x slower |
| nestjs-zod | 161 | 6,212,064 | 1.2x slower |
| no validation | 46 | 21,867,030 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 1,684 | 593,814 |  |
| class-validator | 14,427 | 69,316 | 8.6x slower |
| nestjs-zod | 9,520 | 105,041 | 5.7x slower |
| no validation | 46 | 21,792,439 |  |
