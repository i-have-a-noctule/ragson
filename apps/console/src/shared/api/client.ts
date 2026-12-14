import createClient from "openapi-fetch";

import { apiErrorMiddleware } from "./api-error";
import { EmptyResponseError } from "./errors";
import type { paths } from "./schema.gen";

export const api = createClient<paths>({ baseUrl: "/api" });
api.use(apiErrorMiddleware);

const EMPTY_RESPONSE_MESSAGE = "The backend answered without a body.";

export function dataOf<Data>(result: {
	data?: Data;
	response: Response;
}): Data {
	if (result.data === undefined) {
		throw new EmptyResponseError(
			EMPTY_RESPONSE_MESSAGE,
			result.response.status,
		);
	}
	return result.data;
}
