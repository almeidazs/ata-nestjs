# HTTP benchmark

NestJS on Express, 5 connections, 1 s warmup + 1 s per scenario, median of 3 rounds in rotated order; "range" is the slowest and fastest round. Handlers echo the validated value. Differences inside the range are noise.

- Measured at (UTC): 2026-11-29T19:11:52.265Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,358 | 3,091–4,558 | 0 ms | 5 ms |  |
| class-validator | 2,151 | 1,817–2,633 | 1 ms | 7 ms | 0.49x |
| nestjs-zod | 3,635 | 3,151–4,382 | 0 ms | 5 ms | 0.83x |
| no validation | 4,262 | 4,007–4,458 | 0 ms | 5 ms | 0.98x |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,942 | 2,967–5,430 | 0 ms | 5 ms |  |
| class-validator | 872 | 695–970 | 4 ms | 15 ms | 0.18x |
| nestjs-zod | 2,605 | 2,569–4,282 | 1 ms | 6 ms | 0.53x |
| no validation | 3,727 | 3,049–5,974 | 0 ms | 5 ms | 0.75x |

### Query string, coercion and a single-value array (GET /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 6,210 | 6,186–6,926 | 0 ms | 4 ms |  |
| class-validator | 3,503 | 2,139–4,021 | 0 ms | 5 ms | 0.56x |
| nestjs-zod | 4,494 | 3,981–6,678 | 0 ms | 5 ms | 0.72x |
| no validation | 6,198 | 5,878–7,650 | 0 ms | 4 ms | 1.00x |

### UUID route param (GET /users/:id)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 6,782 | 6,498–7,590 | 0 ms | 4 ms |  |
| class-validator | 5,166 | 3,327–5,358 | 0 ms | 4 ms | 0.76x |
| nestjs-zod | 7,118 | 5,462–7,530 | 0 ms | 4 ms | 1.05x |
| no validation | 7,698 | 5,334–8,700 | 0 ms | 4 ms | 1.14x |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,138 | 3,881–4,214 | 0 ms | 5 ms |  |
| class-validator | 2,367 | 2,217–2,543 | 1 ms | 7 ms | 0.57x |
| nestjs-zod | 3,545 | 3,347–4,254 | 1 ms | 5 ms | 0.86x |
| no validation | 7,070 | 4,434–7,194 | 0 ms | 3 ms | 1.71x |
