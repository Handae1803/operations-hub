export function keepTabInView(container: HTMLElement, selected: HTMLElement) {
  const outer = container.getBoundingClientRect();
  const inner = selected.getBoundingClientRect();
  if (inner.left < outer.left) container.scrollLeft += inner.left - outer.left;
  else if (inner.right > outer.right) container.scrollLeft += inner.right - outer.right;
}
