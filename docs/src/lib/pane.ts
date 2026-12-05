import { Pane } from "tweakpane";
import * as EssentialsPlugin from "@tweakpane/plugin-essentials";

// Demo controls, mounted in the layout's sidebar (pages provide <div slot="sidebar" id="pane">).
// Light/dark colours follow the page theme via CSS vars in Layout.astro.
export function createPane(title = "Settings") {
  const container = document.getElementById("pane") ?? undefined;
  const pane = new Pane({ title, container });
  pane.registerPlugin(EssentialsPlugin);
  return pane;
}
