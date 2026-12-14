import { expect, test } from "vitest";

import {
	creatableTypes,
	createRequest,
	initialValues,
	updateRequest,
	withClearedSecret,
} from "./connection-form";
import type {
	InfrastructureConnectionView,
	InfrastructureTypeView,
} from "./infrastructure-types";

const typeView = (
	infrastructureType: InfrastructureTypeView["infrastructure_type"],
	kind: InfrastructureTypeView["kind"],
	userCreatable = true,
): InfrastructureTypeView => ({
	infrastructure_type: infrastructureType,
	kind,
	display_name: infrastructureType,
	credential_fields: [],
	documentation_url: "",
	environment_variables: [],
	minimum_server_version: null,
	server_product: infrastructureType,
	user_creatable: userCreatable,
});

const types = [
	typeView("chroma", "vector_store", false),
	typeView("qdrant", "vector_store"),
	typeView("postgres", "database"),
];

const qdrant: InfrastructureConnectionView = {
	connection_id: "qdrant-1",
	infrastructure_type: "qdrant",
	type_display_name: "Qdrant",
	kind: "vector_store",
	display_name: "Qdrant",
	source: "user",
	editable: true,
	active: false,
	settings: { url: "http://qdrant" },
	secret_hints: { api_key: "…abcd" },
	status: { state: "ok", checks: [], checked_at: null },
	created_at: null,
	updated_at: null,
};

test("offers only user-creatable types of the chosen kind", () => {
	expect(
		creatableTypes(types, "vector_store").map(
			(type) => type.infrastructure_type,
		),
	).toEqual(["qdrant"]);
	expect(creatableTypes(types, null)).toHaveLength(2);
});

test("leaves unchanged settings out of an update", () => {
	const values = withClearedSecret(initialValues(qdrant, types), "api_key");
	expect(updateRequest(values, qdrant)).toEqual({
		display_name: undefined,
		settings: undefined,
		secrets: { api_key: null },
	});
	expect(
		updateRequest({ ...values, settings: { url: "http://other" } }, qdrant)
			.settings,
	).toEqual({ url: "http://other" });
});

test("needs a type to create a connection", () => {
	expect(createRequest(initialValues(null, []))).toBeNull();
	expect(createRequest(initialValues(null, types.slice(1)))).toMatchObject({
		infrastructure_type: "qdrant",
	});
});

test("a new connection starts on the preselected type", () => {
	const selectable = creatableTypes(types, "database");
	expect(initialValues(null, selectable, "postgres").infrastructureType).toBe(
		"postgres",
	);
	expect(initialValues(null, selectable, "qdrant").infrastructureType).toBe(
		"postgres",
	);
});
