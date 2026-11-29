# HTTP benchmark

NestJS on Express, 50 connections, 1 s warmup + 4 s per scenario, median of 3 rounds in rotated order; "range" is the slowest and fastest round. Handlers echo the validated value. Differences inside the range are noise.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 27,736 | 19,948–28,620 | 1 ms | 3 ms |  |
| class-validator | 17,923 | 15,246–18,096 | 2 ms | 4 ms | 0.65x |
| nestjs-zod | 25,748 | 25,344–26,156 | 1 ms | 3 ms | 0.93x |
| no validation | 26,460 | 26,092–27,104 | 1 ms | 3 ms | 0.95x |

### Nested body, 20 line items (POST /orders)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 20,092 | 16,893–21,536 | 2 ms | 4 ms |  |
| class-validator | 5,805 | 5,204–5,881 | 8 ms | 15 ms | 0.29x |
| nestjs-zod | 17,520 | 17,460–17,768 | 2 ms | 5 ms | 0.87x |
| no validation | 20,216 | 15,985–21,572 | 2 ms | 4 ms | 1.01x |

### Query string, coercion and a single-value array (GET /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 34,050 | 29,980–35,632 | 1 ms | 2 ms |  |
| class-validator | 23,744 | 20,836–24,704 | 2 ms | 3 ms | 0.70x |
| nestjs-zod | 32,178 | 31,680–32,354 | 1 ms | 2 ms | 0.95x |
| no validation | 33,966 | 27,846–34,200 | 1 ms | 2 ms | 1.00x |

### UUID route param (GET /users/:id)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 33,548 | 27,896–36,824 | 1 ms | 2 ms |  |
| class-validator | 28,784 | 23,776–28,936 | 1 ms | 2 ms | 0.86x |
| nestjs-zod | 34,928 | 34,792–35,048 | 1 ms | 2 ms | 1.04x |
| no validation | 33,782 | 29,508–35,192 | 1 ms | 2 ms | 1.01x |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 22,308 | 17,225–22,836 | 2 ms | 4 ms |  |
| class-validator | 12,380 | 11,868–13,332 | 3 ms | 5 ms | 0.55x |
| nestjs-zod | 15,184 | 14,854–15,256 | 3 ms | 5 ms | 0.68x |
| no validation | 27,888 | 23,232–28,100 | 1 ms | 3 ms | 1.25x |
