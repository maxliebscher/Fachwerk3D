//#region ../src/gen/tenonPlan.js
const area = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0) / 2;
function planHorizontalTenon({ receiver, member, contact, direction, width, height, depth, minRest = .04, shoulderClearanceM = 0 }) {
	if (!Array.isArray(contact) || contact.length !== 2 || !Array.isArray(direction) || direction.length !== 2 || !receiver?.outline || !member?.outline) return { issue: "Zapfen: unvollständige Anschlussgeometrie." };
	if (![
		...contact,
		...direction,
		width,
		height,
		depth,
		minRest
	].every(Number.isFinite) || Math.min(width, height, depth, minRest) <= 0) return { issue: "Zapfen: ungültige Anschlussmaße." };
	if (!Number.isFinite(shoulderClearanceM) || shoulderClearanceM < 0 || shoulderClearanceM > .001) return { issue: "Zapfen: ungültige Schulterfuge." };
	const length = Math.hypot(...direction);
	if (length < 1e-6) return { issue: "Zapfen: Einschubachse fehlt." };
	const u = direction.map((v) => v / length), v = [-u[1], u[0]], poly = receiver.outline.map((p) => [...p]);
	if (area(poly) < 0) poly.reverse();
	const edges = poly.map((a, i) => {
		const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
		return {
			a,
			n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
		};
	});
	const distance = (p, e) => (p[0] - e.a[0]) * e.n[0] + (p[1] - e.a[1]) * e.n[1];
	const entry = edges.find((e) => Math.abs(distance(contact, e)) < 1e-5 && e.n[0] * u[0] + e.n[1] * u[1] > .25);
	if (!entry) return { issue: "Zapfen: Kontakt liegt nicht auf einer passenden Empfängerkante." };
	const normalDot = entry.n[0] * u[0] + entry.n[1] * u[1];
	const onPlane = (p) => p.map((x, i) => x - u[i] * distance(p, entry) / normalDot);
	contact = onPlane(contact);
	if (member.outline.some((p) => distance(p, entry) < -1e-5)) return { issue: "Zapfen: Nebenträger überschneidet den Empfänger bereits vor dem Abbund." };
	const originalOutline = member.outline.map((p) => Math.abs(distance(p, entry)) < 1e-5 ? onPlane(p) : [...p]);
	const shoulderOutline = shoulderClearanceM === 0 ? originalOutline : originalOutline.flatMap((a, i) => {
		const b = originalOutline[(i + 1) % originalOutline.length], da = distance(a, entry) - shoulderClearanceM, db = distance(b, entry) - shoulderClearanceM;
		const output = da >= 0 ? [a] : [];
		if (da * db < 0) output.push(a.map((value, k) => value + (b[k] - value) * da / (da - db)));
		return output;
	});
	if (shoulderOutline.length < 3 || !(Math.abs(area(shoulderOutline)) > 0)) return { issue: "Zapfen: Schulterfuge lässt kein tragendes Holz übrig." };
	const memberStock = {
		...member,
		outline: shoulderOutline
	};
	const outline = (w, d, front) => {
		const at = (sign) => {
			const off = v.map((x) => x * w * .5 * sign), shift = -(off[0] * entry.n[0] + off[1] * entry.n[1]) / normalDot;
			return contact.map((x, i) => x + off[i] + u[i] * shift);
		};
		const a = at(-1), b = at(1), p = [
			a.map((x, i) => x - u[i] * d),
			a.map((x, i) => x + u[i] * front),
			b.map((x, i) => x + u[i] * front),
			b.map((x, i) => x - u[i] * d)
		];
		if (area(p) < 0) p.reverse();
		return p;
	};
	const bottom = (member.bottom + member.top - height) / 2, top = bottom + height;
	const tenon = {
		outline: outline(width, depth, shoulderClearanceM > 0 ? 2 * shoulderClearanceM / normalDot : 0),
		bottom,
		top
	};
	const mortise = {
		outline: outline(width + .002, depth + .004, .002),
		bottom,
		top: top + .002
	};
	const sameEntryPlane = (e) => e.n[0] * entry.n[0] + e.n[1] * entry.n[1] > 1 - 1e-10 && Math.abs(distance(entry.a, e)) < 1e-6;
	const rest = Math.min(bottom - receiver.bottom, receiver.top - mortise.top, ...edges.filter((e) => !sameEntryPlane(e)).flatMap((e) => mortise.outline.map((p) => -distance(p, e))));
	if (rest < minRest - 1e-8) return {
		issue: `Zapfen: Restholz ${Math.round(rest * 1e3)} mm unterschreitet Modellgrenze ${Math.round(minRest * 1e3)} mm.`,
		rest
	};
	return {
		tenon,
		mortise,
		memberStock,
		rest,
		withdrawal: u.map((x) => x * (depth + .01)),
		...shoulderClearanceM > 0 ? {
			seatOutline: outline(width, depth, 0),
			shoulderClearanceM
		} : {},
		limitations: "Geometric material reservation and explicit model rest-wood limit only; strength, reinforcement and complete assembly unresolved."
	};
}

//#endregion
export { planHorizontalTenon };