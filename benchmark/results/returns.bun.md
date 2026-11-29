# Response benchmark

Dropping undeclared fields from an entity (internal fields at the root, in a nested object and in every array item), through an rxjs `map` as a Nest interceptor runs. Median of 3 rounds x 5 samples of 50 ms, after 150 ms warmup, one child process per measurement using the reported runtime; output verified equal before measuring. "no serialization" is the floor: building the entity and the rxjs pipeline. Round range shows the fastest and slowest round; small differences within that spread may be noise.

- Measured at (UTC): 2026-11-29T19:07:31.735Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### one user

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 1,434 | 1,433–1,560 | 697,503 |  |
| class-transformer | 81,123 | 80,506–84,615 | 12,327 | 56.6x slower |
| nestjs-zod | 3,029 | 2,940–3,151 | 330,157 | 2.1x slower |
| no serialization | 1,127 | 1,124–1,144 | 887,542 |  |

### 20 users

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 7,942 | 7,748–8,892 | 125,914 |  |
| class-transformer | 1,452,063 | 1,437,782–1,572,970 | 689 | 182.8x slower |
| nestjs-zod | 29,173 | 28,215–32,403 | 34,278 | 3.7x slower |
| no serialization | 4,075 | 4,009–4,232 | 245,387 |  |
