import "../styles/inspect-plot.css";

// One tab stop per plot. Sort in reading order so even coincident points are reachable.
function inspect(svg: SVGSVGElement) {
  // A mark with the class "out" is hidden, for now, by the Levels menu.
  const read = () => Array.from(svg.querySelectorAll<SVGCircleElement | SVGRectElement>("[data-reading]:not(.out)")).map(mark => {
    const [x, y] = mark instanceof SVGCircleElement
      ? [mark.cx.baseVal.value, mark.cy.baseVal.value]
      : [mark.x.baseVal.value + mark.width.baseVal.value / 2, mark.y.baseVal.value + mark.height.baseVal.value / 2];
    return { x, y, label: mark.dataset.reading! };
  }).sort((a, b) => a.x - b.x || b.y - a.y);
  let points = read();
  if (!points.length) return;

  const axis = svg.querySelector<SVGLineElement>(".plot-axis");
  const guides = document.createElementNS("http://www.w3.org/2000/svg", "path");
  guides.setAttribute("class", "reading-guides");
  const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ring.setAttribute("class", "reading-ring");
  ring.setAttribute("r", "9");
  const tip = document.createElement("div");
  tip.className = "plot-reading";
  tip.setAttribute("aria-hidden", "true");
  const name = document.createElement("strong");
  const value = document.createElement("span");
  tip.append(name, value);
  let index = 0;
  let pinned = false;
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "slider");
  svg.setAttribute("aria-valuemin", "1");
  svg.setAttribute("aria-valuemax", String(points.length));
  function select(i: number) {
    index = i;
    svg.setAttribute("aria-valuenow", String(i + 1));
    svg.setAttribute("aria-valuetext", points[i].label);
  }
  select(0);

  let cachedCtm: DOMMatrix | null = null;
  let cachedInv: DOMMatrix | null = null;
  const clearCtm = () => { cachedCtm = null; cachedInv = null; };
  const readCtm = () => {
    if (!cachedCtm) {
      cachedCtm = svg.getScreenCTM();
      cachedInv = cachedCtm ? cachedCtm.inverse() : null;
    }
    return cachedCtm;
  };
  function hide() {
    pinned = false;
    guides.remove();
    ring.remove();
    tip.remove();
  }
  function show(i: number) {
    const matrix = readCtm();
    if (!matrix) return;
    select(i);
    const point = points[i];
    ring.setAttribute("cx", String(point.x));
    ring.setAttribute("cy", String(point.y));
    if (axis) {
      guides.setAttribute("d", `M${axis.x1.baseVal.value},${point.y} H${point.x} V${axis.y1.baseVal.value}`);
      axis.after(guides);
    }
    svg.append(ring);
    const [title, details] = point.label.split("\n");
    name.textContent = title;
    value.textContent = details;
    if (!tip.isConnected) document.body.append(tip);
    const { x, y } = new DOMPoint(point.x, point.y).matrixTransform(matrix);
    const left = Math.min(innerWidth - tip.offsetWidth - 12, x - tip.offsetWidth / 2);
    tip.style.left = scrollX + Math.max(12, left) + "px";
    tip.style.top = scrollY + (y > tip.offsetHeight + 24 ? y - tip.offsetHeight - 16 : y + 16) + "px";
  }
  function nearest(event: MouseEvent) {
    const matrix = readCtm();
    if (!matrix || !cachedInv) return -1;
    const cursor = new DOMPoint(event.clientX, event.clientY).matrixTransform(cachedInv);
    let distance = (28 / matrix.a) ** 2;
    let hit = -1;
    points.forEach(({ x, y }, i) => {
      const d = (x - cursor.x) ** 2 + (y - cursor.y) ** 2;
      if (d < distance) { distance = d; hit = i; }
    });
    return hit;
  }
  svg.addEventListener("pointermove", event => {
    if (pinned || event.pointerType === "touch") return;
    const hit = nearest(event);
    if (hit < 0) hide();
    else if (index !== hit || !tip.isConnected) show(hit);
  });
  svg.addEventListener("pointerleave", () => { clearCtm(); if (!pinned) hide(); });
  svg.addEventListener("click", event => {
    clearCtm();
    const hit = nearest(event);
    if (hit < 0 || (pinned && hit === index)) return hide();
    svg.focus({ preventScroll: true });
    pinned = true;
    show(hit);
  });
  svg.addEventListener("focus", () => {
    clearCtm();
    if (svg.matches(":focus-visible")) { pinned = true; show(index); }
  });
  svg.addEventListener("keydown", event => {
    if (event.key === "Escape") return hide();
    const keys: Record<string, number> = {
      ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1,
      Home: 0, End: points.length - 1,
    };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    pinned = true;
    show(Math.max(0, Math.min(points.length - 1, keys[event.key])));
  });
  svg.addEventListener("blur", hide);
  svg.addEventListener("marks-changed", () => {
    const next = read();
    hide();
    if (!next.length) return;
    points = next;
    svg.setAttribute("aria-valuemax", String(points.length));
    select(0);
  });
  window.addEventListener("scroll", clearCtm, { passive: true });
  window.addEventListener("resize", () => { clearCtm(); hide(); });
}

document.querySelectorAll<SVGSVGElement>("svg[data-inspect]").forEach(inspect);
