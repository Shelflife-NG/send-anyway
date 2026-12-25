// Minimal declaration for the only React DOM API this project imports.
declare module "react-dom" {
  import type { ReactNode, ReactPortal } from "react";
  export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: null | string): ReactPortal;
}
