import { z } from "zod";

/** Values another screen fills in when it opens New experiment (testset card, architecture). */
export const newExperimentSearchSchema = z.object({
	knowledgeBaseId: z.string().optional(),
	testsetId: z.string().optional(),
	strategy: z.string().optional(),
});

export type NewExperimentSearch = z.infer<typeof newExperimentSearchSchema>;
