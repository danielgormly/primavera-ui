let globalIndex = 0;

export class PrimaveraMiniCal {
  id: string;
  container?: HTMLElement;
  root?: HTMLDivElement;
  destroyed = false;
  constructor() {
    this.id = `primavera-minical-${globalIndex}`;
    globalIndex++;
  }
  mount = (container: HTMLElement) => {
    if (this.destroyed) throw new Error("PrimaveraMiniCal can't be mounted after cleanUp()");
    this.container = container;
    this.root = document.createElement("div");
    this.root.id = this.id;
    this.root.className = "primavera-minical";
    container.appendChild(this.root);
  };
  cleanUp = () => {
    if (this.destroyed) return;
    this.destroyed = true;
    this.root?.remove();
    this.root = undefined;
    this.container = undefined;
  };
}
