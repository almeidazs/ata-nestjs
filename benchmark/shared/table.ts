/** A Markdown table with right-aligned numeric columns. */
export const table = (head: string[], rows: string[][]) => {
	const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
	const align = head.map((_, i) => (i === 0 ? '---' : '---:'));

	return [line(head), line(align), ...rows.map(line)].join('\n');
};

export const formatNumber = (value: number, digits = 0) =>
	value.toLocaleString('en-US', {
		maximumFractionDigits: digits,
		minimumFractionDigits: digits,
	});
