import { verifiedMachinedStock } from "./verifiedMachining.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { Vector3 } from "three";

//#region ../src/gen/tenonAudit.js
function auditTenonSeat(member, receiver) {
	const findings = [];
	if (!member || !receiver) return { findings: [{ kind: "tenon-member-missing" }] };
	for (const [role, mesh] of [["member", member], ["receiver", receiver]]) {
		const verified = verifiedMachinedStock(mesh);
		if (verified.issue) findings.push({
			kind: "tenon-unverified-stock",
			role,
			issue: verified.issue
		});
	}
	const recipe = member.userData.machiningPlan;
	const tenonIndex = recipe?.tenonIndex ?? 1;
	if (!Array.isArray(recipe?.stocks) || recipe.stocks.length < 2 || recipe.stocks.length !== 2 && recipe.tenonIndex === void 0 || !Number.isInteger(tenonIndex) || tenonIndex < 0 || tenonIndex >= recipe.stocks.length) findings.push({ kind: "tenon-unsupported-recipe" });
	if (findings.length) return { findings };
	const tenon = recipe.stocks[tenonIndex], localY = member.matrixWorld.elements[5] > 0 ? tenon.bottom : tenon.top;
	const points = tenon.outline.map((p) => new Vector3(p[0], localY, p[1]).applyMatrix4(member.matrixWorld));
	const y = points[0].y, outline = points.map((v) => [v.x, v.z]);
	const options = { heightTolerance: 5e-4 };
	const underside = prepareFloorCoverage([member], y, {
		...options,
		normalDirection: -1
	})({ outline });
	const bearing = prepareFloorCoverage([receiver], y, options)({ outline });
	if (!underside.covered) findings.push({
		kind: "tenon-underside-missing",
		...underside
	});
	if (!bearing.covered) findings.push({
		kind: "tenon-seat-missing",
		...bearing
	});
	return {
		findings,
		underside,
		bearing,
		y,
		outline,
		limitations: "Complete opposed horizontal face coverage within 0.5 mm; no bearing-stress, shear, withdrawal-lock or whole-joint strength verification."
	};
}

//#endregion
export { auditTenonSeat };