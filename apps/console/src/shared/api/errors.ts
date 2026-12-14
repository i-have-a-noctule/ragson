export const NETWORK_FAILURE_STATUS = 0;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_NOT_FOUND = 404;

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

export class BackendUnreachableError extends ApiError {
	constructor(message: string) {
		super(message, NETWORK_FAILURE_STATUS);
	}
}

export class EmptyResponseError extends ApiError {}
