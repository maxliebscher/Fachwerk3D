//#region ../src/three/visibility.js
function isRoofSkin(d) {
	return !!(d.roof || d.annexRoof) && (d.kind === "ziegel" || d.roofLayerRole === "covering-outer-face" || d.roofLayerRole === "covering-inner-face" || d.roofSurfaceRole === "ridge-cap");
}

//#endregion
export { isRoofSkin };