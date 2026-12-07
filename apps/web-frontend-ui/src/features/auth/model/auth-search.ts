import { z } from "zod";

export const signInSearchSchema = z.object({
	redirect: z.string().optional().catch(undefined),
});

/** The screen that opened the change password screen, so Back, Cancel and Save return there. */
export const accountSearchSchema = z.object({
	from: z.string().optional().catch(undefined),
});

export type AccountSearch = z.infer<typeof accountSearchSchema>;
