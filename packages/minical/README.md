# @primavera-ui/minical

DOM-backed vanilla JS mini calendar. Placeholder: it mounts an empty element for now.

```bash
npm install @primavera-ui/minical
```

```js
import { PrimaveraMiniCal } from "@primavera-ui/minical";

const minical = new PrimaveraMiniCal();
minical.mount(document.getElementById("minical"));

// later:
minical.cleanUp();
```

MIT © Daniel Gormly
