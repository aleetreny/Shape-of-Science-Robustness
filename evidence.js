/* Figures and tables from the article, plus the measurements behind them. */
'use strict';
(function () {
    const $ = id => document.getElementById(id);
    const catalog = window.SCIENCE_CATALOG;
    const source = window.SCIENCE_CSV;
    const kind = $('evidence-kind'), topic = $('evidence-topic'), item = $('evidence-item');
    const display = $('figure-area'), image = $('figure-image'), size = $('figure-size');
    const search = $('filter-rows'), page = $('rows-page'), exportLink = $('download-rows');
    const format = n => n.toLocaleString('en-US');
    const node = (tag, text, cls) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (cls) el.className = cls;
        return el;
    };
    const labels = { figures: 'Figure', tables: 'Table', datasets: 'Data file' };
    const byId = (kind, id) => catalog[kind].find(entry => entry.id === id);
    const grouped = (select, entries, grouping, describe) => {
        const groups = new Map();
        select.replaceChildren();
        for (const entry of entries) {
            const group = grouping(entry);
            if (!groups.has(group)) {
                const opt = node('optgroup');
                opt.label = group;
                select.append(opt);
                groups.set(group, opt);
            }
            groups.get(group).append(new Option(describe(entry), entry.id));
        }
    };
    const topics = [...new Map(catalog.datasets.map(d => [d.group,d])).values()];
    grouped(topic, topics, x => x.version === 'revision' ? 'Article and revision' : 'Original release 1.1.0', x => x.group);
    Array.from(topic.options).forEach((opt,i) => { opt.value = topics[i].group; });
    const recent = { figures: '1', tables: '1', datasets: 'centros' };
    let current, activeURL = null, generation = 0, pending;
    let rows = [], matches = [], columns = [], rowNames = [], shownPage = 1;
    const sizeOfPage = 50;
    function enlarge(on) {
        size.setAttribute('aria-expanded', String(on));
        size.textContent = on ? 'Fit to width' : 'Enlarge here';
        display.classList.toggle('enlarged', on);
        $('size-help').hidden = !on;
        display.scrollTop = display.scrollLeft = 0;
        display.tabIndex = on ? 0 : -1;
    }
    function fit() {
        enlarge(false);
        size.focus({preventScroll:true});
        if (size.getBoundingClientRect().top < 0 || size.getBoundingClientRect().bottom > innerHeight)
            size.scrollIntoView({block:'nearest'});
    }
    size.addEventListener('click', () => {
        if (display.classList.contains('enlarged')) return fit();
        enlarge(true);
        display.focus({preventScroll:true});
        if (display.getBoundingClientRect().top < 0) display.scrollIntoView({block:'start'});
    });
    $('paper-figure').addEventListener('keydown', e => {
        if (e.key === 'Escape' && display.classList.contains('enlarged')) { e.preventDefault(); fit(); }
    });

    const related = {
        figures: {
            1:'centros', 2:'search_pairs', 3:'texto_por_modelo', 4:'oposicion',
            S1:'robustness_v2-input_alert_transition_counts', S2:'prepaper_v1-subfield_examples',
            S3:'prepaper_v1-article_relations_readable', S4:'checklist_v1-temporal_by_field',
            S5:'robustness_v2-structure_medicine_composition_summary', S6:'analysis_v1-shape_by_pair',
            S7:'morphology_pilot_v1-sample_size', S8:'morphology_pilot_v1-control_rank_stability',
            S10:'field_pair_summary_v1-pair_summary',
            S11:'robustness_closure_v1-headline_grand_repetitions', S12:'search_pairs', S13:'perfiles'
        },
        tables: {
            3:'centres_summary', S1:'checklist_v1-cell_composition', S2:'checklist_v1-input_tokens_and_truncation',
            S4:'robustness_v2-controls_original_50_alerts', S5:'robustness_v2-input_input_effect_by_model',
            S6:'robustness_v2-input_alert_transition_counts', S7:'robustness_v2-structure_paired_scope_summary',
            S8:'prepaper_v1-paper_examples_readable', S9:'checklist_v1-temporal_by_field',
            S10:'robustness_v2-structure_medicine_composition_summary', S11:'robustness_v2-families_identifiability',
            S12:'morphology_pilot_v1-selection_stability',
            S14:'field_pair_summary_v1-classification_summary', S15:'robustness_closure_v1-model_panel_summary_full_alternatives',
            S16:'field_pair_summary_v1-control_summary', S18:'centres_summary', S19:'quality_summary',
            S20:'morphology_centering_summary', S21:'search_summary', S22:'table_S22'
        }
    };
    const crossReferences = {
        'figures/S9':['tables','S13'],
        'tables/1':['tables','S1'],
        'tables/2':['tables','S2'],
        'tables/S3':['tables','1'],
        'tables/S13':['figures','S9']
    };
    function relatedLink() {
        const area = $('related-data');
        area.replaceChildren();
        if (kind.value==='datasets') return;
        if (kind.value==='tables' && item.value==='S17') {
            const link = node('a','Get the archived files on Zenodo');
            link.href = document.querySelector('.file-table a[href^="https://doi.org/"]').href;
            area.append(link);
            return;
        }
        const [type,id] = crossReferences[kind.value+'/'+item.value] || ['datasets',related[kind.value][item.value]];
        const entry = byId(type,id);
        const prefix = type==='datasets' ? '' : labels[type]+' '+id+'. ';
        const link = node('a',prefix+entry.title);
        const key = {figures:'fig',tables:'table',datasets:'data'}[type];
        link.href = '#'+new URLSearchParams({[key]:id,at:'figures'});
        link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            change(type,id);
            $('figures').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
            kind.focus({preventScroll:true});
        });
        area.append(type==='datasets'?'Related data · ':'See ',link);
    }

    const models = new Map(window.SCIENCE_MAPS.models.map(name=>[name.toLowerCase(),name]));
    const columnNames = {
        model_a:'Model A', model_b:'Model B', k:'List length', field_id:'Area ID',
        period_a:'Period A',period_b:'Period B', field_a:'Area A',field_b:'Area B',
        cka:'CKA',rho:'Rank correlation',match_1:'Closest area',overlap_3:'Closest three',
        title_cka:'CKA with titles only',title_rho:'Rank correlation with titles only',
        original400:'First 400,000', local_matched:'Same area and period',
        change_500_minus_400_pp:'Full minus first 400,000 (pp)', change_500_minus_local_pp:'Full minus local (pp)',
        difference_pp:'Difference (pp)', open400:'First 400,000',open500:'Full collection'
    };
    function columnLabel(h) {
        if (h==='unrestricted' && current.id==='search_pairs') return 'Full collection';
        if (h==='cka' && current.id==='centros') return 'Corrected CKA';
        return columnNames[h] || h.replace(/_/g,' ').replace(/^./, c=>c.toUpperCase());
    }
    const isNumber = /^[-+−]?\d[\d,.%°–/+ -]*(?:e[+-]?\d+)?$/i;
    function cellText(header, value) {
        if (/^(field|field_id|field_a|field_b|area|omitted_field|closest_a|closest_b)$/.test(header) &&
            /^(1[1-9]|2\d|3[0-6])$/.test(value)) {
            return window.SCIENCE_MAPS.areas[+value - 11] + ' (' + value + ')';
        }
        if (models.has(value)) return models.get(value);
        if (current.id==='centros' && (header==='contrast'||header==='panel')) return value.replace(/_/g,' ');
        if (/^period(?:_a|_b)?$/.test(header) && /^20(?:00|05|10|15|20)$/.test(value))
            return value+'–'+String(+value+4).slice(-2);
        if (/^[-+]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) {
            if ((current.id==='search_pairs' && /^(local_matched|unrestricted|original400)$/.test(header)) ||
                (current.id==='texto_por_modelo' && /^(model_change|title_only|abstract_only)$/.test(header)))
                return (+value*100).toFixed(2)+'%';
            if (current.id==='search_by_area_period' && /^(local|open400|open500)$/.test(header))
                return (+value).toFixed(2)+'%';
            if (['texto_por_modelo','search_pairs'].includes(current.id) && header.endsWith('_pp'))
                return (+value).toFixed(2);
            if (value.includes('.') && value.length>7) return String(Number((+value).toPrecision(5)));
        }
        return value;
    }
    function makeTable({headers, groups, rows: lines}, title, raw = false) {
        const wrap = node('div', undefined, 'evidence-scroll');
        wrap.setAttribute('role','region');
        wrap.setAttribute('aria-label', title);
        const table = node('table', undefined, 'evidence-table');
        table.setAttribute('aria-label', title);
        const thead = table.createTHead();
        if (groups) {
            const top = thead.insertRow();
            top.append(node('th',''));
            for (const group of groups) {
                const header = node('th',group);
                header.colSpan = 3; header.scope = 'colgroup';
                top.append(header);
            }
        }
        const names = thead.insertRow();
        for (const h of headers) {
            const label = raw ? columnLabel(h) : h;
            const head = node('th', label);
            if (raw) head.title = h;
            head.scope = 'col'; names.append(head);
        }
        const body = table.createTBody();
        for (const line of lines) {
            const tr = body.insertRow();
            line.forEach((v,j) => {
                const plain = raw ? cellText(headers[j], v) : v;
                const cell = node(j===0 ? 'th':'td', plain);
                if (j===0) cell.scope = 'row';
                if (isNumber.test(plain)) cell.className = 'numeric';
                else if (/[a-f0-9]{35}/.test(v)) cell.className = 'identifier';
                else if (plain.length > 42) cell.className = 'sentence';
                if (raw && v!==plain) cell.title=v;
                tr.append(cell);
            });
        }
        const firstIsShort = lines.every(row=>row[0].length<37);
        if (firstIsShort) table.classList.add('pin-first');
        wrap.append(table);
        requestAnimationFrame(() => {
            if (!wrap.isConnected) return;
            if (names.cells[0].offsetWidth > wrap.clientWidth * .45) table.classList.remove('pin-first');
            if (wrap.scrollWidth > wrap.clientWidth+1 || wrap.scrollHeight > wrap.clientHeight+1) wrap.tabIndex = 0;
        });
        return wrap;
    }
    function showTable(entry) {
        const target = $('paper-table');
        target.replaceChildren();
        for (const panel of entry.panels) {
            if (panel.title) target.append(node('h4',panel.title));
            target.append(makeTable(panel, entry.title + (panel.title ? ' · ' + panel.title : '')));
        }
        for (const note of entry.notes) target.append(node('p',note));
    }

    // Only the chosen file is transferred. Each payload is an exact gzip copy
    // of the released CSV, so the download preserves quoting and precision.
    async function readCSV(entry) {
        if (!source[entry.key]) await new Promise((resolve,reject) => {
            const tag = document.createElement('script');
            tag.src = 'assets/measurements/' + entry.key + '.js';
            tag.onload = () => { tag.remove();resolve(); };
            tag.onerror = () => { tag.remove();reject(new Error('File unavailable')); };
            document.head.append(tag);
        });
        const bytes = Uint8Array.from(atob(source[entry.key]), x=>x.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Response(stream).text();
    }
    // Quoted titles can contain commas, doubled quotation marks and newlines.
    function parseCSV(text) {
        const out = [];
        let row = [], start = 0, quoted = false;
        for (let i=0; i<=text.length; i++) {
            const ch = text[i];
            if (ch === '"') {
                if (quoted && text[i+1] === '"') i++;
                else quoted = !quoted;
            } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r' || i===text.length)) {
                if (i===text.length && start===i && !row.length) break;
                const value = text.slice(start,i);
                row.push(value[0]==='"' ? value.slice(1,-1).replace(/""/g,'"') : value);
                if (ch!==',') {
                    out.push(row);row=[];
                    if (ch==='\r' && text[i+1]==='\n') i++;
                }
                start=i+1;
            }
        }
        if (quoted) throw new Error('Unclosed quote');
        return out;
    }
    function renderRows(n) {
        const pages = Math.ceil(matches.length/sizeOfPage);
        shownPage = Math.max(1,Math.min(pages,n|0));
        const offset=(shownPage-1)*sizeOfPage, end=Math.min(matches.length,offset+sizeOfPage);
        const count=matches.length;
        $('data-count').textContent = count ? (pages>1 ? format(offset+1)+'–'+format(end)+' of ' : '')+
            format(count)+(count===1?' row':' rows') + (count===rows.length?'':' matched') :
            'No matching rows. Try a shorter search or clear the filter.';
        $('data-paging').hidden=pages<=1;
        $('rows-back').disabled=shownPage===1;
        $('rows-forward').disabled=shownPage>=pages;
        page.max=Math.max(1,pages); page.value=shownPage;
        $('page-count').textContent='of '+format(pages);
        const target=$('data-table');
        target.replaceChildren();
        if (count) target.append(makeTable({headers:columns,rows:matches.slice(offset,end)},current.title,true));
    }
    function filterRows() {
        const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
        if (terms.length && !rowNames.length) {
            rowNames=rows.map(row=>row.map((v,j)=>{
                const shown=cellText(columns[j],v);
                return shown===v ? v : shown+' '+v;
            }).join(' ').toLowerCase().replace(/_/g,' '));
        }
        matches=terms.length ? rows.filter((_,i)=>terms.every(t=>rowNames[i].includes(t.replace(/_/g,' ')))) : rows;
        renderRows(1);
    }
    search.addEventListener('input', () => { clearTimeout(pending); pending=setTimeout(filterRows,100); });
    $('rows-forward').addEventListener('click',()=>renderRows(shownPage+1));
    $('rows-back').addEventListener('click',()=>renderRows(shownPage-1));
    page.addEventListener('change',()=>renderRows(page.valueAsNumber || shownPage));
    page.addEventListener('keydown',e=>{ if(e.key==='Enter'){e.preventDefault();renderRows(page.valueAsNumber || shownPage);} });
    async function showData(entry, token) {
        $('data-count').textContent='Loading the selected file…';
        $('data-paging').hidden=true;
        $('data-table').replaceChildren();
        exportLink.hidden=true;
        search.value='';search.disabled=true;
        const fileName=entry.files[0].split('/').pop();
        const origin=entry.version==='revision' ? 'Article and revision' : 'Original release 1.1.0';
        $('evidence-source').textContent='I round long decimals here. The CSV keeps the original values and column names. '+origin+' · '+entry.files.join(' · ') + (entry.files.length>1 ? ' (identical copies)' : '');
        $('evidence-caption').textContent=entry.note || '';
        try {
            const text = await readCSV(entry);
            if (token!==generation) return;
            const records = parseCSV(text);
            if (records.length !== entry.rows + 1 || records.some(r=>r.length!==entry.columns))
                throw new Error('Unexpected shape of data');
            columns=records.shift(); rows=matches=records;
            activeURL=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
            exportLink.href=activeURL;
            exportLink.download=fileName;
            exportLink.textContent=entry.rows===1 ? 'Download CSV' : 'Download all '+format(entry.rows)+' rows (CSV)';
            exportLink.hidden=false;
            search.disabled=false;
            renderRows(1);
        } catch (error) {
            if (token!==generation) return;
            $('data-count').textContent='I could not load this file. Reload the page or see the archives under Files.';
            console.error(error);
        }
    }
    function select(type,id) {
        const entry=byId(type,id)||catalog[type][0];
        if (entry===current && item.value===entry.id && kind.value===type) {
            if (type==='figures') enlarge(false);
            return;
        }
        generation++;
        clearTimeout(pending);
        if(activeURL){URL.revokeObjectURL(activeURL);activeURL=null;}
        rows=matches=columns=rowNames=[];
        current=entry;recent[type]=entry.id;kind.value=type;
        $('topic-label').hidden=type!=='datasets';
        $('evidence-item-label').textContent=labels[type];
        if(type==='datasets'){
            topic.value=entry.group;
            item.replaceChildren(...catalog[type].filter(x=>x.group===entry.group)
                .map(x=>new Option(x.title,x.id)));
        }else{
            grouped(item,catalog[type], x=>x.id.startsWith('S')?'Supplement':'Article', x=>x.id+' · '+x.title);
        }
        item.value=entry.id;
        $('paper-figure').hidden=type!=='figures';
        $('paper-table').hidden=type!=='tables';
        $('paper-data').hidden=type!=='datasets';
        $('evidence-title').textContent=type==='datasets' ? entry.title : labels[type]+' '+entry.id+'. '+entry.title;
        const caption=$('evidence-caption');
        if(type==='figures') $('paper-figure').after(caption);
        else $('evidence-title').after(caption);
        caption.textContent=type==='tables' && entry.caption!==entry.title+'.' ? entry.caption : '';
        if(type==='figures'){
            enlarge(false);
            image.alt=entry.title;
            image.setAttribute('aria-describedby','evidence-caption');
            image.width=Math.round(entry.width*2);image.height=Math.round(entry.height*2);
            image.src=figureSource(entry.id);
            $('evidence-caption').textContent=entry.caption;
        }else if(type==='tables')showTable(entry);
        else showData(entry,generation);
        relatedLink();
    }
    function figureSource(id) { return 'assets/figure-'+id+'.svg'; }
    function change(type,id) {
        select(type,id);
        document.dispatchEvent(new Event('evidencechange'));
    }
    kind.addEventListener('change',()=>change(kind.value,recent[kind.value]));
    item.addEventListener('change',()=>change(kind.value,item.value));
    topic.addEventListener('change',()=>change('datasets',catalog.datasets.find(x=>x.group===topic.value).id));
    window.scienceEvidence={
        read(q) {
            if(q.has('data'))select('datasets',q.get('data'));
            else if(q.has('table'))select('tables',q.get('table'));
            else select('figures',(q.get('fig')||'1').replace(/^figure-tab-/,''));
        },
        write(q) {
            if(kind.value==='tables')q.set('table',item.value);
            else if(kind.value==='datasets')q.set('data',item.value);
            else if(item.value!=='1')q.set('fig','figure-tab-'+item.value);
        }
    };
})();
