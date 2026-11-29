# HTTP benchmark

NestJS on Express, 50 connections, 1 s warmup + 4 s per scenario, median of 3 rounds in rotated order; "range" is the slowest and fastest round. Handlers echo the validated value. Differences inside the range are noise.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 46,816 | 35,534–47,136 | 0 ms | 2 ms |  |
| class-validator | 22,488 | 18,336–24,324 | 1 ms | 4 ms | 0.48x |
| nestjs-zod | 40,752 | 37,160–45,488 | 1 ms | 3 ms | 0.87x |
| no validation | 46,576 | 43,192–47,816 | 0 ms | 2 ms | 0.99x |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 34,338 | 28,116–34,976 | 1 ms | 3 ms |  |
| class-validator | 4,387 | 3,485–4,611 | 11 ms | 18 ms | 0.13x |
| nestjs-zod | 26,048 | 22,564–29,348 | 1 ms | 4 ms | 0.76x |
| no validation | 35,304 | 31,664–35,352 | 1 ms | 2 ms | 1.03x |

### Query string, coercion and a single-value array (GET /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 52,392 | 42,440–55,728 | 0 ms | 2 ms |  |
| class-validator | 29,140 | 24,424–31,146 | 1 ms | 3 ms | 0.56x |
| nestjs-zod | 51,832 | 38,592–53,992 | 0 ms | 2 ms | 0.99x |
| no validation | 55,504 | 50,736–55,992 | 0 ms | 2 ms | 1.06x |

### UUID route param (GET /users/:id)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 58,184 | 42,552–58,544 | 0 ms | 2 ms |  |
| class-validator | 40,696 | 33,312–42,568 | 1 ms | 2 ms | 0.70x |
| nestjs-zod | 58,536 | 44,944–59,312 | 0 ms | 2 ms | 1.01x |
| no validation | 57,744 | 53,144–59,480 | 0 ms | 2 ms | 0.99x |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 35,808 | 28,212–36,944 | 1 ms | 3 ms |  |
| class-validator | 17,204 | 14,566–18,272 | 2 ms | 4 ms | 0.48x |
| nestjs-zod | 29,420 | 22,880–29,816 | 1 ms | 3 ms | 0.82x |
| no validation | 46,688 | 44,264–48,448 | 0 ms | 2 ms | 1.30x |
