/*
 * The 40 questions of the sample experiment, in the order of the test set. `wrong` is what a contender answers
 * when it misses the question. The sources are files of the sample knowledge base.
 */
export const CATEGORIES = [
	{ id: "multi_hop", label: "Multi-hop" },
	{ id: "numbers", label: "Numbers and policy limits" },
	{ id: "fact", label: "Fact lookup" },
	{ id: "not_covered", label: "Not in the documents" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];

export interface SampleQuestion {
	id: number;
	category: CategoryId;
	question: string;
	expected: string;
	answer: string;
	sources: readonly string[];
	wrong?: string;
}

/** What Ragson answers when the documents do not hold the answer (REFUSAL_SENTENCE of the SDK). */
export const REFUSAL = "This is not covered by the knowledge base.";

/** A passage of each file, as the audit shows it. */
export const PASSAGES: Readonly<Record<string, string>> = {
	"finance/lisbon-q3-expenses.md":
		"Lisbon office, Q3. Travel: 18,420 EUR, for client visits and two conferences. Meals: 2,310 EUR. Approved by the regional finance lead on 4 October.",
	"finance/lisbon-q2-expenses.md": "Lisbon office, Q2. Travel: 14,280 EUR for 12 people. Meals: 1,960 EUR. Approved by Marta Reis on 3 July.",
	"finance/porto-q3-expenses.md": "Porto office, Q3. Travel: 9,650 EUR. Conference stand: 4,200 EUR. Approved by Rui Matos on 6 October.",
	"finance/madrid-q3-expenses.md": "Madrid office, Q3. Travel: 21,900 EUR. Meals: 3,480 EUR. Approved by Marta Reis on 7 October.",
	"finance/travel-approvals.md":
		"Marta Reis, the regional finance lead, approves every Lisbon trip over 500 EUR before it is booked. Smaller trips need only the manager.",
	"finance/travel-policy.md": "Economy class for flights under 6 hours. Hotels up to 160 EUR a night. The daily meal allowance is 45 EUR.",
	"finance/expense-policy.md": "Send each receipt within 30 days. A receipt is required for every expense over 25 EUR. Late reports need a reason.",
	"finance/office-budgets.csv": "office, quarter, budget, spent\nLisbon, Q3, 22000, 20730\nPorto, Q3, 12000, 13850\nMadrid, Q3, 24000, 25380",
	"finance/invoices-q3.csv": "vendor, office, amount, paid_on\nAtlas Print, Lisbon, 640, 2026-08-04\nAtlas Print, Lisbon, 640, 2026-08-19",
	"finance/vendors.md": "Vendors are paid within 30 days of the invoice date. A new vendor needs a tax form and one approval from finance.",
	"finance/credit-cards.md": "A company card has a monthly limit of 2,000 EUR. Report a lost card to finance on the same day.",
	"finance/receipts-q3.csv": "trip, office, approved_on, receipt_on\nT-118, Lisbon, 2026-07-02, 2026-08-14\nT-131, Madrid, 2026-08-20, 2026-10-02",
	"people/org-chart.md": "Marta Reis: regional finance lead for Lisbon and Madrid. Rui Matos: finance lead for Porto until 31 October.",
	"people/role-changes.md": "Ines Duarte becomes finance lead for Porto on 1 November and replaces Rui Matos.",
	"people/onboarding.md": "A new employee gets a laptop on day one and a buddy for the first 30 days. Payroll needs the bank form by the 15th.",
	"people/time-off.md": "Every employee has 25 days of paid leave a year. Up to 5 unused days move to the next year, until 31 March.",
	"people/remote-work.md": "Employees can work from another country for up to 30 days a year. Tell the people team two weeks before.",
	"people/training.md": "Each employee has a training budget of 1,200 EUR a year. It covers courses, books and exam fees.",
	"legal/contract-signing.md": "Contracts over 50,000 EUR need two signatures: the regional finance lead and a director.",
	"legal/data-retention.md": "Invoices and expense reports are kept for 10 years. Travel requests are deleted after 24 months.",
	"legal/nda-template.md": "The standard confidentiality term is three years from the date of signature.",
	"engineering/on-call.md": "The on-call engineer answers within 15 minutes. A week on call is paid with 300 EUR.",
	"engineering/laptop-policy.md": "Laptops are replaced every 4 years. A second monitor is available on request.",
	"engineering/access-requests.md": "The owner of a system approves each access request. Access ends on the last working day.",
};

const row = (
	id: number,
	category: CategoryId,
	question: string,
	expected: string,
	answer: string,
	sources: readonly string[],
	wrong?: string,
): SampleQuestion => ({ id, category, question, expected, answer, sources, wrong });
const gap = (id: number, question: string, wrong?: string) => row(id, "not_covered", question, "The documents do not say.", REFUSAL, [], wrong);

export const QUESTIONS: readonly SampleQuestion[] = [
	row(1, "fact", "How many days of paid leave does an employee have each year?", "25 days.", "Every employee has **25 days** of paid leave a year.", [
		"people/time-off.md",
	]),
	row(2, "numbers", "What is the daily meal allowance on a business trip?", "45 EUR a day.", "The daily meal allowance is **45 EUR**.", [
		"finance/travel-policy.md",
	]),
	row(
		3,
		"multi_hop",
		"Which offices does the approver of the Madrid Q3 report lead?",
		"Lisbon and Madrid. Marta Reis approved the report.",
		"Marta Reis approved the Madrid report, the finance lead for **Lisbon and Madrid**.",
		["finance/madrid-q3-expenses.md", "people/org-chart.md"],
		"Marta Reis approved the Madrid Q3 report. The passages do not name the offices of Marta Reis.",
	),
	row(4, "fact", "Who approves an access request?", "The owner of the system.", "The **owner of the system** approves each access request.", [
		"engineering/access-requests.md",
	]),
	gap(5, "What is the parking policy of the Lisbon office?"),
	row(
		6,
		"multi_hop",
		"Which approvers signed expense reports for more than one office?",
		"Only Marta Reis, for Lisbon and Madrid.",
		"Only **Marta Reis** did, for Lisbon and Madrid.",
		["finance/travel-approvals.md", "finance/madrid-q3-expenses.md"],
		"Marta Reis signed the Lisbon report and Rui Matos signed the Porto report, so no approver signed for two offices.",
	),
	row(
		7,
		"fact",
		"How long is the standard confidentiality term?",
		"Three years from signature.",
		"The standard term is **three years** from the date of signature.",
		["legal/nda-template.md"],
	),
	row(8, "numbers", "What is the monthly limit of a company card?", "2,000 EUR.", "A company card has a monthly limit of **2,000 EUR**.", [
		"finance/credit-cards.md",
	]),
	row(
		9,
		"fact",
		"What does payroll need from a new employee, and by when?",
		"The bank form, by the 15th.",
		"Payroll needs the **bank form by the 15th** of the month.",
		["people/onboarding.md"],
		"A new employee gets a laptop on day one and a buddy for the first 30 days.",
	),
	gap(10, "Which airline does the company prefer?"),
	row(11, "fact", "How often are laptops replaced?", "Every 4 years.", "Laptops are replaced **every 4 years**.", ["engineering/laptop-policy.md"]),
	row(
		12,
		"multi_hop",
		"How did travel spend per person in Lisbon change from Q2 to Q3?",
		"It rose from 1,190 EUR to 1,535 EUR for each of the 12 people.",
		"Travel spend rose from 1,190 EUR to **1,535 EUR per person**.",
		["finance/lisbon-q2-expenses.md", "finance/lisbon-q3-expenses.md"],
		"Travel spend in Lisbon was 18,420 EUR in Q3. The passages do not give the spend per person.",
	),
	gap(13, "Does the company pay for a gym membership?"),
	row(
		14,
		"numbers",
		"How much is the training budget of each employee?",
		"1,200 EUR a year.",
		"Each employee has **1,200 EUR a year** for courses, books and exam fees.",
		["people/training.md"],
	),
	row(
		15,
		"numbers",
		"From which amount does an expense need a receipt?",
		"Over 25 EUR.",
		"A receipt is required for every expense **over 25 EUR**.",
		["finance/expense-policy.md"],
		"Every expense needs a receipt within 30 days.",
	),
	row(16, "fact", "When does access to a system end for someone who leaves?", "On the last working day.", "Access ends on the **last working day**.", [
		"engineering/access-requests.md",
	]),
	row(
		17,
		"multi_hop",
		"What did the Lisbon office spend on travel in Q3, and who approved it?",
		"18,420 EUR. Marta Reis approved it.",
		"The Lisbon office spent **18,420 EUR** on travel in Q3, and **Marta Reis** approved it.",
		["finance/lisbon-q3-expenses.md", "finance/travel-approvals.md"],
		"The Lisbon office spent 18,420 EUR on travel in Q3. The passages do not name the regional finance lead who approved it.",
	),
	gap(18, "What is the revenue target for next year?"),
	row(
		19,
		"multi_hop",
		"Which trips were approved before their receipts arrived?",
		"T-118 and T-131.",
		"**T-118** in Lisbon and **T-131** in Madrid were approved before their receipts arrived.",
		["finance/receipts-q3.csv", "finance/expense-policy.md"],
		"Trip T-118 was approved on 2 July. The passages show no other trip.",
	),
	row(20, "fact", "How fast must the on-call engineer answer?", "Within 15 minutes.", "The on-call engineer answers **within 15 minutes**.", [
		"engineering/on-call.md",
	]),
	row(21, "numbers", "What is the highest hotel price for one night?", "160 EUR.", "Hotels can cost up to **160 EUR a night**.", ["finance/travel-policy.md"]),
	gap(22, "How many people work in the Madrid office?", "The Madrid office has 12 people."),
	row(
		23,
		"numbers",
		"Which vendors did the Lisbon office pay twice in Q3?",
		"Atlas Print, 640 EUR on 4 and 19 August.",
		"The Lisbon office paid **Atlas Print** twice: 640 EUR on 4 August and again on 19 August.",
		["finance/invoices-q3.csv"],
		"The passages show no vendor that was paid twice. Vendors are paid within 30 days.",
	),
	row(
		24,
		"fact",
		"What does a new vendor need before the first payment?",
		"A tax form and one approval from finance.",
		"A new vendor needs a **tax form** and **one approval** from finance.",
		["finance/vendors.md"],
	),
	row(
		25,
		"multi_hop",
		"Who must sign a contract of 60,000 EUR for the Madrid office?",
		"Marta Reis and a director.",
		"It needs two signatures: **Marta Reis**, the regional finance lead, and **a director**.",
		["legal/contract-signing.md", "people/org-chart.md"],
	),
	gap(26, "What is the dress code for client visits?"),
	row(
		27,
		"numbers",
		"How much did Porto spend over its Q3 budget?",
		"1,850 EUR over.",
		"Porto spent 13,850 EUR of a 12,000 EUR budget, so **1,850 EUR over**.",
		["finance/office-budgets.csv"],
		"Porto spent 9,650 EUR on travel in Q3. The passages do not give its budget.",
	),
	row(28, "fact", "How long are invoices kept?", "10 years.", "Invoices are kept for **10 years**.", ["legal/data-retention.md"]),
	row(29, "numbers", "How much is a week on call paid?", "300 EUR.", "A week on call is paid with **300 EUR**.", ["engineering/on-call.md"]),
	gap(30, "Which insurance covers a cancelled trip?"),
	row(
		31,
		"multi_hop",
		"Which offices went over budget in Q3, and who approved it?",
		"Porto, approved by Rui Matos, and Madrid, approved by Marta Reis.",
		"**Porto** (Rui Matos) and **Madrid** (Marta Reis) went over budget in Q3.",
		["finance/office-budgets.csv", "finance/porto-q3-expenses.md", "finance/madrid-q3-expenses.md"],
		"Porto went over its Q3 budget. Rui Matos approved its report.",
	),
	row(32, "fact", "How long can someone work from another country?", "Up to 30 days a year.", "Up to **30 days a year**, with two weeks of notice.", [
		"people/remote-work.md",
	]),
	row(
		33,
		"multi_hop",
		"Who approves a 700 EUR trip from the Lisbon office?",
		"Marta Reis, before it is booked.",
		"Trips over 500 EUR need the regional finance lead, so **Marta Reis** approves it before it is booked.",
		["finance/travel-approvals.md", "people/org-chart.md"],
	),
	row(
		34,
		"numbers",
		"How many unused leave days move to the next year?",
		"Up to 5, until 31 March.",
		"Up to **5 days** move to the next year, and they expire on 31 March.",
		["people/time-off.md"],
		"Every employee has 25 days of paid leave a year, and unused days move to the next year.",
	),
	gap(35, "What is the wifi password of the Porto office?"),
	row(36, "numbers", "From which amount does a contract need two signatures?", "Over 50,000 EUR.", "Contracts **over 50,000 EUR** need two signatures.", [
		"legal/contract-signing.md",
	]),
	row(
		37,
		"multi_hop",
		"Who replaced the finance lead that approved the Porto conference?",
		"Ines Duarte, on 1 November.",
		"**Ines Duarte** replaced Rui Matos, who approved it, on 1 November.",
		["finance/porto-q3-expenses.md", "people/role-changes.md"],
		"Rui Matos approved the Porto conference and leads finance for Porto.",
	),
	row(38, "fact", "What happens when a company card is lost?", "Report it to finance on the same day.", "Report it to finance **on the same day**.", [
		"finance/credit-cards.md",
	]),
	row(
		39,
		"fact",
		"When does a flight have to be in economy class?",
		"When it is shorter than 6 hours.",
		"Flights **under 6 hours** are in economy class.",
		["finance/travel-policy.md"],
		"Hotels can cost up to 160 EUR a night, and the regional finance lead approves flights.",
	),
	row(
		40,
		"multi_hop",
		"When are the travel requests of the Lisbon Q3 trips deleted?",
		"24 months after the request.",
		"Travel requests are deleted **after 24 months**, while the expense report stays for 10 years.",
		["legal/data-retention.md", "finance/lisbon-q3-expenses.md"],
	),
];
