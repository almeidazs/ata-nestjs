# HTTP benchmark

NestJS on Express, 5 connections, 1 s warmup + 1 s per scenario, median of 3 rounds in rotated order; "range" is the slowest and fastest round. Handlers echo the validated value. Differences inside the range are noise.

- Measured at (UTC): 2026-11-29T19:09:42.704Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-validator@0.15.1, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### Flat body, 5 fields with formats (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 2,947 | 2,911–3,173 | 1 ms | 5 ms |  |
| class-validator | 1,864 | 1,756–2,235 | 2 ms | 10 ms | 0.63x |
| nestjs-zod | 3,169 | 2,893–3,249 | 1 ms | 5 ms | 1.08x |
| no validation | 3,271 | 2,937–3,509 | 1 ms | 5 ms | 1.11x |

### Nested body, 20 line items, unknown keys at every depth (POST /orders)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 2,725 | 2,493–2,969 | 1 ms | 11 ms |  |
| class-validator | 1,376 | 1,143–1,410 | 3 ms | 10 ms | 0.50x |
| nestjs-zod | 2,871 | 2,515–2,961 | 1 ms | 5 ms | 1.05x |
| no validation | 2,657 | 2,503–2,783 | 1 ms | 11 ms | 0.98x |

### Query string, coercion and a single-value array (GET /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,622 | 4,514–4,794 | 0 ms | 4 ms |  |
| class-validator | 2,735 | 2,699–2,861 | 1 ms | 7 ms | 0.59x |
| nestjs-zod | 3,825 | 3,639–4,282 | 1 ms | 4 ms | 0.83x |
| no validation | 4,055 | 3,939–4,710 | 1 ms | 4 ms | 0.88x |

### UUID route param (GET /users/:id)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 4,922 | 4,886–5,002 | 0 ms | 2 ms |  |
| class-validator | 3,083 | 2,493–3,695 | 1 ms | 8 ms | 0.63x |
| nestjs-zod | 4,718 | 4,546–4,930 | 0 ms | 4 ms | 0.96x |
| no validation | 4,682 | 3,817–5,262 | 1 ms | 1 ms | 0.95x |

### Invalid body, 4 errors, 400 response (POST /users)

| Contender | req/s | range | p50 | p99 | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: | ---: |
| ata-nestjs | 3,535 | 3,495–3,643 | 1 ms | 4 ms |  |
| class-validator | 2,351 | 1,961–2,499 | 1 ms | 7 ms | 0.67x |
| nestjs-zod | 2,859 | 2,685–2,919 | 1 ms | 4 ms | 0.81x |
| no validation | 3,667 | 3,209–4,514 | 1 ms | 3 ms | 1.04x |
