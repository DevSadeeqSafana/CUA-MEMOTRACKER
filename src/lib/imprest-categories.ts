// What an imprest expense was for (retirement entry classification).
// Kept in its own module so client components can import it without the database code.
export const IMPREST_CATEGORIES = [
    'Cleaning & Sanitation',
    'Repairs & Maintenance',
    'Utilities (Water, Gas, Power)',
    'Toiletries & Supplies',
    'Food & Refreshments',
    'Transport',
    'Stationery & Printing',
    'Other',
] as const;
