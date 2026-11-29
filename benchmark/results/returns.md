# Response benchmark

Dropping undeclared fields from an entity (internal fields at the root, in a nested object and in every array item), through an rxjs `map` as a Nest interceptor runs. Median of 3 rounds x 5 samples of 50 ms, after 150 ms warmup, one child process per measurement using the reported runtime; output verified equal before measuring. "no serialization" is the floor: building the entity and the rxjs pipeline. Round range shows the fastest and slowest round; small differences within that spread may be noise.

- Measured at (UTC): 2026-11-29T19:07:14.225Z
- Git HEAD: a61c47436292294f99f8d71dc23fd7463826b27e; dirty: true
- CPU affinity: 15
- Process priority: 15
- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### one user

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 782 | 768–877 | 1,279,442 |  |
| class-transformer | 69,279 | 66,340–75,086 | 14,434 | 88.6x slower |
| nestjs-zod | 1,012 | 993–1,024 | 988,277 | 1.3x slower |
| no serialization | 748 | 716–836 | 1,336,276 |  |

### 20 users

| Contender | ns/op | round range (ns/op) | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: | ---: |
| ata-nestjs | 5,888 | 5,660–7,266 | 169,836 |  |
| class-transformer | 811,344 | 803,510–906,865 | 1,233 | 137.8x slower |
| nestjs-zod | 15,237 | 14,623–17,123 | 65,631 | 2.6x slower |
| no serialization | 4,373 | 4,346–4,509 | 228,684 |  |
