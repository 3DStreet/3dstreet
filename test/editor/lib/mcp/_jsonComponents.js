// Multi-property components on the placement harness's elements, as A-Frame
// treats them: getAttribute(name) is an object, setAttribute(name, property,
// value) sets one property, removeAttribute(name) removes the component. The
// value is kept as JSON on the DOM attribute. `AFRAME.components[name]` gets a
// schema whose properties stringify as themselves, which is what entityupdate
// reads to set and undo one property.

export function registerJsonComponents(names) {
  for (const name of names) {
    globalThis.AFRAME.components[name] = {
      isSingleProperty: false,
      schema: new Proxy(
        {},
        { get: () => ({ type: 'string', stringify: (v) => v }) }
      )
    };
  }
}

export function withJsonComponents(el, names) {
  const set = el.setAttribute.bind(el);
  const get = el.getAttribute.bind(el);
  const read = (name) => {
    const raw = get(name);
    if (raw === null) return null;
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  el.setAttribute = (name, a, b) => {
    if (!names.includes(name)) return set(name, a);
    if (typeof a === 'string' && b !== undefined) {
      return set(name, JSON.stringify({ ...(read(name) || {}), [a]: b }));
    }
    if (a && typeof a === 'object') {
      return set(name, JSON.stringify({ ...(read(name) || {}), ...a }));
    }
    return set(name, a ?? '');
  };
  el.getAttribute = (name) => {
    if (name === 'visible') return el.object3D.visible;
    return names.includes(name) ? read(name) : get(name);
  };
  const getDOM = el.getDOMAttribute.bind(el);
  el.getDOMAttribute = (name) =>
    names.includes(name) ? read(name) : getDOM(name);
  return el;
}
