/** Rótulo do marcador como nó de texto: o Leaflet trata string como HTML, e o nome vem do usuário. */
export function mapLabel(index: number, label: string): HTMLElement {
  const el = document.createElement("span");
  el.textContent = `${index + 1}. ${label}`;
  return el;
}
