# Pipe benchmark

`pipe.transform(input, metadata)` as Nest calls it, median of 3 rounds x 10 samples, one Node process per measurement. "no validation" is the harness floor: building the input and awaiting the call.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 146 | 6,858,357 |  |
| class-validator | 9,042 | 110,596 | 62.0x slower |
| nestjs-zod | 442 | 2,261,718 | 3.0x slower |
| no validation | 60 | 16,605,503 |  |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 3,211 | 311,434 |  |
| class-validator | 118,254 | 8,456 | 36.8x slower |
| nestjs-zod | 8,515 | 117,444 | 2.7x slower |
| no validation | 2,199 | 454,786 |  |

### Query string, coercion and a single-value array (GET /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 109 | 9,197,989 |  |
| class-validator | 6,252 | 159,960 | 57.5x slower |
| nestjs-zod | 389 | 2,570,883 | 3.6x slower |
| no validation | 52 | 19,405,711 |  |

### UUID route param (GET /users/:id)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 143 | 7,000,210 |  |
| class-validator | 3,050 | 327,916 | 21.3x slower |
| nestjs-zod | 179 | 5,598,031 | 1.3x slower |
| no validation | 50 | 19,816,542 |  |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 1,890 | 529,108 |  |
| class-validator | 15,364 | 65,085 | 8.1x slower |
| nestjs-zod | 10,696 | 93,493 | 5.7x slower |
| no validation | 54 | 18,613,387 |  |
