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
    // Following a paper from the ten maps reveals it temporarily in the pair.
    // Clearing that example restores the layer the reader chose for the pair.
    const paperLayer = () => !!state.papers || pinned !== null;
    let spot = null; // an area picked out from the colour legend

    // Choices inside the findings. They travel in the address together with the maps.
    const filters = { k: '25', lag: '20' };
    const SORTS = ['match', 'name', 'rho', 'local', 'open'];
    let sort = 'match', reverse = false, opened = null;
    const answers = [...document.querySelectorAll('.answer-toggle')];
    function openAnswer(id) {
        opened = answers.some(b => b.id === id) ? id : null;
        for (const b of answers) {
            b.setAttribute('aria-expanded', String(b.id === opened));
            $(b.getAttribute('aria-controls')).hidden = b.id !== opened;
        }
    }
    const sections = ['maps', 'ten-maps', 'results', 'figures', 'method', 'files'];
    // Within the findings, go straight to the answer that is open.
    const place = id => id === 'results' && opened ? $(opened).closest('.answer') : $(id);
    function readHash(hash = location.hash.slice(1)) {
        const q = new URLSearchParams(hash);
        Object.assign(state, DEFAULTS);
        pinned = hover = spot = null;
        const limit = { period: 4, area: 25, a: 9, b: 9, papers: 2 };
        for (const k in limit) {
            const raw = q.get(k);
            if (raw !== null && /^\d+$/.test(raw) && +raw <= limit[k]) state[k] = +raw;
        }
        state.papers = state.papers ? 1 : 0; // earlier addresses had two paper layers
        if (state.a === state.b) state.b = (state.a + 1) % MODELS.length;
        const number = q.get('paper');
        if ((state.papers || !q.has('papers')) && /^\d+$/.test(number) && +number >= 1 && +number <= 100) {
            pinned = 26 + state.area * 100 + Number(number) - 1;
        }
        for (const [key, fallback] of Object.entries(filters)) {
            const control = $(key + '-select');
            control.value = [...control.options].some(o => o.value === q.get(key)) ? q.get(key) : fallback;
        }
        sort = SORTS.includes(q.get('sort')) ? q.get('sort') : SORTS[0];
        reverse = q.get('reverse') === '1';
        openAnswer(q.get('tab'));
        window.scienceEvidence.read(q);
        const at = q.get('at') || (hash === 'found' ? 'results' : hash);
        return at === 'found' ? 'results' : sections.includes(at) ? at : null;
    }
    /* Each change is a step in the browser history, so Back undoes it. */
    function writeHash(push, at) {
        const q = new URLSearchParams(state);
        if (pinned !== null) {
            q.set('paper', paperNumber(pinned));
            if (!state.papers) q.delete('papers');
        }
        for (const [key, fallback] of Object.entries(filters)) {
            const value = $(key + '-select').value;
            if (value !== fallback) q.set(key, value);
        }
        if (sort !== SORTS[0]) q.set('sort', sort);
        if (reverse) q.set('reverse', '1');
        if (opened) q.set('tab', opened);
        window.scienceEvidence.write(q);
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
    // Sample row n represents the same paper in all ten models for this period.
    // Keep a copy of the plotted coordinates for hit testing, even on a high-DPI canvas.
    function paintCloud(ctx, view, to, radius, highlight = null) {
        const papers = papersOf(view), xy = new Float32Array(papers.length);
        for (let k = 0; k < papers.length; k += 2) {
            const [x,y] = to(papers[k],papers[k+1]);
            xy[k] = x; xy[k+1] = y;
        }
        ctx.save();
        function disc(a,n,r) {
            const k = 2 * (a * 100 + n);
            ctx.fillStyle = SHADES[a];
            ctx.beginPath(); ctx.arc(xy[k],xy[k+1],r,0,Math.PI*2); ctx.fill();
        }
        // Rotate the drawing order so the same area is not always on top.
        ctx.globalAlpha = highlight === null ? .60 : .10;
        for (let n=0; n<100; n++) for (let j=0; j<26; j++) {
            const a = (j+11*n)%26;
            if (a !== highlight) disc(a,n,radius);
        }
        if (highlight !== null) {
            ctx.globalAlpha = .95;
            for (let n=0; n<100; n++) disc(highlight,n,radius*1.35);
        }
        ctx.restore();
        return xy;
    }
    function paperAt(xy, x, y, radius) {
        let best = null, min = radius*radius;
        for (let k=0; k<xy.length; k+=2) {
            const d = (xy[k]-x)**2+(xy[k+1]-y)**2;
            if (d < min) { min=d; best=26+k/2; }
        }
        return best;
    }
    const plots = [0, 1].map(side => {
        const root = $('plot-' + side);
        return { side, root, canvas: root.querySelector('canvas'), svg: root.querySelector('svg') };
    });
    let limits; // the same data limits for both panels
    const grid = document.querySelector('#maps .map-grid');
    const nav = document.querySelector('.page-nav');
    const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const viewOf = side => maps.views[side ? state.b : state.a][state.period];

    function setLimits() {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
        for (const v of [viewOf(0), viewOf(1)]) {
            v.c.forEach(p => add(p[0], p[1]));
            // Toggling the sample must not move any centre or change the axes.
            const p = papersOf(v);
            for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1]);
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
        const colours = { focus: cssVar('--accent-color'), near: cssVar('--near-color') };
        out.replaceChildren();
        out.setAttribute('viewBox', `0 0 ${W} ${H}`);
        out.setAttribute('aria-label', `${MODELS[plot.side ? state.b : state.a]}, ${PERIODS[state.period]}. The area closest to ${AREAS[focus]} is ${AREAS[near]}.`);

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

        // Moving the two markers never requires redrawing all 2,600 papers.
        const dpr = Math.max(2, window.devicePixelRatio || 1), cv = plot.canvas;
        const key = [W,H,dpr,compact,state.period,state.a,state.b,paperLayer(),spot].join('/');
        if (key !== plot.cloudKey) {
            cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr);
            const ctx = cv.getContext('2d');
            ctx.scale(dpr,dpr);
            plot.cloud = paperLayer() ? paintCloud(ctx, v, plot.to, Math.max(.85,Math.min(1.7,bh*.005)), spot) : null;
            plot.cloudKey = key;
        }

        // Centres
        const xy = AREAS.map((_, i) => point(plot, i)), [fx, fy] = xy[focus], [nx, ny] = xy[near];
        const leaders = svg('g', { 'aria-hidden': 'true' });
        out.append(leaders, svg('path', { d: `M${fx} ${fy}L${nx} ${ny}`, stroke: colours.near, 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
        if (!plot.cloud) xy.forEach(([x, y], i) => {
            if (i !== focus && i !== near) out.append(svg('circle', { class: 'other-area', cx: x, cy: y, r: 4.2, stroke: '#fff', 'stroke-width': 1, 'data-area': i }));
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
        AREAS.forEach((_, i) => group.append(svg('text', { x: 0, y: 0, class: 'area-label is-focus' }, short(i))));
        out.append(group);
        textSizes = Array.from(group.children, node => node.getBBox());
        group.remove();
    }
    function candidates(plot, i, [x, y]) {
        const frame = plot.box, size = textSizes[i];
        const w = size.width, h = size.height, gap = 11, options = [];
        function put(l, t) {
            const r = l + w, b = t + h;
            if (l >= frame.l + 3 && r <= frame.r - 3 && t >= frame.t + 3 && b <= frame.b - 3) {
                options.push({ l, t, r, b, x: l - size.x, y: t - size.y });
            }
        }
        put(x + gap, y - h / 2);
        put(x - gap - w, y - h / 2);
        // Keep both key names inside the plot even in a dense cluster near an edge.
        const offsets = [x - w / 2, x + gap, x - gap - w];
        for (let row = 0; row <= 4; row++) {
            const margin = gap + row * (h + 4);
            for (const left of offsets) {
                const l = Math.max(frame.l + 4, Math.min(left, frame.r - 4 - w));
                put(l, y - margin - h);
                put(l, y + margin);
            }
        }
        if (!plot.cloud) {
            for (const left of [frame.l+4, frame.r-4-w]) {
                for (const top of [frame.t+4, y-h/2, frame.b-4-h]) put(left, top);
            }
        }
        return options;
    }
    const clash = (a, b) => a.l < b.r + 3 && a.r > b.l - 3 && a.t < b.b + 3 && a.b > b.t - 3;
    function addLabel(target, i, b, cls) {
        target.append(svg('text', { x: b.x, y: b.y, 'data-area': i, class: 'area-label ' + cls }, short(i)));
    }
    /* Only the two areas in the comparison have permanent labels. */
    function placeLabels(plot, xy, focus, near, leaders, colours) {
        if (!textSizes) measureLabels(plot.svg);
        const taken = [], dots = xy.map(([x, y], i) => {
            const radius = i === focus || i === near ? 7 : 4;
            return { l: x - radius, r: x + radius, t: y - radius, b: y + radius };
        });
        for (const i of [focus, near]) {
            const options = candidates(plot, i, xy[i]);
            const other = dots[i === focus ? near : focus];
            const free = options.filter(b => !taken.some(t => clash(t, b)) && !clash(other, b));
            const best = labelPosition(plot, free, xy[i], xy[i === focus ? near : focus], dots);
            if (!best) continue;
            const [x, y] = xy[i], tx = Math.max(best.l, Math.min(x, best.r)), ty = Math.max(best.t, Math.min(y, best.b));
            if (Math.hypot(x - tx, y - ty) > 16) {
                leaders.append(svg('line', { x1: x, y1: y, x2: tx, y2: ty, stroke: i === focus ? colours.focus : colours.near, 'stroke-width': 0.8 }));
            }
            taken.push(best);
            addLabel(plot.svg, i, best, i === focus ? 'is-focus' : i === near ? 'is-near' : '');
        }
        plot.taken = taken;
        plot.dots = dots;
    }

    // Prefer a short leader into white space over printing a name on top of a dense group.
    function labelPosition(plot, options, [x,y], [x2,y2], dots) {
        const xy = plot.cloud;
        let best, cost = Infinity;
        for (const b of options) {
            let score = Math.hypot(Math.max(b.l-x, x-b.r, 0), Math.max(b.t-y, y-b.b, 0));
            if (score >= cost) continue;
            // Leave the dashed line connecting the two centres visible.
            for (let i=1; i<10; i++) {
                const u=x+(x2-x)*i/10, v=y+(y2-y)*i/10;
                if (u>b.l-2 && u<b.r+2 && v>b.t-2 && v<b.b+2) { score+=70; break; }
            }
            if (xy) {
                for (let k=0; k<xy.length && score<cost; k+=2) {
                    if (xy[k]>b.l-2 && xy[k]<b.r+2 && xy[k+1]>b.t-2 && xy[k+1]<b.b+2) score+=3;
                }
            } else {
                for (const dot of dots) if (clash(dot,b)) score+=150;
            }
            if (score<cost) { best=b; cost=score; }
        }
        return best;
    }

    const markedItem = () => hover === null ? pinned : hover;
    function drawHover() {
        $('reset').disabled = atStart();
        for (const plot of plots) {
            if (!plot.over) continue;
            plot.over.replaceChildren();
            plot.svg.classList.toggle('on-centre', hover !== null && hover < 26);
            const mark = markedItem();
            if (mark === null) continue;
            const p = point(plot, mark);
            if (mark >= 26) { markPaper(plot, mark, p); continue; }
            plot.over.append(svg('circle', { cx: p[0], cy: p[1], r: 10, fill: 'none', stroke: '#000', 'stroke-width': 1.6 }));
            const near = viewOf(plot.side).nn[state.area][0];
            if (hover !== state.area && hover !== near) {
                const boxes = candidates(plot, hover, p).filter(b => !plot.taken.some(t => clash(t, b)));
                const box = boxes.find(b => !plot.dots.some(d => clash(d, b))) || boxes[0];
                if (box) addLabel(plot.over, hover, box, 'is-hover');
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
            text = paperLayer()
                ? 'Select a dot to see one paper’s reading lists.'
                : 'Select any area on either map to compare it.';
        } else if (hover < 26) {
            text = `${AREAS[hover]}, marked on both maps.`;
        } else {
            text = `Example · ${AREAS[paperArea(hover)]} · Paper ${paperNumber(hover)} of 100. `;
            if (hover === pinned) {
                $('readout').replaceChildren(text, el('a', { href: '#ten-maps' }, 'See it on all ten maps'));
                return;
            }
            text += 'Select to compare its reading lists.';
        }
        $('readout').textContent = text;
    }

    function hit(plot, event) {
        const label = event.target?.closest('[data-area]');
        const r = plot.svg.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top;
        const nearest = (from, to, reach) => {
            let best = null, d = reach;
            for (let i = from; i < to; i++) { const p = point(plot, i), e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = i; } }
            return best;
        };
        const touch = event.pointerType === 'touch', named = label ? Number(label.dataset.area) : null;
        if (!plot.cloud) return named ?? nearest(0, 26, touch ? 22 : 12);
        // Only the two centres actually drawn can take a click away from a paper.
        if (named !== null) return named;
        for (const i of [state.area, viewOf(plot.side).nn[state.area][0]]) {
            const p=point(plot,i);
            if (Math.hypot(p[0]-x,p[1]-y)<7) return i;
        }
        return paperAt(plot.cloud,x,y,touch ? 16 : 7);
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
            if (i !== null && i < 26) choose({ area: i }); else pin(i === pinned ? null : i);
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
            else if (paperLayer() && /^[np]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                stepPaper(e.key.toLowerCase() === 'n' ? 1 : -1);
            }
        });
    }
    function pin(i, at = 'maps') {
        const previousLayer = paperLayer();
        hover = null;
        pinned = i;
        if (paperLayer() !== previousLayer || (i !== null && paperArea(i) !== state.area)) {
            if (i !== null) state.area = paperArea(i);
            update(true, at);
        } else {
            drawHover(); drawThumbs(); renderSelection(); writeHash(true, at);
        }
    }
    function stepPaper(step, at = 'maps') {
        const n = pinned === null ? (step > 0 ? 0 : 99) : (paperNumber(pinned) - 1 + step + 100) % 100;
        pin(26 + 100 * state.area + n, at);
    }
    $('trace').addEventListener('click', () => {
        stepPaper(1);
        $('next-paper').focus({ preventScroll: true });
        // Keep both copies of this paper visible, with the Next control within reach.
        const top = grid.getBoundingClientRect().top - nav.offsetHeight - 8;
        const bottom = $('steps').getBoundingClientRect().bottom - innerHeight + 8;
        if (top < 0 || bottom > 0) window.scrollBy({top:Math.max(top,bottom),behavior:motion()});
    });
    $('next-paper').addEventListener('click', () => stepPaper(1));
    $('clear-paper').addEventListener('click', () => {
        pin(null);
        $(paperLayer() ? 'trace' : 'show-papers').focus({ preventScroll: true });
    });
    /* Stacked maps: bring the other one into view if both fit on the screen. */
    function showBoth() {
        const r = grid.getBoundingClientRect();
        const top = nav.offsetHeight;
        if (r.height <= window.innerHeight - top && (r.top < top || r.bottom > window.innerHeight)) grid.scrollIntoView({ block: r.top < top ? 'start' : 'end', behavior: motion() });
    }
    const drawMaps = () => { plots.forEach(drawPlot); drawHover(); };

    /* ---------- What the two maps show ---------- */
    const countCache = new WeakMap();
    const listLength = () => +$('k-select').value;
    function countsOf(cell) {
        if (!countCache.has(cell)) countCache.set(cell, Object.create(null));
        const k = listLength(), cache = countCache.get(cell);
        if (!cache[k]) cache[k] = atob(cell.counts[k]);
        return cache[k];
    }
    function listMeans() {
        const raw = countsOf(samples[state.period][state.area]);
        let local = 0, open = 0;
        // Each starting paper has two counts for each of the 45 model pairs.
        for (let i=2*pairIndex(state.a,state.b); i<raw.length; i+=90) {
            local += raw.charCodeAt(i);
            open += raw.charCodeAt(i+1);
        }
        return [local/100, open/100];
    }
    function paperInfo(i) {
        const cell = samples[state.period][paperArea(i)], n = paperNumber(i) - 1;
        const [id, year, subfield] = cell.papers[n];
        const pos = 2 * (n * 45 + pairIndex(state.a, state.b));
        const raw = countsOf(cell);
        return { id, year, subfield, local: raw.charCodeAt(pos), open: raw.charCodeAt(pos + 1) };
    }
    const helpButton = (key, label) => el('button', { type: 'button', class: 'help-indicator', 'aria-label': 'Help: ' + label, onclick: () => openHelp(key) }, '[?]');
    $('list-title').append(helpButton('lists','papers that both models find'));
    function ranking(side) {
        const v = viewOf(side), cos = v.cosine[state.area];
        // Enough decimals to tell the three values apart.
        const d = [3, 4, 5, 6, 7, 8, 9, 10].find(n => new Set(cos.map(c => c.toFixed(n))).size === 3) || 10;
        return el('ol', { class: 'rank-list' }, v.nn[state.area].map((a, i) => el('li', {}, el('span', {}, i + 1 + '.'), el('span', {}, AREAS[a]), el('span', { class: 'cosine' }, cos[i].toFixed(d)))));
    }
    /* Keep the aggregate headline stable when a single reading list is inspected. */
    function renderSelection() {
        const A = MODELS[state.a], B = MODELS[state.b], area = AREAS[state.area], years = PERIODS[state.period];
        const [na, nb] = [0, 1].map(s => AREAS[viewOf(s).nn[state.area][0]]);
        const k = listLength(), [local, open] = listMeans();
        $('map-k').value = String(k);
        $('reading-lists').style.setProperty('--slot', (100/k)+'%');
        const paper = pinned === null ? null : paperInfo(pinned);
        const agreement = na===nb ? `Both models place ${na} closest to ${area}.` : `The models disagree on the closest area to ${area}.`;
        $('finding').replaceChildren(el('strong',{},agreement), ' Across 100 searches of the full collection, their lists share ',
            el('strong',{}, Number(open.toFixed(2))+' of '+k+' papers'), ' on average.');
        $('steps').hidden = !paper;
        $('trace').hidden = !paperLayer() || !!paper;
        $('list-title').querySelector('h3').textContent = paper ? 'Reading lists for one paper' : 'Papers that both models find';
        $('reading-lists').classList.toggle('is-example', !!paper);
        const row = (label, n) => el('div', { class: 'list-row' }, el('span', {}, label),
            el('span', { class: 'slots', 'aria-hidden': 'true' }, el('i', { style: `width:${100 * n / k}%` })),
            el('strong', { class: 'metric-value' }, `${n.toFixed(paper ? 0 : 2)} of ${k} papers (${pct(n / k)})`));
        const all = pairRow(state.a, state.b, k);
        const across = $('pair-baseline');
        const baseline = el('details', {id:'pair-baseline',open:!!across?.open},
            el('summary',{},'Across all areas and periods'),
            el('table',{class:'baseline'},
                head(['Models'],['Same area and period',1],['Full collection',1]),
                el('tbody',{},
                    ...[[A+' and '+B, +all.local_matched,+all.unrestricted],['Mean of 45 pairs',+summary('local',k).mean,+summary('index500',k).mean]]
                    .map(([name,same,full])=>el('tr',{},el('th',{scope:'row'},name),el('td',{},pct(same)),el('td',{},pct(full)))))));
        $('list-details').replaceChildren(
            el('p', {}, paper
                ? [el('strong',{},'Example '+paperNumber(pinned)+' of 100'), ` · ${paper.subfield}, ${paper.year}. `, el('a', { id: 'paper-link', href: 'https://openalex.org/' + paper.id, target: '_blank', rel: 'noopener noreferrer' }, 'View on OpenAlex')]
                : `Average for 100 starting papers in ${area}, ${years}.`),
            row('Same area and period', paper ? paper.local : local), row('Full collection', paper ? paper.open : open),
            ...(paper ? [el('p',{},`Average for the 100 starting papers in ${area}: ${local.toFixed(2)} within the area and period, ${open.toFixed(2)} in the full collection.`)] : []),
            baseline, el('a',{href:'#results','data-open':'tab-pairs'},'Compare all 45 pairs'));

        const p = profile(state.area);
        $('closest-areas').replaceChildren(
            el('div', { class: 'list-title' }, el('h3', {}, `Areas closest to ${area}`), helpButton('nearest', 'closest areas')),
            el('div', { class: 'rank-pair' }, [A, B].map((m, side) => el('div', {}, el('strong', {}, m), ranking(side)))),
            el('p', {}, `Across all periods, the closest area matches in ${matches(p)} of ${p.n} comparisons (${pct(+p.match_1)}). `,
                el('a', { href: '#results', 'data-open': 'tab-areas' }, 'Compare all 26 areas')));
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
    /* Pointing to a colour rings that centre on both maps and brings its papers forward. */
    function spotlight(i) { if (spot !== i) { spot = hover = i; drawMaps(); } }

    /* ---------- All ten maps ---------- */
    const thumbs = MODELS.map((m,i)=>{
        const canvas = el('canvas', {role:'img',tabindex:0,'aria-describedby':'ten-help ten-paper'});
        const variance = el('small',{}), near = el('span',{class:'near-name'});
        const line = el('p',{class:'thumb-near'},el('i',{'aria-hidden':'true'}),near);
        const compare = el('button',{type:'button',class:'win98-btn','data-thumb':i,onclick:()=>compareWith(i)});
        const role = el('span',{class:'thumb-role'});
        const node = el('div',{class:'thumb',tabindex:-1},
            el('div',{class:'thumb-title'},el('strong',{},m),variance),canvas,line,role,compare);
        const t = {i,node,canvas,near,line,variance,role,compare,base:el('canvas',{})};
        $('thumbs').append(node);
        canvas.addEventListener('click', e=>{
            if (!t.cloud) return;
            const r = canvas.getBoundingClientRect();
            const x=e.clientX-r.left-canvas.clientLeft, y=e.clientY-r.top-canvas.clientTop;
            const n = paperAt(t.cloud,x,y,10);
            if (n===null && pinned===null) return;
            pickInGrid(canvas,()=>pin(n===pinned ? null : n,'ten-maps'));
        });
        canvas.addEventListener('keydown', e=>{
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const delta={ArrowRight:1,ArrowLeft:-1,n:1,p:-1}[e.key];
            if (delta===undefined && !['Enter',' ','Escape'].includes(e.key)) return;
            e.preventDefault();
            pickInGrid(canvas,()=>{
                if (delta) stepPaper(delta,'ten-maps');
                else if (pinned!==null || e.key==='Escape') pin(null,'ten-maps');
                else stepPaper(1,'ten-maps');
            });
        });
        return t;
    });
    function pickInGrid(node, action) {
        const y = node.getBoundingClientRect().top;
        action();
        // Choosing another paper can change the heights of the area labels above it.
        window.scrollBy({top:node.getBoundingClientRect().top-y,behavior:'instant'});
        contextBar();
    }
    $('ten-clear').addEventListener('click',()=>{
        pickInGrid($('thumbs'),()=>pin(null,'ten-maps'));
        $('ten-maps').focus({preventScroll:true});
    });
    function compareWith(i) {
        state.b = i; hover = spot = null;
        update(null);
        goTo('maps', { node: thumbs[i].node, focus: thumbs[i].node, label: 'all ten models' });
    }
    function setModel(side, i) {
        const own = side ? 'b' : 'a', other = side ? 'a' : 'b';
        choose(state[other] === i ? { [own]: i, [other]: state[own] } : { [own]: i });
    }

    // The ten maps always show the same 2,600 papers, independently of the pair.
    const extents = new Map();
    function thumbExtent() {
        const key = state.period;
        if (!extents.has(key)) {
            let l=Infinity, r=-Infinity, b=Infinity, t=-Infinity;
            const include = (x,y)=>{ l=Math.min(l,x); r=Math.max(r,x); b=Math.min(b,y); t=Math.max(t,y); };
            for (const views of maps.views) {
                const v = views[state.period];
                for (const [x,y] of v.c) include(x,y);
                const p = papersOf(v);
                for (let k=0; k<p.length; k+=2) include(p[k],p[k+1]);
            }
            extents.set(key,{cx:(l+r)/2,cy:(b+t)/2,w:r-l,h:t-b});
        }
        return extents.get(key);
    }
    function drawThumbs() {
        const e=thumbExtent();
        const accent=cssVar('--accent-color'), clay=cssVar('--near-color');
        const dpr=Math.max(2,window.devicePixelRatio || 1);
        for (const t of thumbs) {
            const {i,canvas,base}=t,v=maps.views[i][state.period];
            const W=canvas.clientWidth,H=canvas.clientHeight;
            if (!W || !H) continue;
            const padding=5.5;
            const scale=Math.min((W-2*padding)/e.w,(H-2*padding)/e.h);
            const to=(x,y)=>[W/2+(x-e.cx)*scale,H/2-(y-e.cy)*scale];
            const key=[state.period,W,H,dpr].join('/');
            if (t.key!==key) {
                base.width=canvas.width=Math.round(W*dpr);
                base.height=canvas.height=Math.round(H*dpr);
                const bg=base.getContext('2d');
                bg.scale(dpr,dpr);
                t.cloud = paintCloud(bg,v,to,Math.max(.56,Math.min(.92,Math.min(W,H)*.0053)));
                t.key=key;
            }
            const ctx=canvas.getContext('2d');
            ctx.clearRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(base,0,0);
            ctx.save();ctx.scale(dpr,dpr);
            const disc=(x,y,r,fill,stroke,width)=>{
                ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
                if (fill) {ctx.fillStyle=fill;ctx.fill()}
                ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();
            };
            const near=v.nn[state.area][0], [x,y]=to(...v.c[state.area]), [nx,ny]=to(...v.c[near]);
            const radius=3.7, half=radius*.87;
            ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(nx,ny);
            ctx.setLineDash([2.5,2.5]);ctx.strokeStyle=clay;ctx.lineWidth=1.2;ctx.stroke();ctx.setLineDash([]);
            disc(x,y,radius,accent,'#fff',1.2);
            ctx.save();ctx.translate(nx,ny);ctx.rotate(Math.PI/4);ctx.fillStyle=clay;
            ctx.strokeStyle='#fff';ctx.lineWidth=1.1;
            ctx.fillRect(-half,-half,2*half,2*half);ctx.strokeRect(-half,-half,2*half,2*half);ctx.restore();
            if (pinned!==null && t.cloud) {
                const k=2*(pinned-26), px=t.cloud[k], py=t.cloud[k+1];
                disc(px,py,4.4,null,'#fff',3.5);
                disc(px,py,4.4,null,'#191919',1.6);
                disc(px,py,1.8,SHADES[paperArea(pinned)],'#fff',.8);
            }
            ctx.restore();
        }
        $('ten-paper').textContent = pinned===null
            ? 'Select a dot to follow the same paper across all ten maps.'
            : 'Example '+paperNumber(pinned)+' of 100 · '+AREAS[paperArea(pinned)];
        $('ten-paper').parentElement.classList.toggle('is-tracking',pinned!==null);
        $('ten-clear').hidden=pinned===null;
    }
    function renderThumbs() {
        const area=AREAS[state.area], tally=new Map();
        for (const t of thumbs) {
            const v=maps.views[t.i][state.period], near=v.nn[state.area][0];
            tally.set(near,(tally.get(near)||0)+1);
            t.near.textContent=short(near);
            t.near.title=AREAS[near];
            t.variance.textContent=v.variance.toFixed(1)+'%';
            t.variance.title='Variation among area centres shown on this map';
            t.canvas.setAttribute('aria-label',MODELS[t.i]+', '+PERIODS[state.period]+'. The area closest to '+area+' is '+AREAS[near]+'. '+v.variance.toFixed(1)+'% of variation among centres shown.');
            const side=t.i===state.a?'A':t.i===state.b?'B':null;
            t.role.hidden=!side;t.compare.hidden=!!side;
            t.role.textContent=side?'On map '+side:'';
            t.compare.textContent='Compare with '+MODELS[state.a];
            t.compare.setAttribute('aria-label','Compare '+MODELS[t.i]+' with '+MODELS[state.a]+' on the maps');
            t.node.classList.toggle('is-selected',!!side);
        }
        const order=[...tally].sort((a,b)=>b[1]-a[1]);
        const [[nearest,count]]=order;
        for (const t of thumbs) t.line.hidden=order.length===1;
        $('ten-area').textContent=area;
        $('ten-title').textContent='All ten models · '+area+', '+PERIODS[state.period];
        const same=order.length===1;
        const answer=same ? 'All ten models place '+AREAS[nearest]+' closest to '+area+'.'
            : order.length+' different areas rank closest to '+area+'.';
        const explanation = !same && count>order[1][1] ? ' '+count+' of the ten models choose '+AREAS[nearest]+'.' : '';
        $('ten-finding').replaceChildren(el('strong',{},answer),explanation);
    }


    /* ---------- Help ---------- */
    const HELP = {
        map: ['How to read the map',
            '<strong>One dot, one paper.</strong> I show the same 100 papers from each area for the years you choose. Select a dot to follow one example across models. The ring marks that paper. The blue circle and the diamond still refer to whole areas.',
            '<strong>The blue circle</strong> marks the selected area. I use every paper in the area and period to calculate its centre. I rescale the average vector to unit length, so the centre can fall outside the cloud of dots.',
            '<strong>The orange diamond</strong> marks the closest area in the full model. It can look farther away on a flat map. The percentage measures how much of the variation among the 26 centres fits on the page.'],
        lists: ['Papers that both models find', 'I take a starting paper and ask each model for the closest 10, 25 or 50 papers, depending on the list length you choose. The bars show how many papers are on <strong>both lists</strong>, whatever their order. If you follow one paper, you see its own count. Otherwise you see the average for 100 starting papers.', 'In the first search, the candidates come from the same area and period. In the second, they can be any of the other 499,999 papers. That changes both the number and the mix of candidates, and it gives the models more ways to differ.', 'A shared paper is not necessarily a better one. Two different lists can be equally useful.'],
        nearest: ['Closest areas', 'These are the three areas whose centres have the highest <strong>cosine similarity</strong> to the selected area. I use every paper in the period and the full vectors. The diamond on each map marks the first.', 'Compare the numbers within one model only. Each model spreads its vectors differently.', 'Close alternatives often swap places. When two models differ, the first choice of one is among the first three of the other in 84.9% of cases.']
    };
    function openHelp(key) {
        const [title, ...paragraphs] = HELP[key === 'areas' ? 'map' : key];
        if (key === 'areas') {
            paragraphs[0] = '<strong>One dot, one area.</strong> Select a grey dot to compare that area on both maps. Each centre uses all papers in that area and period.';
            paragraphs[1] = '<strong>The blue circle</strong> marks your area. Both maps use the same scale. Switching on <strong>Show sample papers</strong> adds 100 dots per area without moving either marker.';
        }
        $('help-title').textContent = title;
        $('help-content').innerHTML = paragraphs.map(p => `<p>${p}</p>`).join('');
        $('help').showModal();
    }
    document.querySelectorAll('.map-guide').forEach(button => button.addEventListener('click', () =>
        openHelp(button.closest('#maps') && !paperLayer() ? 'areas' : 'map')));
    $('help').addEventListener('click', e => { if (e.target === $('help') || e.target.closest('button')) $('help').close(); });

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

    /* ---------- Overall map ---------- */
    function renderOverall() {
        const rows = [['26 areas', 128, 'size128_field'], ['26 areas', 256, 'repeat256_field'], ['26 areas', 512, 'size512_field'],
            ['183 specialties', 128, 'size128_subfield183'], ['183 specialties', 256, 'size256_subfield183'], ['183 specialties', 512, 'size512_subfield183'],
            ['217 specialties', 256, 'repeat256_subfield217'], ['One specialty from each area', 256, 'nested26']];
        const get = (design, grouping) => +results.centres_summary.find(r => r.design === design && r.grouping === grouping).mean;
        $('overall-table').replaceChildren(
            head(['Groups'], ['Papers in each', 1], ['Mean agreement'], ['Real groups', 1], ['Random groups', 1]),
            el('tbody', {}, rows.map(([name, n, design]) => {
                const real = get(design, 'observed'), random = get(design, 'random');
                return el('tr', {}, el('th', { scope: 'row' }, name), el('td', { class: 'num' }, n),
                    el('td', {}, el('span', { class: 'track', 'aria-hidden': 'true' }, el('b', { style: `left:${100 * random}%;width:${100 * (real - random)}%` }), mark('open', 100 * random), mark('', 100 * real))),
                    el('td', { class: 'num' }, real.toFixed(3)), el('td', { class: 'num' }, random.toFixed(3)));
            })));
    }

    /* ---------- Research areas ---------- */
    const head = (...cols) => el('thead', {}, el('tr', {}, cols.map(([t, num]) => el('th', { scope: 'col', class: num ? 'num' : '' }, t))));
    const bar = (x, grey) => el('span', { class: 'bar' + (grey ? ' is-grey' : ''), 'aria-hidden': 'true' }, el('i', { style: `width:${100 * x}%` }));
    function renderAreas() {
        const years = PERIODS[state.period], start = String(PERIOD_START[state.period]), key = sort, k = listLength();
        $('areas-banner').textContent = `The first two measures cover all five periods. Rank correlation compares the order of the 25 other areas. The last two columns show the share of a list of ${k} papers in common in ${years}. Select a heading to sort or an area to compare.`;
        const column = (id, label, num) => el('th', { scope: 'col', class: num ? 'num' : '', 'aria-sort': id === sort ? ((id === 'name') !== reverse ? 'ascending' : 'descending') : null },
            el('button', { type: 'button', 'data-sort': id, onclick: () => {
                reverse = sort === id && !reverse;
                sort = id; renderAreas(); writeHash(true, 'results');
                $('area-table').querySelector(`[data-sort="${id}"]`).focus({ preventScroll: true });
            } }, label));
        const rows = AREAS.map((name, i) => {
            const p = profile(i), s = results.search_by_area_period.find(r => r.area === areaId(i) && r.period === start && +r.k === k);
            return { i, name, p, match: +p.match_1, rho: +p.mean_rho, local: +s.local, open: +s.open500 };
        }).sort((x, y) => key === 'name' ? x.name.localeCompare(y.name) : y[key] - x[key] || x.name.localeCompare(y.name));
        if (reverse) rows.reverse();
        $('area-table').replaceChildren(
            el('thead', {}, el('tr', {}, column('name', 'Research area'), el('td', {}), column('match', 'Same closest area', 1), column('rho', 'Rank correlation', 1), column('local', 'Shared, same area and period', 1), column('open', 'Shared, full collection', 1))),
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
            head(['Model'], ['Papers replaced, 0 to 100%'], ['Switch model', 1], ['Title only', 1], ['Abstract only', 1], ['Same closest area, title only', 1]),
            el('tbody', {}, rows.map(line)), el('tfoot', {}, line(all)));
        const more = rows.filter(r => r.title > r.sw).map(r => r.m);
        $('text-note').textContent = `The averages hide a split. For ${more.slice(0, -1).join(', ')} and ${more[more.length - 1]}, removing the abstract changes more papers than an average switch of model. For the other ${['', 'one', 'two', 'three', 'four', 'five'][10 - more.length] || 10 - more.length} it changes fewer. The last column compares the 26 areas with and without abstracts. Their mean agreement (corrected CKA) is ${avg('cka').toFixed(3)}.`;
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

    document.addEventListener('evidencechange', () => {
        writeHash(true, 'figures');
        contextBar();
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
    const atStart = () => pinned === null && $('k-select').value===filters.k && Object.entries(DEFAULTS).every(([k, v]) => state[k] === v);
    let pending = false; // the selection changed while the maps were out of sight
    function choose(change, at = 'maps') {
        if (change.papers === 0 || change.area !== undefined || (change.period !== undefined && change.period !== state.period)) pinned = null;
        Object.assign(state, change); hover = spot = null;
        pending = at === 'results' && !seen(box('maps'));
        update(true, at);
    }
    function update(push, at) {
        $('period-select').value = state.period;
        $('show-papers').checked = paperLayer();
        $('maps').classList.toggle('with-papers', paperLayer());
        $('maps').querySelector('.sample-key').hidden = !paperLayer();
        $('maps').querySelector('.other-key').hidden = paperLayer();
        $('area-count').textContent = 'Selected area · '+count(samples[state.period][state.area].areaSize)+' papers';
        $('model-a').value = state.a; $('model-b').value = state.b;
        $('area-value').textContent = AREAS[state.area];
        [...list.children].forEach((o, i) => { o.classList.toggle('is-selected', i === state.area); o.setAttribute('aria-selected', String(i === state.area)); });
        $('viewer-title').replaceChildren(`${MODELS[state.a]} and ${MODELS[state.b]} - ${AREAS[state.area]}, `, el('span', {}, PERIODS[state.period]));
        document.querySelectorAll('#area-legend button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.area === state.area)));
        [0, 1].forEach(s => $('title-' + s).replaceChildren(
            'Closest area: ', el('span', { class: 'near-name' }, AREAS[viewOf(s).nn[state.area][0]])));
        renderThumbs();
        setLimits(); drawMaps(); drawThumbs();
        renderSelection(); renderPairs(); renderAreas();
        if (push !== null) writeHash(push, at);
        contextBar();
    }
    $('period-select').addEventListener('change', e => choose({ period: +e.target.value }));
    $('show-papers').addEventListener('change', e => choose({ papers: e.target.checked ? 1 : 0 }));
    $('model-a').addEventListener('change', e => setModel(0, +e.target.value));
    $('model-b').addEventListener('change', e => setModel(1, +e.target.value));
    $('reset').addEventListener('click', () => { origin = null; pinned = null; $('k-select').value=filters.k; choose({ ...DEFAULTS }); $('show-papers').focus({ preventScroll: true }); });
    answers.forEach(b => b.addEventListener('click', () => {
        // Closing a longer answer above must not move the one just selected.
        const top = b.getBoundingClientRect().top;
        openAnswer(opened === b.id ? null : b.id);
        window.scrollBy({ top: b.getBoundingClientRect().top - top, behavior: 'instant' });
        writeHash(true, 'results'); contextBar();
    }));
    for (const id of ['map-k','k-select']) {
        $(id).addEventListener('change', e => {
            $('k-select').value = e.target.value;
            choose({}, id==='map-k' ? 'maps' : 'results');
        });
    }
    $('lag-select').addEventListener('change', () => { renderTime(); writeHash(true, 'results'); });
    window.addEventListener('hashchange', () => {
        origin = null; pending = false;
        const at = readHash();
        renderTime(); update(false, at);
    });

    /* ---------- Moving between the maps and the details ---------- */
    let origin = null; // where Back returns to
    const seen = r => r.top < window.innerHeight - 90 && r.bottom > 90;
    const box = id => (id === 'maps' ? grid : place(id)).getBoundingClientRect();
    function goTo(id, from) {
        origin = null;
        if (from) {
            const node = from.node || from;
            origin = { label: from.label, node, top: node.getBoundingClientRect().top, to: id, arrived: false, focus: from.focus, section: from.section };
        }
        // Keep the current selection in the address, so reloading and Back both work.
        writeHash(true, id);
        const card = place(id);
        let target = card, focus = card === $(id) ? card : $(opened);
        if (id === 'maps') {
            // From the menu, start at the filters. From a comparison keep both plots in view.
            if (!from) target = focus = $('map-controls');
            else if (box('maps').bottom - card.getBoundingClientRect().top > window.innerHeight - 108) target = grid;
        }
        target.scrollIntoView({ block: 'start', behavior: motion() });
        focus.focus({ preventScroll: true });
        contextBar();
    }
    function contextBar() {
        const maps = seen(box('maps'));
        if (maps) pending = false;
        const line = Math.min(180, window.innerHeight * 0.35);
        const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        const methodVisible = atEnd && $('method').getBoundingClientRect().top >= nav.offsetHeight - 3;
        const methodChosen = methodVisible && (location.hash === '#method' || new URLSearchParams(location.hash.slice(1)).get('at') === 'method');
        const here = atEnd ? (methodChosen ? 'method' : 'files') : sections.filter(id => $(id).getBoundingClientRect().top < line).pop() || 'maps';
        for (const a of nav.children) {
            if (a.hash === '#' + here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        }
        if (origin) {
            const there = seen(box(origin.to));
            if (there) origin.arrived = true;
            else if (origin.arrived) origin = null;
        }
        const back = !!origin && origin.arrived, show = pending && !maps && seen($('results').getBoundingClientRect());
        $('context-text').textContent = `${MODELS[state.a]} and ${MODELS[state.b]} - ${AREAS[state.area]}, ${PERIODS[state.period]}`;
        $('context-back').hidden = !back;
        if (back) $('context-back').textContent = 'Back to ' + origin.label;
        $('context-maps').hidden = !show;
        $('context-bar').classList.toggle('is-back', back && !show);
        $('context-bar').hidden = !back && !show;
    }
    $('context-maps').addEventListener('click', () => {
        // Come back to the table where the choice was made.
        const from = opened ? $(opened) : $('results');
        goTo('maps', { node: from, focus: from, label: 'the findings' });
    });
    $('context-back').addEventListener('click', () => {
        if (!origin) return;
        const o = origin; origin = null;
        writeHash(true, o.section || o.node.closest('section')?.id || 'results');
        window.scrollBy({ top: o.node.getBoundingClientRect().top - o.top, behavior: motion() });
        (o.focus || o.node).focus({ preventScroll: true });
        contextBar();
    });
    document.addEventListener('click', e => {
        const a = e.target.closest('a[href^="#"]');
        if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (a.dataset.example) {
            pinned = hover = spot = null;
            Object.assign(state, EXAMPLES[a.dataset.example], {papers:0});
            update(null);
        }
        if (a.dataset.open) openAnswer(a.dataset.open);
        else if (a.hash === '#results') openAnswer(null);
        if (a.dataset.figure) window.scienceEvidence.read(new URLSearchParams({fig:a.dataset.figure}));
        if (a.dataset.table) window.scienceEvidence.read(new URLSearchParams({table:a.dataset.table}));
        const from = a.closest('.answer') ? { node: a, label: 'the findings' }
            : a.closest('#maps') ? { node: grid, focus: $('maps'), label: 'the two maps' }
            : a.closest('.description-section') ? { node: a, section: 'method', label: 'the method' } : null;
        goTo(a.getAttribute('href').slice(1), from);
    });
    let waiting = false;
    window.addEventListener('scroll', () => {
        if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; contextBar(); }); }
    }, { passive: true });

    const startAt = readHash();
    renderOverall(); renderText(); renderTime(); renderSpread();
    update(false, startAt);
    if (startAt) {
        const land = () => (startAt === 'maps' ? $('map-controls') : place(startAt)).scrollIntoView();
        land();
        window.addEventListener('load', () => setTimeout(land)); // Safari goes back to the top while loading
    }
    new ResizeObserver(() => { drawMaps(); drawThumbs(); contextBar(); }).observe($('plot-0'));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { textSizes = null; drawMaps(); });
})();
