import type { ReactNode } from 'react';

/** The title of a panel, with a fine line running out behind it as behind the headings of the menus. */
export const Head = ({ children }: { children: ReactNode }) =>
  <header className="desk-head">{typeof children === 'string' ? <span className="desk-title">{children}</span> : children}</header>;
