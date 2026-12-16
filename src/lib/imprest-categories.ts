// Imprest expense heads: what an imprest expense was spent on (retirement entry
// classification). Taken from the Accountant's template, "Individual Expenses Head
// Report" (docs/resources/Expenses Head Report PER SEMESTER.pdf), in the same sections and order.
// Kept in its own module so client components can import it without the database code.

export const IMPREST_EXPENSE_SECTIONS = [
    {
        key: 'A',
        title: 'Hostel Expenses',
        heads: [
            'Hostel Utilities (Electricity, Water, Diesel)',
            'Hostel Maintenance & Repairs',
            'Hostel Cleaning & Sanitation',
            'Hostel Security Services',
            'Hostel Consumables & Sundries',
        ],
    },
    {
        key: 'B',
        title: 'Other Operating Expenses',
        heads: [
            'Administrative Expenses',
            'ICT & Internet Services',
            'Academic & Student Support',
            'General Maintenance (Non-Hostel)',
            'Other Operating Expenses',
        ],
    },
] as const;

/** Every expense head, in report order (S/N 1 to 10). */
export const IMPREST_CATEGORIES: readonly string[] = IMPREST_EXPENSE_SECTIONS.flatMap(s => [...s.heads]);
