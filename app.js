'use strict';
(function () {
    const maps = window.SCIENCE_MAPS, results = window.SCIENCE_RESULTS, samples = window.SCIENCE_PAPERS;
    const $ = id => document.getElementById(id);
    if (!maps || !results || !samples) { $('load-error').hidden = false; return; }

    /* ---------- Shared names and helpers ---------- */
    const MODELS = maps.models, AREAS = maps.areas;
    const PERIODS = ['2000–04', '2005–09', '2010–14', '2015–19', '2020–24'];
    const PERIOD_START = [2000, 2005, 2010, 2015, 2020];
    // OpenAlex Field IDs run from 11 to 36, in the order of AREAS.
    const areaId = i => String(i + 11);
    const SHORT = {
        'Agricultural and Biological Sciences': 'Agricultural & Biol.',
        'Arts and Humanities': 'Arts & Humanities',
        'Biochemistry, Genetics and Molecular Biology': 'Biochemistry & Genetics',
        'Business, Management and Accounting': 'Business & Mgmt.',
        'Chemical Engineering': 'Chemical Eng.',
        'Earth and Planetary Sciences': 'Earth & Planetary',
        'Economics, Econometrics and Finance': 'Economics & Finance',
        'Environmental Science': 'Environmental Sci.',
        'Immunology and Microbiology': 'Immunology & Microbiol.',
        'Materials Science': 'Materials',
        'Pharmacology, Toxicology and Pharmaceutics': 'Pharmacology & Toxicol.',
        'Physics and Astronomy': 'Physics & Astronomy'
    };
    const short = i => SHORT[AREAS[i]] || AREAS[i];
    // What each model was trained to do, as grouped in the article.
    const FAMILIES = [['Learn from citations', 0, 3], ['Compare texts', 3, 6], ['Predict words', 6, 10]];
    // OpenAlex domains. Each one is a colour family and each area keeps one shade in every view.
    const DOMAINS = [
        ['Physical Sciences', [15, 16, 17, 19, 21, 22, 23, 25, 26, 31], 170, 194],
        ['Life Sciences', [11, 13, 24, 28, 30], 78, 118],
        ['Health Sciences', [27, 29, 34, 35, 36], 330, 352],
        ['Social Sciences', [12, 14, 18, 20, 32, 33], 262, 292]
    ];
    const SHADES = [];
    for (const [, ids, h0, h1] of DOMAINS) ids.forEach((id, i) => {
        SHADES[id - 11] = `hsl(${Math.round(h0 + (h1 - h0) * i / (ids.length - 1))} 62% ${[28, 52, 38, 60, 45][i % 5]}%)`;
    });
    const pct = (x, d = 1) => (100 * x).toFixed(d) + '%';
    const count = n => Math.round(n).toLocaleString('en-US');
    const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
    const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    function el(tag, props, ...children) {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(props || {})) {
            if (k === 'class') node.className = v;
            else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
            else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
        }
        node.append(...children.flat().filter(c => c !== null && c !== undefined));
        return node;
    }
    function svg(tag, attrs, text) {
        const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const k in attrs) node.setAttribute(k, attrs[k]);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /* ---------- State ---------- */
    const DEFAULTS = { period: 4, area: 16, a: 0, b: 3, papers: 0 };
    const state = { ...DEFAULTS };
    let hover = null; // 0-25: area centre. 26 onwards: sample paper.
    let pinned = null; // a sample paper that stays marked while the models change
    let spot = null; // an area picked out from the colour legend

    const filters = { k: '25', sort: 'match', lag: '20' };
    const sections = ['maps', 'ten-maps', 'results', 'figures', 'found', 'method', 'files'];
    function readHash(hash = location.hash.slice(1)) {
        const q = new URLSearchParams(hash);
        Object.assign(state, DEFAULTS);
        pinned = hover = spot = null;
        const limit = { period: 4, area: 25, a: 9, b: 9, papers: 2 };
        for (const k in limit) {
            const raw = q.get(k);
            if (raw !== null && /^\d+$/.test(raw) && +raw <= limit[k]) state[k] = +raw;
        }
        if (state.a === state.b) state.b = (state.a + 1) % MODELS.length;
        const number = q.get('paper');
        if (state.papers && /^\d+$/.test(number) && +number >= 1 && +number <= 100) {
            pinned = 26 + state.area * 100 + Number(number) - 1;
        }
        for (const [key, fallback] of Object.entries(filters)) {
            const control = $(key + '-select');
            control.value = [...control.options].some(o => o.value === q.get(key)) ? q.get(key) : fallback;
        }
        for (const [key, list] of [['tab', $('tab-selection').parentNode], ['fig', $('figure-tabs')]]) {
            const tab = [...list.children].find(t => t.id === q.get(key)) || list.firstElementChild;
            list.activate(tab);
        }
        const at = q.get('at') || hash;
        return sections.includes(at) ? at : null;
    }
    /* Each change is a step in the browser history, so Back undoes it. */
    function writeHash(push, at) {
        const q = new URLSearchParams(state);
        if (pinned !== null) q.set('paper', paperNumber(pinned));
        for (const [key, fallback] of Object.entries(filters)) {
            const value = $(key + '-select').value;
            if (value !== fallback) q.set(key, value);
        }
        const tab = document.querySelector('#results .metric-tab-btn.active').id;
        const fig = document.querySelector('#figure-tabs .active').id;
        if (tab !== 'tab-selection') q.set('tab', tab);
        if (fig !== 'figure-tab-1') q.set('fig', fig);
        if (sections.includes(at)) q.set('at', at);
        const hash = '#' + q;
        if (hash === location.hash) return;
        try { history[push ? 'pushState' : 'replaceState'](null, '', hash); } catch (e) { /* some browsers refuse this for local files */ }
    }

    /* Position of an unordered model pair in maps.shared */
    function pairIndex(a, b) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        return lo * (2 * MODELS.length - lo - 1) / 2 + hi - lo - 1;
    }
    const pairKey = (a, b) => [a.toLowerCase(), b.toLowerCase()].sort().join('|');
    const pairRows = new Map(results.search_pairs.map(r => [pairKey(r.model_a, r.model_b) + '|' + r.k, r]));
    const pairRow = (a, b, k) => pairRows.get(pairKey(MODELS[a], MODELS[b]) + '|' + k);
    const summary = (search, k) => results.search_summary.find(r => r.panel === 'all' && r.search === search && +r.k === k);
    const profiles = results.perfiles.filter(r => r.panel === 'all' && r.contrast === 'across_models');
    const profile = i => profiles.find(r => r.field === areaId(i));
    const matches = r => Math.round(+r.match_1 * +r.n);
    const allMatches = profiles.reduce((s, r) => s + matches(r), 0), allCases = profiles.reduce((s, r) => s + +r.n, 0);

    /* ---------- Maps ---------- */
    const paperCache = new Map();
    function papersOf(view) {
        if (!paperCache.has(view)) {
            const bytes = Uint8Array.from(atob(view.papers), c => c.charCodeAt(0)), dv = new DataView(bytes.buffer);
            paperCache.set(view, Float32Array.from({ length: 5200 }, (_, i) => dv.getInt16(2 * i, true) / 2000));
        }
        return paperCache.get(view);
    }
    const plots = [0, 1].map(side => {
        const root = $('plot-' + side);
        return { side, root, canvas: root.querySelector('canvas'), svg: root.querySelector('svg') };
    });
    let limits; // the same data limits for both panels
    const grid = document.querySelector('#maps .map-grid');
    const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const viewOf = side => maps.views[side ? state.b : state.a][state.period];

    function setLimits() {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
        for (const v of [viewOf(0), viewOf(1)]) {
            v.c.forEach(p => add(p[0], p[1]));
            if (state.papers) { const p = papersOf(v); for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1]); }
        }
        limits = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: (x1 - x0) * 1.14, h: (y1 - y0) * 1.14 };
    }
    function point(plot, i) {
        const v = viewOf(plot.side);
        let x, y;
        if (i < 26) [x, y] = v.c[i];
        else { const p = papersOf(v), k = 2 * (i - 26); x = p[k]; y = p[k + 1]; }
        return plot.to(x, y);
    }

    function drawPlot(plot) {
        const W = plot.root.clientWidth, H = plot.root.clientHeight;
        if (!W) return;
        // On a phone the tick marks give way to a larger drawing.
        const compact = window.innerWidth <= 720;
        const box = plot.box = compact ? { l: 4, t: 4, r: W - 4, b: H - 20 } : { l: 40, t: 8, r: W - 8, b: H - 40 };
        const bw = box.r - box.l, bh = box.b - box.t;
        const scale = Math.min(bw / limits.w, bh / limits.h); // equal units on both axes
        const mx = (box.l + box.r) / 2, my = (box.t + box.b) / 2;
        plot.to = (x, y) => [mx + (x - limits.cx) * scale, my - (y - limits.cy) * scale];

        const v = viewOf(plot.side), focus = state.area, near = v.nn[focus][0], out = plot.svg;
        const colours = { focus: cssVar('--accent-color'), near: cssVar('--near-color'), dim: cssVar('--dim-color') };
        out.replaceChildren();
        out.setAttribute('viewBox', `0 0 ${W} ${H}`);
        out.setAttribute('aria-label', `${MODELS[plot.side ? state.b : state.a]}, ${PERIODS[state.period]}. The area nearest to ${AREAS[focus]} is ${AREAS[near]}.`);

        // Axes
        if (!compact) {
        const visible = Math.max(bw, bh) / scale, step = visible > 5 ? 2 : visible > 2.6 ? 1 : 0.5;
        const label = t => (Math.abs(t) < 1e-9 ? 0 : t).toFixed(step < 1 ? 1 : 0).replace('-', '−');
        const xr = [limits.cx - bw / 2 / scale, limits.cx + bw / 2 / scale], yr = [limits.cy - bh / 2 / scale, limits.cy + bh / 2 / scale];
        for (let t = Math.ceil(xr[0] / step) * step; t <= xr[1]; t += step) {
            const [x] = plot.to(t, 0);
            out.append(svg('path', { d: `M${x} ${box.b}v4`, stroke: '#1a1a1a' }), svg('text', { x, y: box.b + 16, 'text-anchor': 'middle' }, label(t)));
        }
        for (let t = Math.ceil(yr[0] / step) * step; t <= yr[1]; t += step) {
            const [, y] = plot.to(0, t);
            out.append(svg('path', { d: `M${box.l} ${y}h-4`, stroke: '#1a1a1a' }), svg('text', { x: box.l - 7, y: y + 4, 'text-anchor': 'end' }, label(t)));
        }
        out.append(
            svg('text', { x: 0, y: 0, 'text-anchor': 'middle', transform: `translate(11 ${my}) rotate(-90)` }, 'Aligned component 2')
        );
        if (W >= 340) out.append(svg('text', { x: box.l, y: H - 6 }, 'Aligned component 1'));
        }
        out.append(
            svg('text', { x: box.r, y: H - 6, 'text-anchor': 'end' }, `${v.variance.toFixed(1)}% of variation shown`),
            svg('rect', { x: box.l, y: box.t, width: bw, height: bh, fill: 'none', stroke: '#1a1a1a' })
        );

        // Sample papers
        const dpr = Math.max(2, window.devicePixelRatio || 1), cv = plot.canvas;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        if (state.papers) {
            const ctx = cv.getContext('2d'), p = papersOf(v);
            ctx.scale(dpr, dpr);
            const order = AREAS.map((_, i) => i).filter(i => i !== focus && i !== near).concat(near, focus);
            if (spot !== null) order.push(...order.splice(order.indexOf(spot), 1));
            for (const a of order) {
                const active = a === focus || a === near;
                const full = state.papers === 2, faded = full && spot !== null && spot !== a;
                ctx.globalAlpha = faded ? 0.1 : full ? 0.8 : active ? 0.67 : 0.27;
                ctx.fillStyle = full ? SHADES[a] : a === focus ? colours.focus : a === near ? colours.near : colours.dim;
                // The selected area, or the one picked from the legend, also has a dark outline.
                const outlined = full && a === (spot === null ? focus : spot), radius = outlined ? 2.6 : full ? 1.6 : active ? 1.6 : 1;
                for (let j = 0; j < 100; j++) {
                    const k = 2 * (100 * a + j), [x, y] = plot.to(p[k], p[k + 1]);
                    ctx.beginPath(); ctx.arc(x, y, radius, 0, 2 * Math.PI); ctx.fill();
                    if (outlined) { ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 0.7; ctx.stroke(); }
                }
            }
        }

        // Centres
        const xy = AREAS.map((_, i) => point(plot, i)), [fx, fy] = xy[focus], [nx, ny] = xy[near];
        const leaders = svg('g', { 'aria-hidden': 'true' });
        out.append(leaders, svg('path', { d: `M${fx} ${fy}L${nx} ${ny}`, stroke: colours.near, 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
        xy.forEach(([x, y], i) => {
            if (i !== focus && i !== near) out.append(svg('circle', { cx: x, cy: y, r: 4.2, fill: SHADES[i], stroke: state.papers ? '#1a1a1a' : '#fff', 'stroke-width': 1 }));
        });
        out.append(
            svg('circle', { cx: fx, cy: fy, r: 6.5, fill: colours.focus, stroke: '#fff', 'stroke-width': 1.2 }),
            svg('rect', { x: -5.2, y: -5.2, width: 10.4, height: 10.4, fill: colours.near, stroke: '#fff', 'stroke-width': 1.2, transform: `translate(${nx} ${ny}) rotate(45)` })
        );
        placeLabels(plot, xy, focus, near, leaders, colours);
        plot.over = svg('g', { 'pointer-events': 'none' });
        out.append(plot.over);
    }

    // Measure the actual SVG type, including fallbacks used on different devices.
    let textSizes;
    function measureLabels(out) {
        const group = svg('g', { visibility: 'hidden' });
        for (const cls of ['area-label', 'area-label is-focus']) {
            AREAS.forEach((_, i) => group.append(svg('text', { x: 0, y: 0, class: cls }, short(i))));
        }
        out.append(group);
        textSizes = Array.from(group.children, node => node.getBBox());
        group.remove();
    }
    function candidates(plot, i, [x, y], big) {
        const frame = plot.box, size = textSizes[i + (big ? AREAS.length : 0)];
        const w = size.width, h = size.height, gap = big ? 11 : 8, options = [];
        function put(l, t) {
            const r = l + w, b = t + h;
            if (l >= frame.l + 3 && r <= frame.r - 3 && t >= frame.t + 3 && b <= frame.b - 3) {
                options.push({ l, t, r, b, x: l - size.x, y: t - size.y });
            }
        }
        put(x + gap, y - h / 2);
        put(x - gap - w, y - h / 2);
        // Keep both key names inside the plot even in a dense cluster near an edge.
        const offsets = big ? [x - w / 2, x + gap, x - gap - w] : [x - w / 2];
        for (let row = 0; row <= (big ? 4 : 0); row++) {
            const margin = gap + row * (h + 4);
            for (const left of offsets) {
                const l = big ? Math.max(frame.l + 4, Math.min(left, frame.r - 4 - w)) : left;
                put(l, y - margin - h);
                put(l, y + margin);
            }
        }
        return options;
    }
    const clash = (a, b) => a.l < b.r + 3 && a.r > b.l - 3 && a.t < b.b + 3 && a.b > b.t - 3;
    function addLabel(target, i, b, cls) {
        target.append(svg('text', { x: b.x, y: b.y, 'data-area': i, class: 'area-label ' + cls }, short(i)));
    }
    /* Selected and nearest areas are always named. The rest are named where there is room. */
    function placeLabels(plot, xy, focus, near, leaders, colours) {
        if (!textSizes) measureLabels(plot.svg);
        const taken = [], dots = xy.map(([x, y], i) => {
            const radius = i === focus || i === near ? 7 : 4;
            return { l: x - radius, r: x + radius, t: y - radius, b: y + radius };
        });
        const order = [focus, near];
        if (state.papers !== 1) order.push(...AREAS.map((_, i) => i).filter(i => i !== focus && i !== near));
        order.forEach((i, rank) => {
            const big = rank < 2;
            const options = candidates(plot, i, xy[i], big);
            const other = dots[i === focus ? near : focus];
            const free = options.filter(b => !taken.some(t => clash(t, b)) && !(big && clash(other, b)));
            const best = free.find(b => !dots.some((d, j) => j !== i && clash(d, b))) || (big ? free[0] : null);
            if (!best) return;
            if (big) {
                const [x, y] = xy[i], tx = Math.max(best.l, Math.min(x, best.r)), ty = Math.max(best.t, Math.min(y, best.b));
                if (Math.hypot(x - tx, y - ty) > 16) {
                    leaders.append(svg('line', { x1: x, y1: y, x2: tx, y2: ty, stroke: i === focus ? colours.focus : colours.near, 'stroke-width': 0.8 }));
                }
            }
            taken.push(best);
            addLabel(plot.svg, i, best, i === focus ? 'is-focus' : i === near ? 'is-near' : '');
        });
        plot.taken = taken;
        plot.dots = dots;
    }

    const markedItem = () => hover === null ? pinned : hover;
    function drawHover() {
        for (const plot of plots) {
            if (!plot.over) continue;
            plot.over.replaceChildren();
            plot.svg.querySelector('.is-hovered')?.classList.remove('is-hovered');
            plot.svg.classList.toggle('on-centre', hover !== null && hover < 26);
            const mark = markedItem();
            if (mark === null) continue;
            const p = point(plot, mark);
            if (mark >= 26) { markPaper(plot, mark, p); continue; }
            plot.over.append(svg('circle', { cx: p[0], cy: p[1], r: 10, fill: 'none', stroke: '#000', 'stroke-width': 1.6 }));
            const near = viewOf(plot.side).nn[state.area][0];
            if (hover !== state.area && hover !== near) {
                const existing = plot.svg.querySelector(`text[data-area="${hover}"]`);
                if (existing) existing.classList.add('is-hovered');
                else {
                    const box = candidates(plot, hover, p, true).find(b => !plot.taken.some(t => clash(t, b)) &&
                        !plot.dots.some(d => clash(d, b)));
                    if (box) addLabel(plot.over, hover, box, 'is-hover');
                }
            }
        }
        readout();
    }
    const paperArea = i => Math.floor((i - 26) / 100), paperNumber = i => (i - 26) % 100 + 1;
    /* The same ring and name on both maps, so a paper can be followed without reading the line below. */
    function markPaper(plot, i, [x, y]) {
        const label = i === pinned ? `Paper ${paperNumber(i)}` : `${short(paperArea(i))}, paper ${paperNumber(i)}`;
        const text = svg('text', { class: 'paper-label' }, label);
        plot.over.append(svg('circle', { cx: x, cy: y, r: 7, fill: SHADES[paperArea(i)], stroke: '#fff', 'stroke-width': 4 }),
            svg('circle', { cx: x, cy: y, r: 7, fill: 'none', stroke: '#000', 'stroke-width': 2 }), text);
        const size = text.getBBox(), w = size.width + 10, h = size.height + 6;
        const positions = [y - 13 - h, y + 13].flatMap(t => [x + 13, x - 13 - w, x - w / 2].map(l => {
            l = Math.max(plot.box.l + 2, Math.min(l, plot.box.r - 2 - w));
            return { l, t, r: l + w, b: t + h };
        })).filter(b => b.t > plot.box.t && b.b < plot.box.b);
        const { l, t } = positions.find(b => !plot.taken.some(a => clash(a, b))) ||
            positions.find(b => !plot.taken.slice(0, 2).some(a => clash(a, b))) || positions[0];
        text.setAttribute('x', l + 5 - size.x); text.setAttribute('y', t + 3 - size.y);
        text.before(svg('rect', { x: l, y: t, width: w, height: h, fill: '#ffffe0', stroke: '#1a1a1a' }));
    }
    function readout() {
        let text;
        const hover = markedItem();
        if (hover === null) {
            text = state.papers
                ? 'Both maps show the same 2,600 papers. Select a dot to follow one paper across models.'
                : 'Select an area centre on either map, or follow a paper across models.';
        } else if (hover < 26) {
            text = AREAS[hover] + ' - area centre, marked on both maps.';
        } else {
            text = `${AREAS[paperArea(hover)]} · Paper ${paperNumber(hover)} of 100. `;
            if (hover === pinned) {
                $('readout').replaceChildren(text, el('a', { href: '#ten-maps' }, 'Follow the ring on all ten maps'));
                return;
            }
            text += 'Select to see its shared neighbours.';
        }
        $('readout').textContent = text;
    }

    function hit(plot, event) {
        const label = event.target?.closest('text[data-area]');
        if (label) return Number(label.dataset.area);
        const r = plot.svg.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top;
        const touch = event.pointerType === 'touch';
        // With papers on show, a centre has to be hit more precisely.
        const reach = state.papers ? (touch ? 13 : 8) : touch ? 22 : 12;
        let best = null, d = reach;
        for (let i = 0; i < 26; i++) { const p = point(plot, i), e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = i; } }
        if (best !== null || !state.papers) return best;
        d = touch ? 18 : 7;
        for (let i = 26; i < 2626; i++) { const p = point(plot, i), e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = i; } }
        return best;
    }
    function setHover(i) { if (i !== hover) { hover = i; drawHover(); } }

    for (const plot of plots) {
        const s = plot.svg;
        let pointerType = 'mouse';
        s.addEventListener('pointerdown', e => { pointerType = e.pointerType; });
        // A finger that moves is scrolling, so touch only acts on a tap.
        s.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && pinned === null) setHover(hit(plot, e)); });
        s.addEventListener('pointerleave', () => setHover(null));
        s.addEventListener('click', e => {
            const i = hit(plot, { clientX: e.clientX, clientY: e.clientY, pointerType, target: e.target });
            if (i !== null && i < 26) choose({ area: i }); else pin(i);
            if (i !== null) showBoth();
        });
        s.addEventListener('blur', () => setHover(null));
        s.addEventListener('keydown', e => {
            const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (dir) {
                e.preventDefault();
                const from = hover !== null && hover < 26 ? hover : state.area, p = point(plot, from);
                let best = null, score = Infinity;
                for (let i = 0; i < 26; i++) {
                    if (i === from) continue;
                    const q = point(plot, i), dx = q[0] - p[0], dy = q[1] - p[1];
                    const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
                    if (along > 0 && across <= along * 1.8 && along + 1.5 * across < score) { score = along + 1.5 * across; best = i; }
                }
                setHover(best === null ? from : best);
            } else if ((e.key === 'Enter' || e.key === ' ') && hover !== null && hover < 26) {
                e.preventDefault(); choose({ area: hover });
            } else if (e.key === 'Escape') { setHover(null); pin(null); }
            else if (state.papers && /^[np]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                stepPaper(e.key.toLowerCase() === 'n' ? 1 : -1);
            }
        });
    }
    function pin(i) {
        hover = null;
        pinned = i;
        if (i !== null && (!state.papers || paperArea(i) !== state.area)) {
            state.area = paperArea(i);
            if (!state.papers) state.papers = 2;
            update(true, 'maps');
        } else {
            drawHover(); drawThumbs(); renderFinding(); writeHash(true, 'maps');
        }
    }
    function stepPaper(step) {
        const n = pinned === null ? (step > 0 ? 0 : 99) : (paperNumber(pinned) - 1 + step + 100) % 100;
        pin(26 + 100 * state.area + n);
    }
    $('trace').addEventListener('click', () => {
        stepPaper(1);
        $('next-paper').focus({ preventScroll: true });
        const detail = $('reading-lists');
        if (detail.getBoundingClientRect().bottom > innerHeight - 8) detail.scrollIntoView({ block: 'end', behavior: motion() });
    });
    $('previous-paper').addEventListener('click', () => stepPaper(-1));
    $('next-paper').addEventListener('click', () => stepPaper(1));
    $('clear-paper').addEventListener('click', () => { pin(null); $('trace').focus({ preventScroll: true }); });
    /* Stacked maps: bring the other one into view if both fit on the screen. */
    function showBoth() {
        const r = grid.getBoundingClientRect();
        if (r.height <= window.innerHeight && (r.top < 0 || r.bottom > window.innerHeight)) grid.scrollIntoView({ block: r.top < 0 ? 'start' : 'end', behavior: motion() });
    }
    const drawMaps = () => { plots.forEach(drawPlot); drawHover(); };

    /* ---------- What the two maps show ---------- */
    const countCache = new WeakMap();
    function paperInfo(i) {
        const cell = samples[state.period][paperArea(i)], n = paperNumber(i) - 1;
        const [id, year, subfield] = cell.papers[n];
        const pos = 2 * (n * 45 + pairIndex(state.a, state.b));
        if (!countCache.has(cell)) countCache.set(cell, atob(cell.counts));
        const raw = countCache.get(cell);
        return { id, year, subfield, local: raw.charCodeAt(pos), open: raw.charCodeAt(pos + 1) };
    }
    function renderFinding() {
        const area = AREAS[state.area];
        const [na, nb] = [0, 1].map(s => AREAS[viewOf(s).nn[state.area][0]]);
        const [local, open] = maps.shared[state.period][state.area][pairIndex(state.a, state.b)].map(n => n / 100);
        $('finding').replaceChildren(el('strong', {}, na === nb ? `Both models place ${na} closest to ${area}.` : `The area closest to ${area} changes with the model.`),
            el('span', { class: 'finding-mean' }, ' Across 100 searches of the full collection, the lists share ',
                el('strong', {}, open.toFixed(2) + ' of 25 neighbours'), ' on average.'));
        const paper = pinned === null ? null : paperInfo(pinned);
        $('steps').hidden = !paper; $('trace').hidden = !!paper;
        const row = (label, n) => el('div', { class: 'list-row' }, el('span', {}, label),
            el('span', { class: 'slots', 'aria-hidden': 'true' }, el('i', { style: `width:${4 * n}%` })), el('strong', {}, n.toFixed(paper ? 0 : 2) + ' of 25'));
        $('reading-lists').replaceChildren(
            el('div', { class: 'list-title' }, paper
                ? el('span', {}, `Shared neighbours for paper ${paperNumber(pinned)} · ${paper.subfield}, ${paper.year} · `,
                    el('a', { id: 'paper-link', href: 'https://openalex.org/' + paper.id, target: '_blank', rel: 'noopener noreferrer' }, 'View on OpenAlex'))
                : el('span', {}, `Mean shared neighbours for 100 starting papers · ${area}, ${PERIODS[state.period]}`),
                el('button', { type: 'button', class: 'help-indicator', 'aria-label': 'Help: papers on both reading lists', onclick: () => openHelp('lists') }, '[?]')),
            row('Same area and period', paper ? paper.local : local), row('Full collection', paper ? paper.open : open),
            el('p', {}, paper
                ? `For the 100 starting papers in ${area} (${PERIODS[state.period]}), the averages are ${local.toFixed(2)} within the area and period and ${open.toFixed(2)} in the full collection.`
                : 'Each model finds 25 neighbours for each starting paper. The bars count papers on both lists, regardless of rank.'));
    }

    /* ---------- Colour legend ---------- */
    const dot = i => el('i', { style: `background:${SHADES[i]}` });
    document.querySelectorAll('.group-key').forEach(k => k.append(...DOMAINS.map(([name, ids]) =>
        el('span', {}, el('b', { class: 'swatches', 'aria-hidden': 'true' }, ids.slice(0, 3).map(id => dot(id - 11))), name))));
    $('area-legend').append(...DOMAINS.map(([name, ids]) => el('div', { class: 'legend-row' }, el('strong', {}, name),
        ...ids.map(id => id - 11).map(i => el('button', {
            type: 'button', 'data-area': i, 'aria-label': AREAS[i], title: AREAS[i],
            onclick: () => { choose({ area: i }); showBoth(); }, onpointerenter: e => { if (e.pointerType !== 'touch') spotlight(i); }, onpointerleave: () => spotlight(null),
            onfocus: e => { if (e.target.matches(':focus-visible')) spotlight(i); }, onblur: () => spotlight(null)
        }, dot(i), short(i))))));
    function spotlight(i) { if (spot !== i) { spot = i; drawMaps(); } }

    /* ---------- All ten maps ---------- */
    const thumbs = MODELS.map((m, i) => {
        const canvas = el('canvas', { role: 'img' }), near = el('span', { class: 'near-name' }), variance = el('small', {});
        const pick = side => el('button', { type: 'button', class: 'win98-btn', 'data-thumb': i, 'data-side': side, 'aria-label': `Show ${m} as map ${'AB'[side]}`, onclick: () => setModel(side, i) }, 'Map ' + 'AB'[side]);
        const buttons = [pick(0), pick(1)];
        const node = el('div', { class: 'thumb' }, el('div', { class: 'thumb-title' }, el('strong', {}, m), el('small', {}, FAMILIES.find(f => i < f[2])[0])), canvas,
            el('p', {}, 'Nearest: ', near), variance, el('div', { class: 'thumb-buttons' }, buttons));
        $('thumbs').append(node);
        return { i, node, canvas, near, variance, buttons };
    });
    /* Choosing the model that is already on the other map exchanges the two. */
    function setModel(side, i) {
        const own = side ? 'b' : 'a', other = side ? 'a' : 'b';
        choose(state[other] === i ? { [own]: i, [other]: state[own] } : { [own]: i }, 'ten-maps');
    }
    function drawThumbs() {
        const views = MODELS.map((_, m) => maps.views[m][state.period]), coloured = state.papers === 2;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
        for (const v of views) {
            v.c.forEach(p => add(p[0], p[1]));
            if (coloured) { const p = papersOf(v); for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1]); }
            if (pinned !== null) { const p = papersOf(v), k = 2 * (pinned - 26); add(p[k], p[k + 1]); }
        }
        const accent = cssVar('--accent-color'), clay = cssVar('--near-color');
        for (const { i, canvas } of thumbs) {
            const v = views[i], W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.max(2, window.devicePixelRatio || 1);
            if (!W) return;
            canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
            const ctx = canvas.getContext('2d'), scale = Math.min((W - 20) / (x1 - x0), (H - 20) / (y1 - y0));
            const to = (x, y) => [W / 2 + (x - (x0 + x1) / 2) * scale, H / 2 - (y - (y0 + y1) / 2) * scale];
            ctx.scale(dpr, dpr);
            const disc = (x, y, r, fill, stroke, w = 1) => {
                ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
                if (fill) { ctx.fillStyle = fill; ctx.fill(); }
                if (stroke) { ctx.lineWidth = w; ctx.strokeStyle = stroke; ctx.stroke(); }
            };
            if (coloured) {
                const p = papersOf(v);
                ctx.globalAlpha = 0.6;
                for (let a = 0; a < 26; a++) {
                    ctx.fillStyle = SHADES[a];
                    for (let k = 200 * a; k < 200 * a + 200; k += 2) { const [x, y] = to(p[k], p[k + 1]); ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6); }
                }
                ctx.globalAlpha = 1;
            }
            const near = v.nn[state.area][0], [fx, fy] = to(...v.c[state.area]), [nx, ny] = to(...v.c[near]);
            v.c.forEach((p, a) => { if (a !== state.area && a !== near) disc(...to(...p), 3, SHADES[a], coloured ? '#1a1a1a' : '#fff', 0.7); });
            ctx.strokeStyle = clay; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(nx, ny); ctx.stroke(); ctx.setLineDash([]);
            disc(fx, fy, 5, accent, '#fff');
            ctx.save(); ctx.translate(nx, ny); ctx.rotate(Math.PI / 4); ctx.fillStyle = clay; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
            ctx.fillRect(-4.2, -4.2, 8.4, 8.4); ctx.strokeRect(-4.2, -4.2, 8.4, 8.4); ctx.restore();
            if (pinned !== null) { const p = papersOf(v), k = 2 * (pinned - 26), q = to(p[k], p[k + 1]); disc(...q, 6, null, '#fff', 4); disc(...q, 6, SHADES[paperArea(pinned)], '#000', 1.8); }
        }
        $('ten-paper').textContent = pinned === null ? '' : ` The ring follows ${short(paperArea(pinned))}, paper ${paperNumber(pinned)}.`;
    }
    function renderThumbs() {
        const area = AREAS[state.area], tally = new Map();
        for (const t of thumbs) {
            const v = maps.views[t.i][state.period], near = v.nn[state.area][0];
            tally.set(near, (tally.get(near) || 0) + 1);
            t.near.textContent = short(near); t.near.title = AREAS[near];
            t.variance.textContent = v.variance.toFixed(1) + '% of variation shown';
            t.canvas.setAttribute('aria-label', `${MODELS[t.i]}, ${PERIODS[state.period]}. The area nearest to ${area} is ${AREAS[near]}.`);
            t.buttons.forEach((b, s) => b.setAttribute('aria-pressed', String((s ? state.b : state.a) === t.i)));
            t.node.classList.toggle('is-selected', t.i === state.a || t.i === state.b);
        }
        const order = [...tally].sort((x, y) => y[1] - x[1]);
        $('ten-title').textContent = `All ten models - ${area}, ${PERIODS[state.period]}`;
        $('ten-finding').replaceChildren(el('strong', {}, order.length === 1
            ? `All ten models place ${AREAS[order[0][0]]} closest to ${area}.`
            : `The ten models give ${order.length} different answers for the area closest to ${area}.`),
            order.length === 1 ? '' : ' ' + order.map(([a, n]) => `${AREAS[a]} (${n})`).join(' · ') + '.',
            el('span', { id: 'ten-paper' }), ' Choose Map A or Map B to compare a model above.');
    }

    /* ---------- This selection ---------- */
    const HELP = {
        lists: ['Papers on both reading lists', 'Take a paper as the starting point and ask each model for the 25 papers nearest to it. When you follow a paper, the bars count how many papers appear in <strong>both lists</strong> for that one query. Otherwise the bars show the mean over the 100 starting papers in the selected area and period.', 'The first search looks only at papers from the same area and period. The second looks at the other 499,999 papers in the collection. Both searches use the full vectors.', 'Sharing papers does not make a list more relevant. Two different lists can be equally useful.'],
        nearest: ['Closest areas', 'The three areas whose centres have the highest <strong>cosine similarity</strong> to the selected area, using every paper in the period and the full vectors. The diamond on the map marks the first.', 'Similarities can be ranked within a model. They cannot be compared between models, because each model spreads its vectors differently.'],
        local: ['Same area and period', 'For each starting paper, both models list the 25 nearest papers <strong>from the same area and period</strong>. The value is how many papers appear in both lists, averaged over the 100 starting papers in the current selection.', 'The order within the lists does not matter. The starting paper is excluded.'],
        open: ['Full collection', 'The same 100 starting papers, but the 25 neighbours can come from <strong>any of the other 499,999 papers</strong>.', 'More candidates give the models more ways to differ. The size and the mix of the candidates both change between the two searches.'],
        pair: ['All starting papers', 'The same two models, averaged over all <strong>13,000 starting papers</strong>, 100 in each of the 26 areas and five periods. It does not depend on the area or years selected above.', 'The note gives the mean over all 45 pairs of models.'],
        match: ['Same nearest area', 'How often two models choose the same nearest area for the selected area. There are 45 pairs of models and five periods, so each area has <strong>225 comparisons</strong>.', 'Close alternatives often swap places. When two models differ, the first choice of one is among the first three of the other in 84.9% of cases.'],
        variation: ['Variation shown', 'The share of the variation among the 26 centres that the two axes of each map keep. The rest is lost in the drawing.', 'This is why distances on the page can disagree with the ranking in the original space.']
    };
    function openHelp(key) {
        const [title, ...paragraphs] = HELP[key];
        $('help-title').textContent = title;
        $('help-content').innerHTML = paragraphs.map(p => `<p>${p}</p>`).join('');
        $('help').showModal();
    }
    $('help').addEventListener('click', e => { if (e.target === $('help') || e.target.closest('button')) $('help').close(); });

    function cell(label, help, ...body) {
        return el('div', { class: 'metric-cell', onclick: () => openHelp(help) },
            el('div', { class: 'metric-label' }, el('span', {}, label),
                el('button', { type: 'button', class: 'help-indicator', 'aria-label': 'Help: ' + label, onclick: e => { e.stopPropagation(); openHelp(help); } }, '[?]')),
            ...body);
    }
    const value = t => el('div', { class: 'metric-value' }, t), note = t => el('div', { class: 'metric-note' }, t);
    function ranking(side) {
        const v = viewOf(side), cos = v.cosine[state.area];
        // Enough decimals to tell the three values apart.
        const d = [3, 4, 5, 6, 7, 8, 9, 10].find(n => new Set(cos.map(c => c.toFixed(n))).size === 3) || 10;
        return el('ol', { class: 'rank-list' }, v.nn[state.area].map((a, i) => el('li', {}, el('span', {}, i + 1 + '.'), el('span', {}, AREAS[a]), el('span', { class: 'cosine' }, cos[i].toFixed(d)))));
    }

    function renderSelection() {
        const A = MODELS[state.a], B = MODELS[state.b], area = AREAS[state.area], years = PERIODS[state.period];
        const near = [0, 1].map(s => viewOf(s).nn[state.area][0]);
        const [local, open] = maps.shared[state.period][state.area][pairIndex(state.a, state.b)];
        const row = pairRow(state.a, state.b, 25), p = profile(state.area);
        $('selection-summary').textContent = (near[0] === near[1]
            ? `${A} and ${B} both place ${AREAS[near[0]]} closest to ${area}.`
            : `${A} places ${AREAS[near[0]]} closest to ${area}. ${B} places ${AREAS[near[1]]} closest.`)
            + ' The diamond marks the nearest area in the original vectors. Another point may look closer on the map.';
        $('selection-grid').replaceChildren(
            el('div', { class: 'ledger-row' }, `${area}, ${years}`),
            cell(`Closest areas in ${A}`, 'nearest', ranking(0)),
            cell(`Closest areas in ${B}`, 'nearest', ranking(1)),
            cell('Neighbours shared, same area and period', 'local', value(`${(local / 100).toFixed(2)} of 25 papers (${pct(local / 2500)})`), note('Mean over 100 starting papers in this area and period.')),
            cell('Neighbours shared, full collection', 'open', value(`${(open / 100).toFixed(2)} of 25 papers (${pct(open / 2500)})`), note('The same 100 starting papers.')),
            el('div', { class: 'ledger-row' }, `${A} and ${B} across all areas and periods`),
            cell('Neighbours shared, same area and period', 'pair', value(pct(+row.local_matched)), note(`13,000 starting papers. Mean over all 45 model pairs: ${pct(+summary('local', 25).mean)}.`)),
            cell('Neighbours shared, full collection', 'pair', value(pct(+row.unrestricted)), note(`13,000 starting papers. Mean over all 45 model pairs: ${pct(+summary('index500', 25).mean)}.`)),
            el('div', { class: 'ledger-row' }, 'How to read these maps'),
            cell(`Same nearest area for ${area}`, 'match', value(`${matches(p)} of ${p.n} comparisons (${pct(+p.match_1)})`), note(`45 model pairs in five periods. All 26 areas: ${count(allMatches)} of ${count(allCases)} (${pct(allMatches / allCases)}).`)),
            cell('Variation among centres shown on the maps', 'variation', value(`${viewOf(0).variance.toFixed(1)}% and ${viewOf(1).variance.toFixed(1)}%`), note(`${A} and ${B}, ${years}. The remainder is not visible in two dimensions.`))
        );
    }

    /* ---------- Model pairs ---------- */
    function heat(x) { // white to slate blue, fixed at 0-60% for every list length
        const t = Math.min(1, x / 0.6), mix = (a, b) => Math.round(a + (b - a) * t);
        const rgb = [mix(247, 29), mix(249, 72), mix(251, 112)];
        const [r, g, b] = rgb.map(n => ((n / 255 + 0.055) / 1.055) ** 2.4);
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return { bg: `rgb(${rgb})`, ink: luminance < 0.179 ? '#fff' : '#000' };
    }
    function renderPairs() {
        const k = +$('k-select').value;
        const table = (column, title, search) => {
            const s = summary(search, k);
            const body = MODELS.slice(1).map((m, r) => {
                const i = r + 1;
                return el('tr', {}, el('th', { scope: 'row', class: i === state.a || i === state.b ? 'is-selected' : '' }, m),
                    MODELS.slice(0, 9).map((n, j) => {
                        if (j >= i) return el('td', {});
                        const x = +pairRow(i, j, k)[column], c = heat(x), on = pairIndex(i, j) === pairIndex(state.a, state.b);
                        return el('td', {}, el('button', {
                            type: 'button', style: `background:${c.bg};color:${c.ink}`, 'aria-pressed': String(on), tabindex: on ? 0 : -1,
                            'data-r': i, 'data-c': j, 'aria-label': `${n} and ${m}: ${pct(x)}`, title: `${n} and ${m}: ${pct(x)}`,
                            onclick: () => { choose({ a: j, b: i }, 'results'); $('matrices').querySelector(`[data-t="${column}"] [aria-pressed="true"]`).focus({ preventScroll: true }); }
                        }, (100 * x).toFixed(1)));
                    }));
            });
            return el('div', { 'data-t': column, role: 'region', 'aria-label': title },
                el('div', { class: 'matrix-title' }, title, el('small', {}, `Mean ${pct(+s.mean)}. Range ${pct(+s.minimum)} to ${pct(+s.maximum)}.`)),
                el('table', { class: 'matrix', 'aria-label': title }, el('tbody', {}, body),
                    el('tfoot', {}, el('tr', {}, el('td', {}), MODELS.slice(0, 9).map((m, j) => el('th', { scope: 'col', class: j === state.a || j === state.b ? 'is-selected' : '' }, el('span', {}, m)))))));
        };
        $('matrices').replaceChildren(table('local_matched', 'Same area and period (%)', 'local'), table('unrestricted', 'Full collection (%)', 'index500'));
    }
    $('matrices').addEventListener('keydown', e => {
        const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key], b = e.target.closest('button');
        if (!d || !b) return;
        e.preventDefault();
        const next = b.closest('table').querySelector(`[data-r="${+b.dataset.r + d[0]}"][data-c="${+b.dataset.c + d[1]}"]`);
        if (next) { b.tabIndex = -1; next.tabIndex = 0; next.focus(); }
    });

    /* ---------- Research areas ---------- */
    const head = (...cols) => el('thead', {}, el('tr', {}, cols.map(([t, num]) => el('th', { scope: 'col', class: num ? 'num' : '' }, t))));
    const bar = (x, grey) => el('span', { class: 'bar' + (grey ? ' is-grey' : ''), 'aria-hidden': 'true' }, el('i', { style: `width:${100 * x}%` }));
    function renderAreas() {
        const years = PERIODS[state.period], start = String(PERIOD_START[state.period]), key = $('sort-select').value;
        $('areas-banner').textContent = `The nearest area and rank correlation use all 45 model pairs in all five periods. The last two columns show how much of a list of 25 papers two models share in ${years}, averaged over the 45 pairs. Select an area to show it on the maps.`;
        const rows = AREAS.map((name, i) => {
            const p = profile(i), s = results.search_by_area_period.find(r => r.area === areaId(i) && r.period === start && r.k === '25');
            return { i, name, p, match: +p.match_1, rho: +p.mean_rho, local: +s.local, open: +s.open500 };
        }).sort((x, y) => key === 'name' ? x.name.localeCompare(y.name) : y[key] - x[key] || x.name.localeCompare(y.name));
        $('area-table').replaceChildren(
            head(['Research area'], ['Same nearest area'], ['Matches', 1], ['Rank correlation', 1], ['Shared, same area and period', 1], ['Shared, full collection', 1]),
            el('tbody', {}, rows.map(r => el('tr', { class: r.i === state.area ? 'is-selected' : '' },
                el('th', { scope: 'row' }, el('button', { type: 'button', class: 'row-button', 'data-area': r.i, 'aria-pressed': String(r.i === state.area), onclick: () => { choose({ area: r.i }, 'results'); $('area-table').querySelector(`[data-area="${r.i}"]`).focus({ preventScroll: true }); } }, r.name)),
                el('td', {}, bar(r.match)),
                el('td', { class: 'num' }, `${matches(r.p)}/${r.p.n} (${pct(r.match)})`),
                el('td', { class: 'num' }, r.rho.toFixed(3)),
                el('td', { class: 'num' }, r.local.toFixed(1) + '%'),
                el('td', { class: 'num' }, r.open.toFixed(1) + '%')))));
    }

    /* ---------- Titles only ---------- */
    const byModel = (rows, m) => rows.find(r => r.model === m.toLowerCase());
    const mark = (cls, x) => el('i', { class: 'mark ' + cls, style: `left:${x}%` });
    function renderText() {
        const rows = MODELS.map(m => {
            const t = byModel(results.texto_por_modelo, m), c = byModel(results.title_centres, m);
            return { m, sw: +t.model_change, title: +t.title_only, abs: +t.abstract_only, same: +c.same_nearest, total: +c.total, cka: +c.cka };
        });
        const line = r => {
            const lo = Math.min(r.sw, r.title), hi = Math.max(r.sw, r.title);
            return el('tr', {}, el('th', { scope: 'row' }, r.m),
                el('td', {}, el('span', { class: 'track', 'aria-hidden': 'true' }, el('b', { style: `left:${100 * lo}%;width:${100 * (hi - lo)}%` }), mark('triangle', 100 * r.abs), mark('', 100 * r.sw), mark('square', 100 * r.title))),
                el('td', { class: 'num' }, pct(r.sw)), el('td', { class: 'num' }, pct(r.title)), el('td', { class: 'num' }, pct(r.abs)), el('td', { class: 'num' }, `${r.same}/${r.total}`));
        };
        const avg = k => mean(rows.map(r => r[k])), sum = k => rows.reduce((s, r) => s + r[k], 0);
        const all = { m: 'All ten models', sw: avg('sw'), title: avg('title'), abs: avg('abs'), same: sum('same'), total: sum('total') };
        $('text-table').replaceChildren(
            head(['Model'], ['Neighbours replaced, 0 to 100%'], ['Switch model', 1], ['Title only', 1], ['Abstract only', 1], ['Same nearest area, title only', 1]),
            el('tbody', {}, rows.map(line)), el('tfoot', {}, line(all)));
        const more = rows.filter(r => r.title > r.sw).map(r => r.m);
        $('text-note').textContent = `On average, using titles alone replaces ${pct(all.title)} of the neighbours and switching models replaces ${pct(all.sw)}. The two averages hide a split. For ${more.slice(0, -1).join(', ')} and ${more[more.length - 1]}, removing the abstract changes more neighbours than an average switch of model. For the other ${['', 'one', 'two', 'three', 'four', 'five'][10 - more.length] || 10 - more.length} it changes fewer. The last column compares the 26 area centres with and without abstracts. Their mean corrected CKA is ${avg('cka').toFixed(3)}.`;
    }

    /* ---------- Change over time ---------- */
    function renderTime() {
        const lag = $('lag-select').value, max = 24;
        const get = (m, metric) => +results.angles_summary.find(r => r.model === m && r.lag === lag && r.metric === metric).mean;
        const line = (name, id) => {
            const two = get(id, 'matched_between'), one = get(id, 'matched_within');
            return el('tr', {}, el('th', { scope: 'row' }, name),
                el('td', {}, el('span', { class: 'track', 'aria-hidden': 'true' }, el('b', { style: `left:${100 * one / max}%;width:${100 * (two - one) / max}%` }), mark('open', 100 * one / max), mark('', 100 * two / max))),
                el('td', { class: 'num' }, two.toFixed(1) + '°'), el('td', { class: 'num' }, one.toFixed(1) + '°'), el('td', { class: 'num' }, get(id, 'all_papers').toFixed(1) + '°'));
        };
        $('time-table').replaceChildren(
            head(['Model'], [`Mean angle over 26 areas, 0 to ${max}°`], ['Two periods', 1], ['Same period', 1], ['Two periods, all papers', 1]),
            el('tbody', {}, MODELS.map(m => line(m, m.toLowerCase()))), el('tfoot', {}, line('Mean of ten', 'all')));
    }

    /* ---------- Opposite orderings ---------- */
    function renderSpread() {
        const body = [];
        for (const [metric, title] of [['angle_p50', 'Angular spread: how far apart the papers point'], ['pr', 'Effective dimension: how evenly variation is spread across directions']]) {
            body.push(el('tr', { class: 'metric-family-row' }, el('th', { class: 'metric-family-cell', colspan: 5, scope: 'rowgroup' }, title)));
            for (const r of results.oposicion.filter(r => r.representation === 'original' && r.metric === metric)) {
                const share = +r.exists / +r.field_pairs, combos = +r.opposing_combinations / +r.all_combinations, grey = metric === 'pr';
                body.push(el('tr', {}, el('th', { scope: 'row' }, +r.cutoff ? `Above ${100 * r.cutoff}%` : 'Any difference'),
                    el('td', {}, bar(share, grey)), el('td', { class: 'num' }, `${count(r.exists)}/${r.field_pairs} (${pct(share)})`),
                    el('td', {}, bar(combos, grey)), el('td', { class: 'num' }, `${count(r.opposing_combinations)}/${count(r.all_combinations)} (${pct(combos)})`)));
            }
        }
        $('spread-table').replaceChildren(head(['Minimum difference'], ['Pairs of areas with any two models opposed'], ['Count', 1], ['Area pairs × model pairs opposed'], ['Count', 1]), el('tbody', {}, body));
    }

    /* ---------- Figures ---------- */
    const FIGURES = [
        ['1', 'Agreement about the 26 research areas', 'Each point in (a) compares two models within one period. Each point in (b) compares two periods within one model. Agreement is high in both, and it falls slowly as the periods grow further apart. The vertical axis starts at 0.85.'],
        ['2', 'Neighbours shared by each pair of models', 'Both panels use the same 13,000 starting papers and lists of 25. In (a) the candidates come from the same area and period. In (b) they come from the full collection. All 45 pairs share less in the wider search. MPNet and MiniLM agree most, and SPECTER2 and BERT share only 8.0% in the full collection.'],
        ['3', 'Changing the text or changing the model', 'Each row starts from one model reading titles and abstracts. The circle is the average change from switching to the other nine models. The square and the triangle keep the model and shorten the text. These are searches among 52,000 papers, within each area and with all periods pooled.'],
        ['4', 'Pairs of models that order two areas in opposite ways', 'Panel (a) counts a pair of areas once if any two models disagree in all 26 selections of papers. Panel (b) counts every pair of models separately. The bars fall as the minimum difference grows, so many of the reversals are small.'],
        ['S12', 'Shared neighbours for lists of 10 and 50', 'The comparison in Figure 2 with shorter and longer lists. The same 13,000 starting papers and colour scale are used. The wider search gives less overlap for all 45 pairs at each length.'],
        ['S13', 'Agreement for each research area', 'Panel (a) compares the full ranking of the other 25 areas. Panel (b) asks only whether the nearest area is the same. Medicine has the lowest match for the nearest area, although its full rankings remain similar.']
    ];
    function showFigure(n) {
        const [id, title, text] = FIGURES[n], src = `assets/figure-${id}.svg`;
        $('figure-zoom').href = src;
        $('figure-zoom').setAttribute('aria-label', `Open Figure ${id} at full size in a new tab`);
        $('figure-image').src = src;
        $('figure-image').alt = `Figure ${id}. ${title}. ${text}`;
        $('figure-panel').setAttribute('aria-labelledby', 'figure-tab-' + id);
        $('figure-caption').replaceChildren(el('p', {}, el('strong', {}, `Figure ${id}. ${title}. `), text), el('a', { class: 'figure-link', href: src, target: '_blank', rel: 'noopener' }, 'Open full size'));
    }
    $('figure-tabs').append(...FIGURES.map(([id], n) => el('button', { type: 'button', class: 'metric-tab-btn' + (n ? '' : ' active'), role: 'tab', id: 'figure-tab-' + id, 'aria-controls': 'figure-panel', 'aria-selected': String(!n), tabindex: n ? -1 : 0 }, 'Figure ' + id)));

    /* ---------- Tabs ---------- */
    document.querySelectorAll('[role="tablist"]').forEach(list => {
        const tabs = [...list.children];
        const activate = tab => {
            tabs.forEach(t => { const on = t === tab; t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
            if (list.id === 'figure-tabs') showFigure(tabs.indexOf(tab));
            else tabs.forEach(t => { $(t.getAttribute('aria-controls')).hidden = t !== tab; });
        };
        list.activate = activate;
        const select = tab => { activate(tab); writeHash(true, list.closest('section').id); contextBar(); };
        list.addEventListener('click', e => { const t = e.target.closest('[role="tab"]'); if (t) select(t); });
        list.addEventListener('keydown', e => {
            const i = tabs.indexOf(document.activeElement), n = tabs.length;
            const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
            if (to === undefined || i < 0) return;
            e.preventDefault(); tabs[to].focus(); select(tabs[to]);
        });
    });

    /* ---------- Area picker ---------- */
    const picker = $('area-picker'), search = $('area-search'), list = $('area-options');
    let active = -1;
    list.append(...AREAS.map((name, i) => el('div', { class: 'custom-select-option', role: 'option', id: 'area-option-' + i, 'data-i': i }, name)));
    const shown = () => [...list.children].filter(o => !o.hidden);
    function setActive(i) {
        active = i;
        [...list.children].forEach((o, j) => o.classList.toggle('is-active', j === i));
        if (i < 0) search.removeAttribute('aria-activedescendant');
        else { search.setAttribute('aria-activedescendant', 'area-option-' + i); list.children[i].scrollIntoView({ block: 'nearest' }); }
    }
    function filter() {
        const q = search.value.trim().toLowerCase();
        [...list.children].forEach((o, i) => { o.hidden = !AREAS[i].toLowerCase().includes(q); o.style.display = o.hidden ? 'none' : ''; });
        const s = shown();
        $('area-empty').style.display = s.length ? 'none' : 'block';
        setActive(s.length ? (q ? +s[0].dataset.i : state.area) : -1);
    }
    function openPicker(open, refocus) {
        picker.classList.toggle('is-open', open);
        $('area-button').setAttribute('aria-expanded', String(open));
        search.setAttribute('aria-expanded', String(open));
        if (open) { search.value = ''; filter(); search.focus({ preventScroll: true }); }
        else if (refocus) $('area-button').focus({ preventScroll: true });
    }
    $('area-button').addEventListener('click', () => openPicker(!picker.classList.contains('is-open')));
    $('area-button').addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openPicker(true); } });
    search.addEventListener('input', filter);
    search.addEventListener('keydown', e => {
        const s = shown().map(o => +o.dataset.i), at = s.indexOf(active);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (s.length) setActive(s[(at + (e.key === 'ArrowDown' ? 1 : s.length - 1) + s.length) % s.length]);
        } else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) { choose({ area: active }); openPicker(false, true); } }
        else if (e.key === 'Escape') { e.preventDefault(); openPicker(false, true); }
    });
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => { const o = e.target.closest('[role="option"]'); if (o) { choose({ area: +o.dataset.i }); openPicker(false, true); } });
    picker.addEventListener('focusout', e => { if (!picker.contains(e.relatedTarget)) openPicker(false); });
    document.addEventListener('pointerdown', e => { if (!picker.contains(e.target)) openPicker(false); });

    /* ---------- Update ---------- */
    PERIODS.forEach((p, i) => $('period-select').add(new Option(p, i)));
    for (const id of ['model-a', 'model-b']) FAMILIES.forEach(([name, from, to]) =>
        $(id).append(el('optgroup', { label: name }, MODELS.slice(from, to).map((m, i) => new Option(m, from + i)))));

    const EXAMPLES = { medicine: { period: 4, area: 16, a: 0, b: 3 }, arts: { period: 4, area: 1, a: 0, b: 3 } };
    const showing = example => Object.entries(example).every(([k, v]) => state[k] === v);
    function choose(change, at = 'maps') {
        if (change.papers === 0 || change.area !== undefined || (change.period !== undefined && change.period !== state.period)) pinned = null;
        Object.assign(state, change); hover = spot = null; update(true, at);
    }
    function update(push, at) {
        $('period-select').value = state.period;
        $('layer-select').value = state.papers;
        $('model-a').value = state.a; $('model-b').value = state.b;
        // The two maps always show different models.
        [...$('model-a').options].forEach((o, i) => { o.disabled = i === state.b; });
        [...$('model-b').options].forEach((o, i) => { o.disabled = i === state.a; });
        $('area-value').textContent = AREAS[state.area];
        [...list.children].forEach((o, i) => { o.classList.toggle('is-selected', i === state.area); o.setAttribute('aria-selected', String(i === state.area)); });
        $('viewer-title').replaceChildren(`${MODELS[state.a]} and ${MODELS[state.b]} - ${AREAS[state.area]}, `, el('span', {}, PERIODS[state.period]));
        document.querySelectorAll('button[data-example]').forEach(b => b.setAttribute('aria-pressed', String(showing(EXAMPLES[b.dataset.example]))));
        $('colour').setAttribute('aria-pressed', String(state.papers === 2));
        $('area-legend').hidden = state.papers !== 2;
        document.querySelectorAll('.group-key')[0].hidden = state.papers === 2;
        document.querySelectorAll('#area-legend button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.area === state.area)));
        [0, 1].forEach(s => $('title-' + s).replaceChildren(
            'Nearest area: ', el('span', { class: 'near-name' }, AREAS[viewOf(s).nn[state.area][0]])));
        renderFinding(); renderThumbs();
        setLimits(); drawMaps(); drawThumbs();
        renderSelection(); renderPairs(); renderAreas();
        if (push !== null) writeHash(push, at);
        contextBar();
    }
    $('period-select').addEventListener('change', e => choose({ period: +e.target.value }));
    $('layer-select').addEventListener('change', e => choose({ papers: +e.target.value }));
    $('model-a').addEventListener('change', e => choose({ a: +e.target.value }));
    $('model-b').addEventListener('change', e => choose({ b: +e.target.value }));
    $('swap').addEventListener('click', () => choose({ a: state.b, b: state.a }));
    $('reset').addEventListener('click', () => { origin = null; readHash(''); renderTime(); update(true, 'maps'); });
    $('colour').addEventListener('click', () => choose({ papers: state.papers === 2 ? 0 : 2 }));
    document.querySelectorAll('button[data-example]').forEach(b => b.addEventListener('click', () => choose(EXAMPLES[b.dataset.example])));
    for (const [key, render] of Object.entries({ k: renderPairs, sort: renderAreas, lag: renderTime })) {
        $(key + '-select').addEventListener('change', () => { render(); writeHash(true, 'results'); });
    }
    window.addEventListener('hashchange', () => {
        origin = null;
        const at = readHash();
        renderTime(); update(false, at);
    });

    /* ---------- Moving between the maps and the details ---------- */
    let origin = null; // where Back returns to
    const seen = r => r.top < window.innerHeight - 90 && r.bottom > 90;
    const box = id => (id === 'maps' ? grid : $(id)).getBoundingClientRect();
    function goTo(id, from) {
        origin = null;
        if (from) {
            const node = from.node || from;
            origin = { label: from.label, node, top: node.getBoundingClientRect().top, to: id, arrived: false, focus: from.focus };
        }
        // Keep the current selection in the address, so reloading and Back both work.
        writeHash(true, id);
        const card = $(id), small = id === 'maps' && card.offsetHeight > window.innerHeight;
        (small ? grid : card).scrollIntoView({ block: 'start', behavior: motion() });
        card.focus({ preventScroll: true });
        contextBar();
    }
    function contextBar() {
        const maps = seen(box('maps')), inTen = seen(box('ten-maps')), inResults = seen(box('results'));
        if (origin) {
            const there = seen(box(origin.to));
            if (there) origin.arrived = true;
            else if (origin.arrived) origin = null;
        }
        const back = !!origin && origin.arrived, show = !maps && (inTen || inResults);
        $('context-text').textContent = `${MODELS[state.a]} and ${MODELS[state.b]} - ${AREAS[state.area]}, ${PERIODS[state.period]}`;
        $('context-back').hidden = !back;
        if (back) $('context-back').textContent = 'Back to ' + origin.label;
        $('context-maps').hidden = !show;
        $('context-bar').classList.toggle('is-back', back && !show);
        $('context-bar').hidden = !back && !show;
    }
    $('context-maps').addEventListener('click', () => {
        const r = box('ten-maps'), ten = r.bottom > window.innerHeight / 2, tab = document.querySelector('#results .metrics-tabs .active');
        goTo('maps', ten ? { node: $('ten-maps'), label: 'All Ten Models' } : { node: $('results'), label: tab.textContent, focus: tab });
    });
    $('context-back').addEventListener('click', () => {
        if (!origin) return;
        const o = origin; origin = null;
        writeHash(true, o.node.closest('section')?.id || 'found');
        window.scrollBy({ top: o.node.getBoundingClientRect().top - o.top, behavior: motion() });
        (o.focus || o.node).focus({ preventScroll: true });
        contextBar();
    });
    document.addEventListener('click', e => {
        const a = e.target.closest('a[href^="#"]');
        if (!a) return;
        e.preventDefault();
        if (a.dataset.example) {
            pinned = hover = spot = null;
            Object.assign(state, EXAMPLES[a.dataset.example]);
            update(null);
        }
        if (a.dataset.tab) $(a.dataset.tab).parentNode.activate($(a.dataset.tab));
        goTo(a.getAttribute('href').slice(1), a.closest('.process-list') && { node: a, label: 'What I Found' });
    });
    let waiting = false;
    window.addEventListener('scroll', () => {
        if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; contextBar(); }); }
    }, { passive: true });

    const startAt = readHash();
    renderText(); renderTime(); renderSpread();
    update(false, startAt);
    if (startAt) {
        const land = () => $(startAt).scrollIntoView();
        land();
        window.addEventListener('load', () => setTimeout(land)); // Safari goes back to the top while loading
    }
    new ResizeObserver(() => { drawMaps(); drawThumbs(); contextBar(); }).observe($('plot-0'));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { textSizes = null; drawMaps(); });
})();
