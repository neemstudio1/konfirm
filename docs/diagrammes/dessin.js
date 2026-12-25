// Trace les liens à angle droit entre les boîtes, une fois la mise en page faite par le navigateur.
const NS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("traits");
const R = (id) => {
  const b = document.getElementById(id);
  return { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
};
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const horiz = (c) => c === "g" || c === "d";

// Points d'accroche : répartis sur chaque côté, dans l'ordre de l'autre bout (moins de croisements).
const cotes = {};
LIENS.forEach((l) => {
  for (const [t, c, autre, f] of [[l.de, l.sd, l.vers, "fd"], [l.vers, l.sv, l.de, "fv"]]) {
    if (l[f] !== undefined) continue;
    (cotes[t + c] ??= []).push({ l, f, autre, c });
  }
});
Object.values(cotes).forEach((liste) => {
  liste.sort((a, b) => {
    const ca = centre(R(a.autre)), cb = centre(R(b.autre));
    return horiz(a.c) ? ca.y - cb.y : ca.x - cb.x;
  });
  liste.forEach((p, i) => (p.l[p.f] = (i + 1) / (liste.length + 1)));
});

function accroche(t, c, f) {
  const r = R(t);
  if (c === "g") return { x: r.x, y: r.y + r.h * f, d: { x: -1, y: 0 } };
  if (c === "d") return { x: r.x + r.w, y: r.y + r.h * f, d: { x: 1, y: 0 } };
  if (c === "h") return { x: r.x + r.w * f, y: r.y, d: { x: 0, y: -1 } };
  return { x: r.x + r.w * f, y: r.y + r.h, d: { x: 0, y: 1 } };
}

function chemin(a, b, l) {
  // a et b : points d'accroche ; l.via : x (côtés horizontaux) ou y (côtés verticaux) du couloir.
  // l.y / l.x : force une ligne droite à cette hauteur / abscisse (le point d'accroche glisse).
  if (l.route) {
    // Couloirs imposés : valeurs alternées x / y, en partant de l'axe de sortie de a.
    const pts = [a];
    let cur = a, axe = horiz(l.sd) ? "x" : "y";
    for (const v of l.route) {
      cur = axe === "x" ? { x: v, y: cur.y } : { x: cur.x, y: v };
      pts.push(cur);
      axe = axe === "x" ? "y" : "x";
    }
    if (horiz(l.sv) && axe === "y") pts.push({ x: cur.x, y: b.y });
    if (!horiz(l.sv) && axe === "x") pts.push({ x: b.x, y: cur.y });
    pts.push(b);
    return pts;
  }
  if (horiz(l.sd) && horiz(l.sv)) {
    if (l.y !== undefined) { a.y = b.y = l.y; return [a, b]; }
    const x = l.via ?? (a.x + b.x) / 2;
    return [a, { x, y: a.y }, { x, y: b.y }, b];
  }
  if (!horiz(l.sd) && !horiz(l.sv)) {
    if (l.x !== undefined) { a.x = b.x = l.x; return [a, b]; }
    const y = l.via ?? (a.y + b.y) / 2;
    return [a, { x: a.x, y }, { x: b.x, y }, b];
  }
  // Côtés mixtes : un coude.
  if (horiz(l.sd)) return [a, { x: b.x, y: a.y }, b];
  return [a, { x: a.x, y: b.y }, b];
}

function el(nom, attrs, parent = svg) {
  const n = document.createElementNS(NS, nom);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  parent.appendChild(n);
  return n;
}

function texte(x, y, t, classe, ancre = "start") {
  const n = el("text", { x, y, class: classe, "text-anchor": ancre });
  n.textContent = t;
  return n;
}

function carte(p, t) {
  // Cardinalité près du bout, à l'extérieur de la boîte, au-dessus ou à droite du trait.
  if (!t) return;
  if (p.d.x) texte(p.x + p.d.x * 10, p.y - 7, t, "card", p.d.x > 0 ? "start" : "end");
  else texte(p.x + 8, p.y + p.d.y * 10 + (p.d.y > 0 ? 12 : -2), t, "card");
}

function losange(p) {
  const L = 18, W = 6, { x, y } = p, dx = p.d.x, dy = p.d.y;
  const pts = [[x, y], [x + dx * L / 2 - dy * W, y + dy * L / 2 + dx * W], [x + dx * L, y + dy * L], [x + dx * L / 2 + dy * W, y + dy * L / 2 - dx * W]];
  el("polygon", { points: pts.map((q) => q.join(",")).join(" "), fill: "#1d1d1d" });
}

const milieux = {};
LIENS.forEach((l) => {
  const a = accroche(l.de, l.sd, l.fd), b = accroche(l.vers, l.sv, l.fv);
  const pts = chemin(a, b, l);
  el("polyline", { points: pts.map((p) => `${p.x},${p.y}`).join(" "), fill: "none", stroke: "#1d1d1d", "stroke-width": 1.6 });
  if (l.genre === "compo") losange(a);
  carte(l.genre === "compo" ? { ...a, x: a.x + a.d.x * 14, y: a.y + a.d.y * 14 } : a, l.cd);
  carte(b, l.cv);
  // Nom du lien au milieu du plus long segment.
  let best = 0, m = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
    if (len > best) { best = len; m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2, h: pts[i].y === pts[i + 1].y, x1: Math.min(pts[i].x, pts[i + 1].x), x2: Math.max(pts[i].x, pts[i + 1].x) }; }
  }
  milieux[l.id] = m;
  if (l.nom && m) {
    const court = m.h && best < 170;  // segment court : le nom passe sous le trait, loin des cardinalités
    const t = m.h ? texte(m.x, court ? m.y + 17 : m.y - 7, l.nom, "etiq", "middle") : texte(m.x + 7, m.y, l.nom, "etiq", "start");
    const bb = t.getBBox();
    const fond = el("rect", { x: bb.x - 3, y: bb.y - 1, width: bb.width + 6, height: bb.height + 2, fill: "#faf6ee" });
    svg.insertBefore(fond, t);
  }
});

ATTACHES.forEach(({ table, lien }) => {
  const m = milieux[lien], r = R(table);
  if (!m) return;
  // Si le trait passe au-dessus ou au-dessous de la table, le pointillé tombe droit depuis son milieu.
  const cx = r.x + r.w / 2;
  const x = m.h && cx > m.x1 + 20 && cx < m.x2 - 20 ? cx : Math.min(Math.max(m.x, r.x + 20), r.x + r.w - 20);
  if (x === cx) m.x = cx;
  const y = m.y < r.y ? r.y : r.y + r.h;
  const pts = x === m.x ? [[x, y], [m.x, m.y]] : [[x, y], [x, (y + m.y) / 2], [m.x, (y + m.y) / 2], [m.x, m.y]];
  el("polyline", { points: pts.map((p) => p.join(",")).join(" "), fill: "none", stroke: "#5c6b16", "stroke-width": 1.6, "stroke-dasharray": "7 5" });
});
