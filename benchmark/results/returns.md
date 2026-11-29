# Response benchmark

Dropping undeclared fields from an entity (internal fields at the root, in a nested object and in every array item), through an rxjs `map` as a Nest interceptor runs. Median of 3 rounds x 10 samples, one Node process per measurement; output verified equal before measuring. "no serialization" is the floor: building the entity and the rxjs pipeline.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Node.js v24.22.3
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### one user

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 442 | 2,264,337 |  |
| class-transformer | 12,223 | 81,811 | 27.7x slower |
| nestjs-zod | 504 | 1,983,483 | 1.1x slower |
| no serialization | 335 | 2,981,831 |  |

### 20 users

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 2,804 | 356,645 |  |
| class-transformer | 254,332 | 3,932 | 90.7x slower |
| nestjs-zod | 5,457 | 183,253 | 1.9x slower |
| no serialization | 2,091 | 478,344 |  |
