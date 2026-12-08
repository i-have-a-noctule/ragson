export function rememberDeviceLabel(rememberDeviceDays: number | undefined) {
	if (rememberDeviceDays === undefined) return "Remember this device";
	const unit = rememberDeviceDays === 1 ? "day" : "days";
	return `Remember this device for ${rememberDeviceDays} ${unit}`;
}
