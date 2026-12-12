import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type AuthSession = Schemas["AuthSessionResponse"];
export type SetupBody = Schemas["SetupBody"];
export type SignInBody = Schemas["SignInBody"];
export type PasswordChangeBody = Schemas["PasswordChangeBody"];
