export const median = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;

	return sorted.length % 2
		? sorted[middle]!
		: (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const now = () => Number(process.hrtime.bigint());

export interface MeasureOptions {
	warmupMs: number;
	sampleMs: number;
	samples: number;
}

/**
 * Median ns per call over `samples` time-boxed samples, after a warmup that lets the JIT settle.
 * Every call is awaited and wrapped in try/catch, so sync and async pipes, passing and failing, pay the same harness cost.
 */
export const measure = async (
	op: () => unknown,
	{ samples, sampleMs, warmupMs }: MeasureOptions,
) => {
	const batch = async () => {
		for (let i = 0; i < 64; i++) {
			try {
				await op();
			} catch {
				// Rejections are part of the measured work.
			}
		}
	};

	for (const end = now() + warmupMs * 1e6; now() < end;) await batch();

	const results: number[] = [];

	for (let sample = 0; sample < samples; sample++) {
		let calls = 0;
		const start = now();
		let elapsed = 0;

		do {
			await batch();
			calls += 64;
			elapsed = now() - start;
		} while (elapsed < sampleMs * 1e6);

		results.push(elapsed / calls);
	}

	return median(results);
};
