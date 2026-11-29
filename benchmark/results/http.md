# HTTP benchmark

NestJS on Express, 50 connections, 1 s warmup + 4 s per scenario, median of 3 rounds in rotated order; "range" is the slowest and fastest round. Handlers echo the validated value. Differences inside the range are noise.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 26,472 | 21,380–26,616 | 1 ms | 3 ms |  |
| class-validator | 16,911 | 15,910–16,975 | 2 ms | 4 ms | 0.64x |
| nestjs-zod | 25,440 | 19,984–26,360 | 1 ms | 3 ms | 0.96x |
| no validation | 26,544 | 23,940–27,360 | 1 ms | 3 ms | 1.00x |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 19,052 | 15,403–19,736 | 2 ms | 4 ms |  |
| class-validator | 4,952 | 4,713–5,091 | 9 ms | 13 ms | 0.26x |
| nestjs-zod | 16,988 | 9,091–17,036 | 2 ms | 4 ms | 0.89x |
| no validation | 19,904 | 19,688–19,916 | 2 ms | 4 ms | 1.04x |

### Query string, coercion and a single-value array (GET /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 33,048 | 28,120–33,458 | 1 ms | 2 ms |  |
| class-validator | 22,952 | 16,753–23,700 | 2 ms | 3 ms | 0.69x |
| nestjs-zod | 30,320 | 21,416–31,848 | 1 ms | 3 ms | 0.92x |
| no validation | 34,440 | 34,008–34,680 | 1 ms | 2 ms | 1.04x |

### UUID route param (GET /users/:id)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 33,568 | 25,124–34,752 | 1 ms | 2 ms |  |
| class-validator | 27,196 | 23,384–27,856 | 1 ms | 2 ms | 0.81x |
| nestjs-zod | 33,680 | 24,164–34,728 | 1 ms | 2 ms | 1.00x |
| no validation | 35,488 | 35,288–35,728 | 1 ms | 2 ms | 1.06x |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 21,080 | 16,349–21,768 | 2 ms | 4 ms |  |
| class-validator | 12,942 | 11,364–12,966 | 3 ms | 5 ms | 0.61x |
| nestjs-zod | 14,810 | 10,214–14,854 | 3 ms | 6 ms | 0.70x |
| no validation | 27,904 | 27,592–28,104 | 1 ms | 3 ms | 1.32x |
