# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 10 samples, one Node process per measurement. "no validation" is the harness floor: building the input and awaiting the call.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 149 | 6,718,708 |  |
| class-validator | 9,030 | 110,745 | 60.7x slower |
| nestjs-zod | 446 | 2,240,999 | 3.0x slower |
| no validation | 58 | 17,132,247 |  |

### Nested body, 20 line items (POST /orders)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 2,505 | 399,277 |  |
| class-validator | 100,570 | 9,943 | 40.2x slower |
| nestjs-zod | 8,352 | 119,725 | 3.3x slower |
| no validation | 1,834 | 545,371 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 106 | 9,391,178 |  |
| class-validator | 6,386 | 156,582 | 60.0x slower |
| nestjs-zod | 361 | 2,773,828 | 3.4x slower |
| no validation | 49 | 20,286,619 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 146 | 6,855,265 |  |
| class-validator | 2,690 | 371,712 | 18.4x slower |
| nestjs-zod | 162 | 6,155,055 | 1.1x slower |
| no validation | 48 | 20,991,685 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 1,686 | 593,216 |  |
| class-validator | 15,120 | 66,136 | 9.0x slower |
| nestjs-zod | 10,167 | 98,360 | 6.0x slower |
| no validation | 53 | 19,012,774 |  |
