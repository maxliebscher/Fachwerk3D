//#region ../src/core/integerGcd.js
function integerGcd(a, b) {
	if (a < 0n) a = -a;
	if (b < 0n) b = -b;
	if (b === 0n) return a;
	if ((b & b - 1n) === 0n) {
		const bits = a | b;
		return bits & -bits;
	}
	while (b) {
		const r = a % b;
		a = b;
		b = r;
	}
	return a;
}

//#endregion
export { integerGcd };