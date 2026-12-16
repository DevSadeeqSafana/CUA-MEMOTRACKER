'use client';

import { createPortal } from 'react-dom';

/**
 * Renders a modal at the end of <body>. A `fixed` overlay rendered deep in the page is
 * trapped by any ancestor that creates a stacking context (z-index, transform, filter,
 * backdrop-filter), and then shows under the sidebar and the top bar. Portalling avoids that.
 */
export default function ModalPortal({ children }: { children: React.ReactNode }) {
    if (typeof document === 'undefined') return null;
    return createPortal(children, document.body);
}
