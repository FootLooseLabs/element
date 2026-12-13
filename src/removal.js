import { DOMComponentRegistry } from "./dom_component_registry.js";

/**
 * When a component leaves the page — and only then.
 *
 * A component renders by putting its markup where its element was: its first render swaps the element for the markup
 * (dom_renderer __patchDOMCompletely), and from then on it is known by that markup ([data-component=uid]). So the
 * element's own disconnect, which the browser reports at that swap, says nothing of the component; and when the
 * markup is taken out of the page, the browser reports nothing at all. Here:
 *
 *   - the swap of the first render is not a removal: disconnectedCallback is not called for it;
 *   - the component is removed when, after the changes that took its markup out, no node of its uid is in the
 *     document — a re-render puts a node of the same uid back, and a kept child (childscope) is moved, in the same
 *     task, so neither is a removal;
 *   - then its disconnectedCallback is called, once — as documented: "called when removed from DOM" — through its
 *     whole class chain (a subclass's teardown calling super reaches each), and what the framework holds for it is let
 *     go: its store subscriptions, its registry entry. A removed component renders no more.
 */

const watched = new Map();   // uid → component, while its markup is in the page
let observer = null;

/** Its disconnectedCallback, as it declares or inherits it, called only at its removal (see above) — installed once per composed class. */
export function installRemoval(cls) {
    const proto = cls.prototype;
    if (Object.hasOwn(proto, "__removalInstalled")) return;
    const declared = proto.disconnectedCallback;
    Object.defineProperty(proto, "disconnectedCallback", {
        configurable: true, writable: true,
        value: function disconnectedCallback() {
            if (this._swappingForRender) return;                         // its first render: its element gives its place to its markup
            if (this.__removing) return declared?.call(this);            // a subclass's teardown calling super
            if (this.__removed) return;                                  // once
            this.__removed = this.__removing = true;
            try { return declared?.call(this); }
            finally { this.__removing = false; letGo(this); }
        },
    });
    Object.defineProperty(proto, "__removalInstalled", { value: true });
}

/** Its markup is in the page: watched, until no node of its uid is. */
export function watchRemoval(component) {
    if (component.__removed) return;
    watched.set(String(component.uid), component);
    if (observer || typeof MutationObserver === "undefined") return;
    observer = new MutationObserver(removedFrom);
    observer.observe(document, { childList: true, subtree: true });
}

function removedFrom(records) {
    const gone = new Set();
    for (const record of records) {
        for (const node of record.removedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.hasAttribute("data-component")) gone.add(node.getAttribute("data-component"));
            node.querySelectorAll("[data-component]").forEach((el) => gone.add(el.getAttribute("data-component")));
        }
    }
    for (const uid of gone) {
        const component = watched.get(uid);
        if (!component || component._getDomNode()) continue;            // moved, or re-rendered: still in the page
        try { component.disconnectedCallback(); }
        catch (e) { console.error(`Muffin [${component.domElName}]: disconnectedCallback threw —`, e); letGo(component); }
    }
}

/** What the framework holds for a removed component, let go. */
function letGo(component) {
    component.__removed = true;
    watched.delete(String(component.uid));
    for (const stop of component._storeUnsubs ?? []) stop();
    component._storeUnsubs = [];
    DOMComponentRegistry.forget(component);
}
