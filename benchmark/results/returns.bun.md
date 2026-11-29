# Response benchmark

Dropping undeclared fields from an entity (internal fields at the root, in a nested object and in every array item), through an rxjs `map` as a Nest interceptor runs. Median of 3 rounds x 10 samples, one Node process per measurement; output verified equal before measuring. "no serialization" is the floor: building the entity and the rxjs pipeline.

- CPU: 13th Gen Intel(R) Core(TM) i7-13620H (16 threads), 15 GB RAM
- OS: linux 7.0.0-44-generic
- Bun 1.4.4
- @nestjs/core@11.2.12, @nestjs/platform-express@11.2.12, ata-nestjs@0.0.0, ata-validator@1.66.0, class-transformer@0.5.1, nestjs-zod@5.6.0, zod@4.6.7

### one user

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 531 | 1,881,475 |  |
| class-transformer | 21,426 | 46,672 | 40.3x slower |
| nestjs-zod | 892 | 1,120,658 | 1.7x slower |
| no serialization | 430 | 2,328,090 |  |

### 20 users

| Contender | ns/op | ops/s | vs ata-nestjs |
| --- | ---: | ---: | ---: |
| ata-nestjs | 2,840 | 352,123 |  |
| class-transformer | 439,675 | 2,274 | 154.8x slower |
| nestjs-zod | 10,568 | 94,628 | 3.7x slower |
| no serialization | 1,662 | 601,511 |  |
