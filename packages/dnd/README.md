# @primavera-ui/dnd

Virtualised drag-and-drop list with multi-selection, keyboard support and optimistic updates. Ships as a native web component, plus an optional Solid 2.x component.

[Docs & demo](https://danielgormly.github.io/primavera-ui/dnd)

```bash
npm install @primavera-ui/dnd
```

## Web component

```js
import { register, DndSource } from "@primavera-ui/dnd";
register();

const items = [
  { key: "1", label: "Item 1" },
  { key: "2", label: "Item 2" },
  { key: "3", label: "Item 3" },
];
const keyIndex = new Map(items.map((i) => [i.key, i]));

const source = new DndSource({
  getKey: (item) => item.key,
  getOrder: () => items.map((i) => i.key),
  getItem: (key) => keyIndex.get(key),
});

const el = document.querySelector("primavera-dnd");
el.setSource(source);
el.setRenderer({
  mount(key, item, container) {
    container.textContent = item.label;
    return () => {};
  },
});
```

## Solid 2.x

```js
import { Dnd } from "@primavera-ui/dnd/solid";
```

Requires `solid-js` and `@solidjs/web` (v2) as peer dependencies; they're optional if you only use the web component.

MIT © Daniel Gormly
