import React, { useEffect, useRef, useState } from 'react';
import {MolecularArt} from './AccessPage';
import {MotionLogo} from './InteractiveScience';
import Analytics from './Analytics';
import Algorithms from './Algorithms';
import PredictionExplanation from './PredictionExplanation';
import ProjectAssistant from './ProjectAssistant';
import { fetchApi, errorMessage } from './api.js';
import { Sidebar, Stats, Results, Detail, About } from './components.jsx';
import DnaAnimation from './DnaAnimation.jsx';
import EvidencePanel from './EvidencePanel.jsx';
import AnnotationPrediction from './AnnotationPrediction.jsx';
import AnnotationEvaluation from './AnnotationEvaluation.jsx';
import Tp53Evidence from './Tp53Evidence.jsx';
import Brca1Evidence from './Brca1Evidence.jsx';
import MolecularJourney from './MolecularJourney.jsx';
import RankingPanel, {ModelCharts} from './RankingPanel.jsx';

export default function App() {
  const routes={overview:'Overview',cohort:'Variant cohort',analytics:'Classification charts',algorithms:'Algorithms',explain:'Explainable AI',explorer:'Variant explorer',evidence:'Biological evidence',models:'Model performance',studio:'Molecular studio',about:'Data & methodology',settings:'Settings'};
  const readRoute=()=>{const r=location.hash.replace(/^#\/?/,'');return Object.hasOwn(routes,r)?r:'overview';};
  const [page,setPage]=useState(readRoute);
  useEffect(()=>{const listener=()=>{setPage(readRoute());window.scrollTo(0,0);};window.addEventListener('hashchange',listener);return()=>window.removeEventListener('hashchange',listener);},[]);
  const go=p=>{location.hash='/'+p;};
  const [theme,setTheme] = useState(()=>{try{return localStorage.getItem('genevista-theme')==='light'?'light':'dark';}catch{return 'dark';}});
  useEffect(()=>{document.documentElement.dataset.theme=theme;try{localStorage.setItem('genevista-theme',theme);}catch{}},[theme]);
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState('');
  const [statsAttempt, setStatsAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(null);
  const searchController = useRef(null);
  const detailController = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setStatsError('');
    fetchApi('/api/stats', controller.signal).then(setStats).catch(error => {
      if (!controller.signal.aborted) setStatsError(errorMessage(error));
    });
    return () => controller.abort();
  }, [statsAttempt]);
  useEffect(() => () => { searchController.current?.abort(); detailController.current?.abort(); }, []);

  function closeDetail() {
    detailController.current?.abort(); setSelected(null); inputRef.current?.focus();
  }
  async function openDetail(id) {
    detailController.current?.abort();
    const controller = new AbortController(); detailController.current = controller;
    setSelected({ id, loading: true });
    try {
      const data = await fetchApi('/api/variants/' + encodeURIComponent(id), controller.signal);
      if (!controller.signal.aborted) setSelected({ id, data, loading: false });
    } catch (error) {
      if (!controller.signal.aborted) setSelected({ id, error: errorMessage(error), loading: false });
    }
  }
  async function runSearch(value, more = false) {
    const cleaned = value.trim();
    if (!cleaned) {setMessage('Enter an exact gene symbol or numeric variant ID.'); return;}
    searchController.current?.abort();
    const controller = new AbortController(); searchController.current = controller;
    if (!more) {setResult(null); detailController.current?.abort(); setSelected(null); setQuery(cleaned);}
    setSearching(true); setMessage(more ? 'Loading more variants…' : `Searching for ${cleaned}…`);
    try {
      const params = new URLSearchParams({ q: cleaned, limit: '20', after_id: String(more ? result.next_after_id : 0) });
      const data = await fetchApi('/api/variants/search?' + params, controller.signal);
      if (controller.signal.aborted) return;
      setResult(previous => more ? { ...data, items: [...previous.items, ...data.items] } : data);
      setMessage(data.items.length || more ? '' : `No results for “${cleaned}”${stats?.dataset_mode === 'demo' ? ' in the demo sample' : ''}. Try BRCA1 or variant 37565.`);
      if (!more && data.search_type === 'variant_id' && data.items.length) openDetail(data.items[0].variation_id);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorMessage(error));
    } finally {if (!controller.signal.aborted) setSearching(false);}
  }
  return <div className="gv-workspace" data-motion={motion}>
    <aside className="gv-sidebar"><a className="gv-wordmark" href="#/overview"><MotionLogo/>Gene<span>VISTA</span></a><p className="gv-sidebar-caption">GENOMIC RESEARCH WORKSPACE</p><p className="gv-nav-label">DISCOVER</p><nav aria-label="Workspace pages">{Object.entries(routes).map(([key,title],i)=><a key={key} href={'#/'+key} className={page===key?'active':''} aria-current={page===key?'page':undefined}><span aria-hidden="true">{['01','02','03','04','05','06','07','08','09','10','11'][i]}</span>{title}{page===key&&<i/>}</a>)}</nav><div className="gv-sidebar-foot"><span className="gv-live-dot"/> Local research workspace<p>Evidence informs discovery.</p><a href="?legacy=1">View original layout ↗</a></div></aside>
    <main className="gv-main"><header className="gv-workspace-top"><span>Workspace <span className="slash">/</span> <strong>{routes[page]}</strong></span><span className="gv-service">{statsError?'Service unavailable':stats?'● Connected':'Connecting…'}</span></header>
    <div className="gv-page" key={page}>
    {statsError&&<div className="notice error" role="alert">{statsError} <button onClick={()=>setStatsAttempt(v=>v+1)}>Retry</button></div>}
    {stats?.dataset_mode==='demo'&&<p className="notice">Demo dataset: {stats.variant_count.toLocaleString()} selected records. Searches are limited to this sample.</p>}
    {page==='overview'&&<><section className="gv-dashboard-hero"><div><p className="gv-kicker">WELCOME TO GENEVISTA</p><h1>Small changes.<br/><em>Meaningful discoveries.</em></h1><p>Your workspace for genetic variation, biological evidence and transparent model evaluation.</p><button className="gv-primary" onClick={()=>go('explorer')}>Explore a variant <span>↗</span></button><a className="gv-secondary-link" href="#/studio">Discover the molecular journey →</a></div></section><Stats data={stats}/><Analytics compact/><div className="gv-section-label"><h2>Where will you start?</h2><span>ONE WORKSPACE. DISTINCT PERSPECTIVES.</span></div><section className="gv-destinations">{[['01','Variant explorer','Search a gene or variant. Compare recorded labels with model predictions.','explorer'],['02','Biological evidence','Review functional assays, gene–disease evidence and annotation matches.','evidence'],['03','Model performance','Understand training results, class-level precision and prediction errors.','models']].map(([n,t,d,r])=><a href={'#/'+r} key={r}><span className="gv-destination-number">{n}</span><h3>{t} ↗</h3><p>{d}</p></a>)}</section><div className="gv-research-note"><span>RESEARCH, WITH CONTEXT</span><p>Recorded classifications, model estimates and measured evidence remain separate. Predictions do not establish a clinical diagnosis.</p></div><section aria-label="Overview DNA animation"><DnaAnimation motion={motion} variant={selected?.data?.latest_details} onToggleMotion={()=>setMotion(v=>!v)}/></section></>}
    {page==='cohort'&&<><div className="gv-page-heading"><p className="gv-kicker">THE DATA BEHIND THE PROJECT</p><h1>Variant cohort</h1><p>Prepared ClinVar records: DNA variant annotations, recorded classes and historical observations.</p></div><Stats data={stats}/><div className="algorithm-list"><article className="chart-card"><h2>What do these counts mean?</h2><p>Retained variants are records in the latest processed dataset. Timelines connect variant observations across saved releases. Gene-symbol links connect variants to genes; they are not a count of unique genes.</p><p>The full knowledge base is larger than the eligible, annotation-matched cohort used by a particular model.</p></article><article className="chart-card"><h2>Saved releases</h2><p>A snapshot is a saved copy of the source data at a particular time, not a live feed.</p><ul>{stats?.snapshots.map(s=><li key={s}>{s}</li>)}</ul><p>Latest prepared release: {stats?.latest_snapshot||'Loading?'}</p></article></div><About/><a className="gv-secondary-link" href="#/analytics">See evaluated class distribution ?</a></>}
    {page==='analytics'&&<Analytics/>}
    {page==='algorithms'&&<Algorithms/>}
    {page==='explain'&&<><div className="gv-page-heading"><p className="gv-kicker">EXPLAINABLE AI</p><h1>Why this prediction?</h1><p>Inspect feature contributions for the selected variant, using the active annotation model.</p></div>{selected?.data?<><div className="gv-selected">Selected variant: {selected.id}<a href="#/explorer">Change variant ?</a></div><PredictionExplanation key={selected.id} id={selected.id}/></>:<div className="gv-page-empty"><h2>Select a variant first</h2><p>Open Variant explorer, search a gene or variation ID and choose View.</p><button className="gv-primary" onClick={()=>go('explorer')}>Open variant explorer ?</button></div>}</>}
    {page==='explorer'&&<><div className="gv-page-heading"><p className="gv-kicker">SEARCH & INTERPRET</p><h1>Variant explorer</h1><p>Start with an exact gene symbol or a ClinVar variation ID.</p></div>      <section className="search-panel" id="explorer"><div><p className="eyebrow">EXPLORE THE DATA</p><h2>Start with a gene or variant.</h2></div>
        <form onSubmit={event => { event.preventDefault(); runSearch(query); }}>
          <label className="sr-only" htmlFor="query">Exact gene symbol or numeric variant ID</label>
          <div className="search-input"><span aria-hidden="true">⌕</span><input id="query" ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="Enter a gene symbol or VariationID" maxLength={100} required autoComplete="off" /><button disabled={searching} type="submit">{searching ? 'Searching…' : 'Search'} <span aria-hidden="true">→</span></button></div>
        </form>
        <div className="examples"><span>TRY AN EXAMPLE</span>{['BRCA1', 'TP53', '17660', '37565'].map(value => <button key={value} onClick={() => runSearch(value)}>{value === '17660' ? 'Variant 17660' : value === '37565' ? 'VUS 37565' : value}</button>)}<small>Exact gene symbols · Numeric variant IDs</small></div>
      </section>
      <nav className="section-tabs" aria-label="Evidence sections"><a href="#/explorer">Variant summaries</a><a href="#/studio">Sequence & substitutions</a><a href="#/about">Data provenance</a><a href="https://www.ncbi.nlm.nih.gov/clinvar/" target="_blank" rel="noreferrer">ClinVar ↗</a></nav>
      <div id="variant-results" className="search-status" role="status" aria-live="polite">{message}</div>
      {!result && !searching && <section className="empty-results"><h2>Variant summaries</h2><p>Search for a gene or variant above to view classifications, review status, and snapshot history.</p><div className="empty-columns" aria-hidden="true"><span>Variant</span><span>Gene</span><span>Classification</span><span>History</span></div></section>}
      <Results result={result} loading={searching} onMore={() => runSearch(result.query, true)} onSelect={openDetail} />
      <Detail selected={selected} onClose={closeDetail} onRetry={() => openDetail(selected.id)} />
      <AnnotationPrediction selected={selected} />
      {selected&&<div className="gv-next-links"><a href="#/evidence">Explore biological evidence →</a><a href="#/studio">Open molecular studio →</a></div>}
</>}
    {page==='evidence'&&<><div className="gv-page-heading"><p className="gv-kicker">THE EVIDENCE BEHIND THE VARIANT</p><h1>Biological evidence</h1><p>Functional measurements, recorded gene–disease relationships and exploratory rankings.</p></div>{selected?<div className="gv-selected">Selected variant: <strong>{selected.id}</strong><a href="#/explorer">Change variant →</a></div>:<div className="gv-page-empty"><span>⌬</span><h2>Select a variant to begin</h2><p>Evidence follows your selected variant across the workspace.</p><button className="gv-primary" onClick={()=>go('explorer')}>Open variant explorer →</button></div>}{selected&&<><EvidencePanel selected={selected}/><Tp53Evidence selected={selected}/><Brca1Evidence selected={selected}/><RankingPanel selected={selected}/></>}</>}
    {page==='models'&&<><div className="gv-page-heading"><p className="gv-kicker">MEASURED, NOT ASSUMED</p><h1>Model performance</h1><p>Saved evaluation results and class-level performance. Research candidates and the active predictor are identified separately.</p></div><AnnotationEvaluation/><details className="legacy-experiment"><summary>Earlier VUS reclassification experiment</summary><ModelCharts/></details></>}
    {page==='studio'&&<><div className="gv-page-heading"><p className="gv-kicker">FOLLOW THE BIOLOGY</p><h1>Molecular studio</h1><p>Explore DNA, genes, variants and proteins through an interactive educational journey.</p><button className="secondary" onClick={()=>setMotion(v=>!v)}>{motion?'Pause animations':'Play animations'}</button></div><MolecularJourney motion={motion} theme={theme} variant={selected?.data?.latest_details}/><DnaAnimation variant={selected?.data?.latest_details} motion={motion} onToggleMotion={()=>setMotion(v=>!v)}/></>}
    {page==='about'&&<><div className="gv-page-heading"><p className="gv-kicker">KNOW YOUR SOURCES</p><h1>Data & methodology</h1><p>Explore the provenance, scope and limitations of the research workspace.</p></div><Stats data={stats}/><About/></>}
    {page==='settings'&&<><div className="gv-page-heading"><p className="gv-kicker">YOUR WORKSPACE</p><h1>Settings</h1><p>Adjust the appearance and motion to suit your workflow.</p></div><section className="settings-module"><label>Theme<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">Dark</option><option value="light">Light</option></select></label><label className="motion-setting"><input type="checkbox" checked={motion} onChange={e=>setMotion(e.target.checked)}/> Enable molecular animations</label><p>Your theme is saved in this browser.</p><a href="?legacy=1">Open the preserved original layout →</a></section></>}
    </div><footer>GeneVISTA <span>Variant evidence explorer · Research use</span><span>Prepared ClinVar records</span></footer></main><ProjectAssistant/>
  </div>;
}
