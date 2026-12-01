export function wireDialogLightDismiss(
	dialogEl: HTMLDialogElement,
	onClose: () => void,
): void {
	if (!("closedBy" in HTMLDialogElement.prototype)) {
		let pressedOutside = false;
		const isOutside = (e: PointerEvent) => {
			const r = dialogEl.getBoundingClientRect();
			return (
				e.clientX < r.left ||
				e.clientX > r.right ||
				e.clientY < r.top ||
				e.clientY > r.bottom
			);
		};
		dialogEl.addEventListener("pointerdown", (e) => {
			pressedOutside = isOutside(e);
		});
		dialogEl.addEventListener("pointerup", (e) => {
			if (pressedOutside && isOutside(e)) {
				dialogEl.close();
			}
		});
	}

	dialogEl.addEventListener("close", () => {
		dialogEl.returnValue = "";
		onClose();
	});
}
