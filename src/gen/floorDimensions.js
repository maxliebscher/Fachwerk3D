//#region ../src/gen/floorDimensions.js
function joistHeight(t, gap) {
	return Math.max(gap > 0 ? Math.min(Math.max(gap, t * 1.1), t * 2.2) : t * 1.4, .24);
}
function floorCoverHeight(boards) {
	return boards ? .035 : .046;
}
function floorJoistWidth(timber) {
	return Math.max(timber * .95, .16);
}
function longitudinalGirderAxes(width) {
	const spans = Math.ceil(width / 5);
	return Array.from({ length: spans - 1 }, (_, index) => -width / 2 + (index + 1) * width / spans);
}

//#endregion
export { floorCoverHeight, floorJoistWidth, joistHeight, longitudinalGirderAxes };