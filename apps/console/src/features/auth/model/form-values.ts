export function formText(form: FormData, field: string): string {
	const fieldValue = form.get(field);
	return typeof fieldValue === "string" ? fieldValue : "";
}
