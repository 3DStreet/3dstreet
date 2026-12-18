// Browser page translators (Edge, Chrome, Google Translate extensions) swap
// text nodes React rendered for <font> wrappers of their own. React still
// holds the original nodes, so its next removeChild/insertBefore names a node
// whose parent is no longer the one React expects, the DOM throws
// NotFoundError, and the whole app falls to the error boundary.
// See https://github.com/facebook/react/issues/11538.
//
// Both patches only skip calls that would throw anyway: when the node is
// where the caller says, the original runs unchanged. The cost is that a
// translated text node React meant to replace can linger until the next
// render of that spot, which beats a crash.
export function installTranslateGuard(NodeClass = globalThis.Node) {
  const proto = NodeClass?.prototype;
  if (!proto || proto.__translateGuardInstalled) return;
  proto.__translateGuardInstalled = true;

  const originalRemoveChild = proto.removeChild;
  proto.removeChild = function (child) {
    if (child && child.parentNode !== this) return child;
    return originalRemoveChild.apply(this, arguments);
  };

  const originalInsertBefore = proto.insertBefore;
  proto.insertBefore = function (newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) return newNode;
    return originalInsertBefore.apply(this, arguments);
  };
}

installTranslateGuard();
