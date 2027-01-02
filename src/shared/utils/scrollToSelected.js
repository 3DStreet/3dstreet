/**
 * Scrolls a list just enough to show its selected item. Unlike
 * scrollIntoView it never moves anything but the list itself.
 */
export function scrollToSelected(list, selector) {
  const item = list?.querySelector(selector);
  if (!item) return;
  const listBox = list.getBoundingClientRect();
  const itemBox = item.getBoundingClientRect();
  if (itemBox.top < listBox.top) {
    list.scrollTop -= listBox.top - itemBox.top;
  } else if (itemBox.bottom > listBox.bottom) {
    list.scrollTop += itemBox.bottom - listBox.bottom;
  }
}
