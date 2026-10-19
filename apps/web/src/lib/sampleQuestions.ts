export type SampleQuestion = {
	category: string;
	question: string;
};

// Questions about the noctule_corp knowledge base, ordered from easiest to hardest for a RAG pipeline.
// Categories follow the CRAG, MultiHop-RAG and RGB benchmarks.
export const SAMPLE_QUESTIONS: SampleQuestion[] = [
	{ category: 'Simple fact', question: 'What is the first-response target for Gold support?' },
	{
		category: 'Simple fact',
		question: 'How much does the Growth plan cost per month, and how many vehicles does it include?',
	},
	{
		category: 'Conditional',
		question: 'What is the Lasiurus sampling interval while the trailer door is open?',
	},
	{ category: 'Conditional', question: 'Can an employee with 3 years of service take a sabbatical?' },
	{
		category: 'Comparison',
		question: 'How much faster is the Platinum first-response target than the Gold one?',
	},
	{ category: 'Set', question: 'Which plans can add Myotis analytics, and what does it cost?' },
	{
		category: 'Outdated source',
		question: 'How many vacation days does a full-time employee get per year at Noctule Corp?',
	},
	{
		category: 'Unapproved source',
		question: 'How long can a Pipistrelle route solve run before it returns a partial route?',
	},
	{
		category: 'Multi-hop',
		question: 'Which support tier comes with the plan for up to 75 vehicles, and how fast is its first response?',
	},
	{
		category: 'Multi-hop',
		question: 'A Lasiurus gateway stopped receiving readings in eu-south-1. Who owns it, and what should you do first?',
	},
	{
		category: 'Arithmetic',
		question: 'A Growth customer had 99.5% sensor availability last month. How much is their service credit in euros?',
	},
	{
		category: 'Aggregation',
		question: 'What does a Growth customer pay for one year paid upfront, with Myotis analytics added?',
	},
	{
		category: 'Cross-lingual',
		question: '¿Cuántos días de vacaciones tiene un empleado de la oficina de Valencia y se descuentan los festivos?',
	},
	{ category: 'False premise', question: 'Why did Noctule Corp move production from Madrid to Frankfurt?' },
	{ category: 'Not in the documents', question: "What is the name of the CFO's dog?" },
];
