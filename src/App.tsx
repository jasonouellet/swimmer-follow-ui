import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Award,
  Check,
  ChevronDown,
  CircleHelp,
  ExternalLink,
  Flag,
  Info,
  Layers2,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
  Waves,
  X,
} from 'lucide-react';
import type { FormEvent } from 'react';
import {
  compare,
  compareImprovements,
  events,
  formatTime,
  highestReachedProgram,
  improvementPercent,
  overviewFor,
  parseTime,
  poolForProgramSelection,
  programs,
  standardFor,
  supportsPool,
} from './standards';
import type { Comparison, Pool, Program, Sex } from './standards';
import { competitionAgeForYear, elapsedCalendarDays, isCalendarDate } from './dates';
import { decodeSyncedProfile } from './sync';
import type { Results, SwimmerSummary } from './sync';
import { fetchApiProfile, fetchSwimmers } from './swimmer-api';
import type { ApiProfile } from './swimmer-api';
import './App.css';

const apiBaseUrl = '';

const statusLabels: Record<Comparison['status'], string> = {
  reached: 'Atteint',
  upcoming: 'À venir',
  missing: 'Sans temps',
  unavailable: 'Non disponible',
  proven: 'Temps prouvé',
};

const pages = {
  apercu: {
    label: 'Vue d’ensemble',
    description: 'Visualisez le chemin parcouru et les prochains standards à atteindre.',
  },
  planification: {
    label: 'Planifier',
    description: 'Préparez votre prochaine compétition et choisissez les épreuves à cibler.',
  },
  performances: {
    label: 'Performances',
    description: 'Consultez les meilleurs temps et leur progression vers les standards.',
  },
  standards: {
    label: 'Standards',
    description: 'Consultez le référentiel des standards indépendamment du profil.',
  },
} as const;
type Page = keyof typeof pages;
type ReferenceFilters = { sex: Sex; age: string; pool: Pool; program: Program };

function pageFromHash(): Page {
  const hash = window.location.hash.slice(1);
  if (hash === 'aide') return 'performances';
  return Object.hasOwn(pages, hash) ? (hash as Page) : 'apercu';
}

function eventParts(event: string) {
  const [distance, ...stroke] = event.split(' ');
  return { distance: distance.replace('m', ' m'), stroke: stroke.join(' ') };
}

function formatImprovement(percent: number) {
  return percent > 0 && percent < 0.01
    ? '< 0,01 %'
    : `${percent.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
}

function isValidAge(age: string) {
  return Number.isInteger(Number(age)) && Number(age) >= 1 && Number(age) <= 100;
}

function SplitNote({ result }: { result: Results[Pool][string] | undefined }) {
  if (!result?.split) return null;
  return <small className="split-note">Lap</small>;
}

function StandardsReference({
  filters,
  onChange,
  reachedProgram,
  hasValidProfileAge,
}: {
  filters: ReferenceFilters;
  onChange: (changes: Partial<ReferenceFilters>) => void;
  reachedProgram: Program | null;
  hasValidProfileAge: boolean;
}) {
  const { sex, age, pool, program } = filters;
  const validAge = isValidAge(age);
  const selectedProgram = programs.find((item) => item.value === program)!;

  return (
    <section className="panel reference-panel" aria-label="Référentiel des standards">
      <div className="reference-heading">
        <div>
          <div className="eyebrow muted">DONNÉES DE RÉFÉRENCE</div>
          <h2>Référentiel des standards</h2>
          <p>
            Consultez les normes sans charger de nageur. Le profil peut préremplir les filtres, que
            vous pouvez modifier indépendamment.
          </p>
        </div>
        <span className="metric-icon blue">
          <Layers2 size={18} />
        </span>
      </div>
      <div className="reference-controls">
        <label>
          STANDARD
          <select
            value={program}
            onChange={(e) => {
              const value = e.target.value as Program;
              onChange({
                program: value,
                pool: poolForProgramSelection(value, pool),
              });
            }}
          >
            {programs.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          CATÉGORIE DU RÉFÉRENTIEL
          <select value={sex} onChange={(e) => onChange({ sex: e.target.value as Sex })}>
            <option value="femmes">Féminin</option>
            <option value="hommes">Masculin</option>
          </select>
        </label>
        <label>
          ÂGE DU RÉFÉRENTIEL
          <input
            type="number"
            min="1"
            max="100"
            value={age}
            onChange={(e) => onChange({ age: e.target.value })}
          />
        </label>
        <label>
          BASSIN DU RÉFÉRENTIEL
          <select value={pool} onChange={(e) => onChange({ pool: e.target.value as Pool })}>
            <option value="25m" disabled={!supportsPool(program, '25m')}>
              25 m
            </option>
            <option value="50m" disabled={!supportsPool(program, '50m')}>
              50 m
            </option>
          </select>
        </label>
      </div>
      <p className="reference-note">
        {!hasValidProfileAge
          ? 'Saisissez une catégorie et un âge de compétition valide dans le profil pour proposer un standard selon les temps du nageur.'
          : reachedProgram
            ? `Standard proposé selon les temps du nageur : ${programs.find((item) => item.value === reachedProgram)!.label} (${pool}).`
            : 'Aucun standard chiffré atteint dans ce bassin ; le standard choisi est conservé.'}
      </p>
      <p className="reference-note">
        {selectedProgram.note} · Vérifiez les règles d’admissibilité et la validité des normes.
      </p>
      {!validAge && (
        <div className="age-notice">Saisissez un âge valide pour consulter les standards.</div>
      )}
      <div className="reference-grid">
        {events.map((event) => (
          <div className="reference-item" key={event}>
            <span>
              {eventParts(event).distance} {eventParts(event).stroke}
            </span>
            <strong>{standardFor(event, sex, Number(age), pool, program) ?? '—'}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function App() {
  const [page, setPage] = useState<Page>(pageFromHash);
  const [name, setName] = useState('');
  const [athleteId, setAthleteId] = useState('');
  const [sex, setSex] = useState<Sex | ''>('femmes');
  const [age, setAge] = useState('');
  const [pool, setPool] = useState<Pool>('25m');
  const [program, setProgram] = useState<Program>('espoir');
  const [referenceFilters, setReferenceFilters] = useState<ReferenceFilters>({
    sex: 'femmes',
    age: '14',
    pool: '25m',
    program: 'espoir',
  });
  const [results, setResults] = useState<Results>({ '25m': {}, '50m': {} });
  const [swimmers, setSwimmers] = useState<SwimmerSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [listNotice, setListNotice] = useState('');
  const [invalidIds, setInvalidIds] = useState<string[]>([]);
  const listRequest = useRef(0);
  const [editing, setEditing] = useState(false);
  const [event, setEvent] = useState(events[0]);
  const [time, setTime] = useState('');
  const [timeDate, setTimeDate] = useState('');
  const [today, setToday] = useState(() => new Date());
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'reached' | 'upcoming'>('all');
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncWarning, setSyncWarning] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [dataPeriod, setDataPeriod] = useState<string | null>('alltime');
  const [dataSource, setDataSource] = useState<'manuel' | 'local' | 'api'>('manuel');

  useEffect(() => {
    function updatePage() {
      setPage(pageFromHash());
    }
    window.addEventListener('hashchange', updatePage);
    return () => window.removeEventListener('hashchange', updatePage);
  }, []);

  useEffect(() => {
    if (window.location.hash === '#aide') document.getElementById('aide')?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [page]);

  const loadSwimmers = useCallback((signal?: AbortSignal) => {
    const requestId = ++listRequest.current;
    return fetchSwimmers(apiBaseUrl, signal)
      .then((list) => {
        if (!signal?.aborted && requestId === listRequest.current) {
          setSwimmers(list.swimmers);
          setInvalidIds(list.invalidIds);
          setListError('');
          setListNotice(list.notice);
        }
      })
      .catch((error: unknown) => {
        if (!signal?.aborted && requestId === listRequest.current) {
          setListNotice('');
          setListError(
            error instanceof Error ? error.message : 'Impossible de charger la liste des nageurs.'
          );
        }
      })
      .finally(() => {
        if (!signal?.aborted && requestId === listRequest.current) setListLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSwimmers(controller.signal);
    return () => controller.abort();
  }, [loadSwimmers]);

  useEffect(() => {
    let timer: number;
    function scheduleMidnight() {
      const now = new Date();
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(() => {
        setToday(new Date());
        scheduleMidnight();
      }, midnight.getTime() - now.getTime());
    }
    scheduleMidnight();
    return () => window.clearTimeout(timer);
  }, []);

  function refreshSwimmers() {
    setListLoading(true);
    setListError('');
    setListNotice('');
    return loadSwimmers();
  }

  const selectedProgram = programs.find((item) => item.value === program)!;
  const validAge = isValidAge(age);
  const reachedProgram = useMemo(
    () =>
      sex
        ? highestReachedProgram(
            Object.entries(results[referenceFilters.pool]).map(([event, result]) => ({
              event,
              time: result.time,
            })),
            sex,
            Number(age),
            referenceFilters.pool
          )
        : null,
    [results, sex, age, referenceFilters.pool]
  );
  const comparisons = useMemo(
    () =>
      events.map((item) =>
        compare(
          item,
          results[pool][item]?.time ?? '',
          sex ? standardFor(item, sex, Number(age), pool, program) : null
        )
      ),
    [results, pool, sex, age, program]
  );
  const measured = comparisons.filter((item) => item.bestTime !== null);
  const reached = measured.filter((item) => item.status === 'reached' || item.status === 'proven');
  const upcoming = measured.filter((item) => item.status === 'upcoming');
  const next = [...upcoming].sort((a, b) => (a.gap ?? Infinity) - (b.gap ?? Infinity))[0];
  const visible =
    filter === 'all'
      ? comparisons
      : comparisons.filter((item) =>
          filter === 'reached'
            ? item.status === 'reached' || item.status === 'proven'
            : item.status === 'upcoming'
        );
  const overview = measured.map((item) => ({
    ...item,
    standards: sex
      ? overviewFor(item.event, item.best, sex, Number(age), pool)
      : { reached: [], next: [] },
  }));
  const selectionKey = `${pool}:${program}`;
  const selectedEvents = selections[selectionKey] ?? [];
  const ranked = comparisons
    .filter((item) => item.bestTime !== null || selectedEvents.includes(item.event))
    .sort(compareImprovements);

  function updateReferenceDefaults(
    changes: Partial<ReferenceFilters>,
    nextResults = results,
    nextSex = sex,
    nextAge = age
  ) {
    setReferenceFilters((previous) => {
      const updated = { ...previous, ...changes };
      const reached = nextSex
        ? highestReachedProgram(
            Object.entries(nextResults[updated.pool]).map(([item, result]) => ({
              event: item,
              time: result.time,
            })),
            nextSex,
            Number(nextAge),
            updated.pool
          )
        : null;
      return reached ? { ...updated, program: reached } : updated;
    });
  }

  function saveTime(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (parseTime(time) === null) {
      setError('Entrez un temps valide, par exemple 31.04 ou 1:08.42.');
      return;
    }
    if (timeDate && !isCalendarDate(timeDate)) {
      setError('Entrez une date valide.');
      return;
    }
    const updated = {
      ...results,
      [pool]: {
        ...results[pool],
        [event]: { time: time.trim(), date: timeDate || null },
      },
    };
    setResults(updated);
    updateReferenceDefaults({}, updated);
    setTime('');
    setTimeDate('');
    setError('');
    setEditing(false);
  }

  function startFresh() {
    if (
      (name.trim() ||
        athleteId.trim() ||
        age ||
        Object.keys(results['25m']).length ||
        Object.keys(results['50m']).length) &&
      !window.confirm(
        'Créer un nouveau nageur effacera les données et la sélection actuelles. Continuer ?'
      )
    )
      return;
    setName('');
    setAthleteId('');
    setSelectedId('');
    setResults({ '25m': {}, '50m': {} });
    setSex('femmes');
    setAge('');
    setFilter('all');
    setEditing(false);
    setError('');
    setTime('');
    setTimeDate('');
    setSelections({});
    setSyncMessage('');
    setSyncWarning(false);
    setSyncError('');
    setDataPeriod('alltime');
    setDataSource('manuel');
  }

  function removeTime(item: string) {
    const poolResults = { ...results[pool] };
    delete poolResults[item];
    const updated = { ...results, [pool]: poolResults };
    setResults(updated);
    updateReferenceDefaults({}, updated);
    setSelections((previous) =>
      Object.fromEntries(
        Object.entries(previous).map(([key, selected]) => [
          key,
          key.startsWith(`${pool}:`) ? selected.filter((entry) => entry !== item) : selected,
        ])
      )
    );
  }

  function toggleSelection(item: string) {
    setSelections((previous) => {
      const selected = previous[selectionKey] ?? [];
      return {
        ...previous,
        [selectionKey]: selected.includes(item)
          ? selected.filter((entry) => entry !== item)
          : [...selected, item],
      };
    });
  }

  const safeId = athleteId.trim();
  const validId = /^\d{1,20}$/.test(safeId);

  async function loadSwimmer(method: 'GET' | 'POST', id = safeId, confirmReplacement = true) {
    if (
      !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
      (method === 'POST' && !/^\d{1,20}$/.test(id)) ||
      syncing
    )
      return;
    if (
      confirmReplacement &&
      (name.trim() ||
        age ||
        Object.keys(results['25m']).length ||
        Object.keys(results['50m']).length ||
        Object.values(selections).some((items) => items.length)) &&
      !window.confirm(
        'Cette action remplacera le profil, les temps et la sélection affichés. Continuer ?'
      )
    )
      return;
    setSyncing(true);
    setSyncMessage('');
    setSyncWarning(false);
    setSyncError('');
    try {
      async function loadLocal(): Promise<ApiProfile> {
        if (!/^\d{1,20}$/.test(id))
          throw new Error('Aucun fichier local ne peut correspondre à cet identifiant API.');
        let response: Response;
        try {
          response = await fetch(`/api/swimmers/${id}`, {
            method,
            headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
          });
        } catch {
          throw new Error(
            'Impossible de joindre le serveur local. Démarrez l’application avec npm run dev, puis rechargez la page.'
          );
        }
        if (!response.headers.get('content-type')?.includes('application/json')) {
          throw new Error(
            'Service de synchronisation indisponible. Démarrez l’application avec npm run dev ou npm run preview sur cette machine.'
          );
        }
        const data: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof data === 'object' &&
            data !== null &&
            'error' in data &&
            typeof data.error === 'string'
              ? data.error
              : 'La synchronisation a échoué.';
          throw new Error(message);
        }
        const local = decodeSyncedProfile(data, id);
        return {
          ...local,
          warnings: local.ignored
            ? [
                `${local.ignored} résultat(s) non comparables ignorés (temps de passage, épreuves ou bassins non pris en charge).`,
              ]
            : [],
        };
      }
      let profile: ApiProfile;
      let source: 'api' | 'local' = 'local';
      let apiError = '';
      if (method === 'GET') {
        try {
          profile = await fetchApiProfile(apiBaseUrl, id);
          source = 'api';
        } catch (error) {
          apiError = error instanceof Error ? error.message : 'Erreur inconnue.';
          try {
            profile = await loadLocal();
          } catch (localError) {
            throw new Error(
              `API nageurs indisponible : ${apiError} ${localError instanceof Error ? localError.message : 'Chargement local impossible.'}`
            );
          }
        }
      } else {
        profile = await loadLocal();
      }
      const currentYear = new Date().getFullYear();
      const calculatedAge =
        profile.birthYear === null ? null : competitionAgeForYear(profile.birthYear, currentYear);
      const profileAge = calculatedAge === null ? '' : String(calculatedAge);
      setName(profile.name);
      setAthleteId(/^\d{1,20}$/.test(id) ? id : '');
      setSelectedId(id);
      setSex(profile.sex);
      setAge(profileAge);
      updateReferenceDefaults(
        { ...(profile.sex ? { sex: profile.sex } : {}), age: profileAge },
        profile.results,
        profile.sex,
        profileAge
      );
      setResults(profile.results);
      setDataPeriod(profile.period);
      setDataSource(source);
      setSelections({});
      setFilter('all');
      setSyncWarning(Boolean(apiError || profile.warnings.length));
      setSyncMessage(
        `${source === 'api' ? 'Profil API chargé' : method === 'POST' ? 'Synchronisé et enregistré localement' : 'Fichier JSON local chargé'} - naissance ${profile.birthYear ?? 'inconnue'} - Sync at ${profile.syncedAt ? new Date(profile.syncedAt).toLocaleString('fr-CA') : 'n/a'}. ${calculatedAge === null ? 'Impossible de calculer un âge valide ; saisissez l’âge applicable à la compétition.' : `Âge indicatif : ${calculatedAge} ans. Vérifiez l’âge applicable à la compétition.`} ${apiError ? `API nageurs indisponible : ${apiError} Données locales utilisées. ` : ''}${profile.warnings.join(' ')}`
      );
      if (method === 'POST') await refreshSwimmers();
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'La synchronisation a échoué.');
    } finally {
      setSyncing(false);
    }
  }

  const comparisonControls = (
    <div className="comparison-controls">
      <label>
        COMPÉTITION / STANDARD
        <select
          value={program}
          onChange={(e) => {
            const value = e.target.value as Program;
            setProgram(value);
            setPool(poolForProgramSelection(value, pool));
            setFilter('all');
          }}
        >
          {programs.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        BASSIN
        <select value={pool} onChange={(e) => setPool(e.target.value as Pool)}>
          <option value="25m" disabled={!supportsPool(program, '25m')}>
            25 m
          </option>
          <option value="50m" disabled={!supportsPool(program, '50m')}>
            50 m
          </option>
        </select>
      </label>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#apercu" aria-label="SwimPulse, accueil">
          <span className="brand-icon">
            <Waves size={22} strokeWidth={2.5} />
          </span>
          <span>
            Swim<span>Pulse</span>
            <small>LE SUIVI QUI FAIT AVANCER</small>
          </span>
        </a>
        <div className="side-label">ESPACE NAGEUR</div>
        <nav className="side-nav" aria-label="Navigation principale">
          <a
            className={page === 'apercu' ? 'active' : ''}
            aria-current={page === 'apercu' ? 'page' : undefined}
            href="#apercu"
          >
            <Activity size={18} /> Vue d’ensemble <span className="nav-indicator" />
          </a>
          <a
            className={page === 'planification' ? 'active' : ''}
            aria-current={page === 'planification' ? 'page' : undefined}
            href="#planification"
          >
            <Target size={18} /> Planifier <span className="nav-indicator" />
          </a>
          <a
            className={page === 'performances' ? 'active' : ''}
            aria-current={page === 'performances' ? 'page' : undefined}
            href="#performances"
          >
            <Timer size={18} /> Performances <span className="nav-indicator" />
          </a>
          <a
            className={page === 'standards' ? 'active' : ''}
            aria-current={page === 'standards' ? 'page' : undefined}
            href="#standards"
          >
            <Layers2 size={18} /> Standards <span className="nav-indicator" />
          </a>
        </nav>
        <div className="sidebar-bottom">
          <div className="side-help">
            <span className="side-help-icon">
              <Sparkles size={17} />
            </span>
            <strong>Chaque seconde compte — sur le bloc comme à l'entraînement.</strong>
            <p>Un objectif à la fois, chaque longueur vous rapproche du prochain.</p>
          </div>
          <div className="side-footer">
            <span className="avatar-small">
              {name.trim() ? name.trim().slice(0, 1).toUpperCase() : 'N'}
            </span>
            <span>
              <strong>{name || 'Votre nageur'}</strong>
              <small>Profil {selectedId ? 'enregistré' : 'manuel'}</small>
            </span>
            <ChevronDown size={16} />
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">
            Espace nageur <span>/</span> <strong>{pages[page].label}</strong>
          </div>
          <div className="top-actions">
            <span className="top-status">
              <span />{' '}
              {dataSource === 'api'
                ? 'Données API'
                : dataSource === 'local'
                  ? 'Données locales'
                  : 'Saisie manuelle'}
            </span>
            <a href="#aide" aria-label="À propos des données">
              <CircleHelp size={19} />
            </a>
          </div>
        </header>
        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span /> ESPACE NAGEUR
              </div>
              <h1>
                {page === 'apercu'
                  ? "Chaque seconde compte — sur le bloc comme à l'entraînement"
                  : pages[page].label}
                <span>.</span>
              </h1>
              <p>{pages[page].description}</p>
            </div>
            {page === 'apercu' && (
              <button className="button button-outline" onClick={startFresh} disabled={syncing}>
                <Plus size={17} /> Nouveau nageur
              </button>
            )}
          </div>

          <div className="swimmer-context">
            <div className="swimmer-picker">
              <label>
                NAGEUR ENREGISTRÉ
                <select
                  value={selectedId}
                  disabled={syncing || listLoading}
                  onChange={(e) => {
                    if (e.target.value) void loadSwimmer('GET', e.target.value, false);
                  }}
                >
                  <option value="">
                    {listLoading
                      ? 'Chargement des nageurs…'
                      : swimmers.length
                        ? 'Sélectionnez un nageur'
                        : 'Aucun nageur enregistré'}
                  </option>
                  {selectedId && !swimmers.some((swimmer) => swimmer.id === selectedId) && (
                    <option value={selectedId}>
                      Profil chargé · {selectedId} (absent de la liste)
                    </option>
                  )}
                  {swimmers.map((swimmer) => (
                    <option key={swimmer.id} value={swimmer.id}>
                      {swimmer.name} · {swimmer.id}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="button button-outline"
                disabled={syncing || listLoading}
                onClick={() => void refreshSwimmers()}
              >
                <RefreshCw size={15} /> Actualiser la liste
              </button>
            </div>
            {listError && (
              <div className="sync-feedback sync-error" role="alert">
                {listError}
              </div>
            )}
            {listNotice && (
              <div className="sync-feedback sync-notice" role="status">
                {listNotice}
              </div>
            )}
            {invalidIds.length > 0 && (
              <div className="sync-feedback sync-error" role="alert">
                Fichiers de nageurs illisibles ou invalides : {invalidIds.join(', ')}. Corrigez-les,
                puis actualisez la liste.
              </div>
            )}
            {syncError && (
              <div className="sync-feedback sync-error" role="alert">
                {syncError}
              </div>
            )}
            {syncMessage && (
              <div
                className={`sync-feedback ${syncWarning ? 'sync-notice' : 'sync-success'}`}
                role="status"
              >
                {syncMessage}
              </div>
            )}
            {dataPeriod !== 'alltime' && (
              <div className="age-notice" role="note">
                {dataPeriod?.startsWith('season:')
                  ? `Données limitées à la saison ${dataPeriod.slice(7)}`
                  : dataPeriod
                    ? `Période des données : ${dataPeriod}`
                    : 'Période des données inconnue'}{' '}
                : les meilleurs temps affichés ne sont pas nécessairement les records à vie du
                nageur.
              </div>
            )}
          </div>

          <div id="apercu" hidden={page !== 'apercu'}>
            <section className="profile-card" aria-label="Profil du nageur">
              <div className="profile-identity">
                <div className="avatar-large">
                  {name.trim()
                    ? name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0].toUpperCase())
                        .join('')
                    : 'N'}
                </div>
                <div>
                  <div className="profile-kicker">
                    PROFIL DU NAGEUR <span>{selectedId ? 'ENREGISTRÉ' : 'SAISIE MANUELLE'}</span>
                  </div>
                  <input
                    className="name-input"
                    aria-label="Nom du nageur"
                    placeholder="Nom du nageur"
                    value={name}
                    disabled={syncing}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <div className="profile-meta">
                    <span>
                      <span className="dot" />{' '}
                      {dataSource === 'api'
                        ? 'Profil API'
                        : selectedId
                          ? 'Profil Swimrankings'
                          : 'Profil manuel'}
                    </span>
                    <span className="meta-divider" />
                    <span>
                      {age ? `${age} ans` : 'Âge à saisir'} ·{' '}
                      {sex === 'femmes'
                        ? 'Féminin'
                        : sex === 'hommes'
                          ? 'Masculin'
                          : 'Catégorie à saisir'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="profile-controls">
                <label>
                  CATÉGORIE
                  <select
                    value={sex}
                    disabled={syncing}
                    onChange={(e) => {
                      const value = e.target.value as Sex | '';
                      setSex(value);
                      updateReferenceDefaults(value ? { sex: value } : {}, results, value);
                    }}
                  >
                    <option value="">À sélectionner</option>
                    <option value="femmes">Féminin</option>
                    <option value="hommes">Masculin</option>
                  </select>
                </label>
                <label>
                  ÂGE DE COMPÉTITION
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={age}
                    disabled={syncing}
                    onChange={(e) => {
                      const value = e.target.value;
                      setAge(value);
                      updateReferenceDefaults(
                        isValidAge(value) ? { age: value } : {},
                        results,
                        sex,
                        value
                      );
                    }}
                  />
                </label>
                <label className="id-field">
                  ID SWIMRANKINGS
                  <div className="id-input">
                    <input
                      inputMode="numeric"
                      placeholder="ex. 5799280"
                      value={athleteId}
                      disabled={syncing}
                      onChange={(e) => {
                        setAthleteId(e.target.value);
                        setSyncMessage('');
                        setSyncError('');
                      }}
                      aria-invalid={safeId !== '' && !validId}
                    />
                    {validId && (
                      <a
                        aria-label="Ouvrir le profil Swimrankings"
                        href={`https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=${safeId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={16} />
                      </a>
                    )}
                  </div>
                  {safeId !== '' && !validId && (
                    <span className="form-error">ID numérique requis (20 chiffres maximum)</span>
                  )}
                </label>
                <div className="sync-buttons">
                  <button
                    className="button button-primary"
                    disabled={!validId || syncing}
                    onClick={() => void loadSwimmer('POST')}
                  >
                    <RefreshCw size={15} /> {syncing ? 'Chargement…' : 'Synchroniser'}
                  </button>
                  <button
                    className="button button-outline"
                    disabled={!validId || syncing}
                    onClick={() => void loadSwimmer('GET')}
                  >
                    Charger
                  </button>
                </div>
              </div>
            </section>
            <div className="section-title overview-heading">
              <div>
                <div className="eyebrow muted">LA SITUATION EN UN COUP D’ŒIL</div>
                <h2>Standards par épreuve</h2>
              </div>
              <div className="overview-actions">
                <div className="pool-toggle" aria-label="Bassin">
                  <button
                    className={pool === '25m' ? 'selected' : ''}
                    disabled={!supportsPool(program, '25m')}
                    onClick={() => setPool('25m')}
                  >
                    25 m
                  </button>
                  <button
                    className={pool === '50m' ? 'selected' : ''}
                    disabled={!supportsPool(program, '50m')}
                    onClick={() => setPool('50m')}
                  >
                    50 m
                  </button>
                </div>
                <button
                  className="button button-primary"
                  disabled={syncing}
                  onClick={() => {
                    setEditing(true);
                    setError('');
                  }}
                >
                  <Plus size={17} /> Ajouter un temps
                </button>
              </div>
            </div>
            {(!supportsPool(program, '25m') || !supportsPool(program, '50m')) && (
              <p className="pool-restriction">
                Bassin limité par « {selectedProgram.label} ». Changez de standard dans Planifier ou
                Performances pour choisir l’autre bassin.
              </p>
            )}
            <section className="panel overview-panel" aria-label="Bilan global des standards">
              <div className="overview-intro">
                <p>
                  Pour chaque meilleur temps : les standards atteints et le prochain seuil à
                  franchir.
                </p>
                <span className="context-tag">
                  <span /> {pool === '25m' ? 'Petit bassin' : 'Grand bassin'}
                </span>
              </div>
              <div className="table-scroll">
                <table className="overview-table">
                  <thead>
                    <tr>
                      <th>ÉPREUVE</th>
                      <th>MEILLEUR TEMPS</th>
                      <th>STANDARDS ATTEINTS</th>
                      <th>PROCHAIN STANDARD</th>
                      <th>À GAGNER</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.map((item) => (
                      <tr key={item.event}>
                        <td>
                          <div className="event-name">
                            <span className="event-icon">
                              <Waves size={16} />
                            </span>
                            <span>
                              <strong>{eventParts(item.event).distance}</strong>
                              <small>{eventParts(item.event).stroke}</small>
                            </span>
                          </div>
                        </td>
                        <td className="time-cell">
                          {item.best}
                          <SplitNote result={results[pool][item.event]} />
                        </td>
                        <td>
                          <div className="standard-chips">
                            {!validAge || !sex ? (
                              <span className="empty-cell">
                                {!sex ? 'Catégorie requise' : 'Âge requis'}
                              </span>
                            ) : item.standards.reached.length ? (
                              item.standards.reached.map((standard) => (
                                <span className="status status-reached" key={standard.program}>
                                  <Check size={11} /> {standard.label} · {standard.time}
                                </span>
                              ))
                            ) : (
                              <span className="empty-cell">Aucun atteint</span>
                            )}
                          </div>
                        </td>
                        <td>
                          {!validAge || !sex ? (
                            <span className="empty-cell">
                              {!sex ? 'Catégorie requise' : 'Âge requis'}
                            </span>
                          ) : item.standards.next.length ? (
                            <div className="next-standard">
                              <strong>
                                {item.standards.next.map((standard) => standard.label).join(' / ')}
                              </strong>
                              <small>{item.standards.next[0].time}</small>
                            </div>
                          ) : (
                            <span className="empty-cell">Aucun seuil suivant</span>
                          )}
                        </td>
                        <td>
                          {item.standards.next.length ? (
                            <span className="gap-upcoming">
                              +{formatTime(item.standards.next[0].gap)}
                            </span>
                          ) : (
                            <span className="empty-cell">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {overview.length === 0 && (
                  <div className="empty-state">
                    Ajoutez un temps pour voir les standards atteints et les prochains objectifs.
                  </div>
                )}
                {(!validAge || !sex) && (
                  <div className="age-notice">
                    Saisissez une catégorie et un âge de compétition valide pour comparer les
                    standards.
                  </div>
                )}
              </div>
              <p className="overview-note">
                <Info size={14} /> Bilan indicatif : Mini Coupe (temps chiffrés), Coupe Espoir,
                Championnat québécois, Coupe du Québec, Omnium et Essais senior. Les archives,
                bonus, Essais junior et USport sont consultables dans le détail, mais exclus de ce
                bilan. Vérifiez toujours les conditions d’admissibilité.
              </p>
            </section>
          </div>

          <div id="planification" hidden={page !== 'planification'}>
            <section className="panel planning-panel">
              <div className="planning-heading">
                <div>
                  <div className="eyebrow muted">PRÉPARER LA PROCHAINE COMPÉTITION</div>
                  <h2>Choisir les épreuves à cibler</h2>
                  <p>
                    Les épreuves sont classées par amélioration croissante, en pourcentage du
                    meilleur temps. Un standard atteint demande 0 % d’amélioration.
                  </p>
                </div>
              </div>
              {comparisonControls}
              <div className="planning-context">
                <span>
                  <Flag size={15} /> {selectedProgram.label} · {pool} · {selectedProgram.note}
                </span>
                <strong>
                  {selectedEvents.length} sélectionnée
                  {selectedEvents.length !== 1 ? 's' : ''}
                </strong>
              </div>
              {selectedEvents.length > 0 && (
                <div className="planning-summary">
                  <strong>Ma sélection</strong>
                  <span>
                    {selectedEvents
                      .map((item) => `${eventParts(item).distance} ${eventParts(item).stroke}`)
                      .join(' · ')}
                  </span>
                </div>
              )}
              <div className="planning-list">
                {ranked.map((item) => {
                  const improvement = improvementPercent(item);
                  const date = results[pool][item.event]?.date;
                  const days = date ? elapsedCalendarDays(date, today) : null;
                  return (
                    <label
                      className={`planning-row ${selectedEvents.includes(item.event) ? 'is-selected' : ''}`}
                      key={item.event}
                    >
                      <input
                        type="checkbox"
                        disabled={syncing}
                        checked={selectedEvents.includes(item.event)}
                        onChange={() => toggleSelection(item.event)}
                      />
                      <span className="planning-event">
                        <strong>
                          {eventParts(item.event).distance} {eventParts(item.event).stroke}
                        </strong>
                        <small>
                          Meilleur temps : {item.best || 'non saisi'} · Standard :{' '}
                          {item.standard || 'non disponible'}
                        </small>
                        <SplitNote result={results[pool][item.event]} />
                        <small>
                          Date du temps :{' '}
                          {date && days !== null ? (
                            <>
                              <time dateTime={date}>{date}</time> (
                              {days < 0 ? `dans ${-days}` : days} jour
                              {Math.abs(days) !== 1 ? 's' : ''})
                            </>
                          ) : (
                            'non disponible'
                          )}
                        </small>
                      </span>
                      <span className={`status status-${item.status}`}>
                        <span />
                        {statusLabels[item.status]}
                      </span>
                      <span className="planning-gap">
                        {item.status === 'upcoming' && item.gap !== null ? (
                          <>
                            <strong>+{formatTime(item.gap)}</strong>
                            <small>à gagner</small>
                          </>
                        ) : item.status === 'reached' && item.gap !== null ? (
                          <>
                            <strong className="gap-reached">
                              −{formatTime(Math.abs(item.gap))}
                            </strong>
                            <small>sous le standard</small>
                          </>
                        ) : (
                          '—'
                        )}
                        <small>
                          {improvement === null
                            ? 'Amélioration non calculable'
                            : `${formatImprovement(improvement)} à améliorer`}
                        </small>
                      </span>
                    </label>
                  );
                })}
                {ranked.length === 0 && (
                  <div className="empty-state">
                    Ajoutez des temps pour classer les épreuves et préparer votre sélection.
                  </div>
                )}
              </div>
              <div className="planning-footer">
                Sélection propre au standard et au bassin choisis · conservée pendant cette session
                uniquement.
              </div>
            </section>
          </div>

          <div id="performances" hidden={page !== 'performances'}>
            {comparisonControls}
            <div className="section-title overview-heading">
              <div>
                <div className="eyebrow muted">VOTRE PROGRESSION</div>
                <h2>Détail du standard sélectionné</h2>
              </div>
              <span className="context-tag">
                <span /> {selectedProgram.label} <span className="context-divider">·</span>{' '}
                {pool === '25m' ? 'Petit bassin' : 'Grand bassin'}
              </span>
            </div>

            <div className="metrics-grid">
              <div className="metric-card">
                <div className="metric-top">
                  <span>STANDARDS ATTEINTS</span>
                  <div className="metric-icon green">
                    <Award size={19} />
                  </div>
                </div>
                <div className="metric-value">
                  {reached.length}
                  <span>
                    {' '}
                    /{' '}
                    {
                      measured.filter(
                        (item) => item.standardTime !== null || item.status === 'proven'
                      ).length
                    }
                  </span>
                </div>
                <div className="metric-foot">
                  <span className="mini-pill green-text">
                    <Check size={12} /> Atteints
                  </span>{' '}
                  épreuves avec temps comparable
                </div>
              </div>
              <div className="metric-card">
                <div className="metric-top">
                  <span>PROCHAINS OBJECTIFS</span>
                  <div className="metric-icon orange">
                    <Target size={19} />
                  </div>
                </div>
                <div className="metric-value">{upcoming.length.toString().padStart(2, '0')}</div>
                <div className="metric-foot">
                  <span className="mini-pill orange-text">
                    <ArrowUpRight size={12} /> À venir
                  </span>{' '}
                  standards encore à atteindre
                </div>
              </div>
              <div className="metric-card">
                <div className="metric-top">
                  <span>ÉPREUVES SUIVIES</span>
                  <div className="metric-icon blue">
                    <Timer size={19} />
                  </div>
                </div>
                <div className="metric-value">{measured.length.toString().padStart(2, '0')}</div>
                <div className="metric-foot">
                  <span className="mini-pill blue-text">
                    <Activity size={12} /> {pool}
                  </span>{' '}
                  avec un temps saisi
                </div>
              </div>
            </div>

            <div className="dashboard-grid">
              <section className="panel performances">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow muted">DANS LE DÉTAIL</div>
                    <h2>Performances par épreuve</h2>
                    <p>Vos meilleurs temps, comparés aux standards sélectionnés.</p>
                  </div>
                  <button
                    className="button button-primary"
                    disabled={syncing}
                    onClick={() => {
                      setEditing(true);
                      setError('');
                    }}
                  >
                    <Plus size={17} /> Ajouter un temps
                  </button>
                </div>
                <div className="toolbar">
                  <div className="tabs" aria-label="Filtrer les résultats">
                    <button
                      className={filter === 'all' ? 'selected' : ''}
                      onClick={() => setFilter('all')}
                    >
                      Toutes <span>{comparisons.length}</span>
                    </button>
                    <button
                      className={filter === 'reached' ? 'selected' : ''}
                      onClick={() => setFilter('reached')}
                    >
                      Atteints
                    </button>
                    <button
                      className={filter === 'upcoming' ? 'selected' : ''}
                      onClick={() => setFilter('upcoming')}
                    >
                      À venir
                    </button>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>ÉPREUVE</th>
                        <th>MEILLEUR TEMPS</th>
                        <th>STANDARD</th>
                        <th>ÉCART</th>
                        <th>STATUT</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((item) => {
                        const parts = eventParts(item.event);
                        return (
                          <tr key={item.event}>
                            <td>
                              <div className="event-name">
                                <span className="event-icon">
                                  <Waves size={16} />
                                </span>
                                <span>
                                  <strong>{parts.distance}</strong>
                                  <small>{parts.stroke}</small>
                                </span>
                              </div>
                            </td>
                            <td className={item.best ? 'time-cell' : 'empty-cell'}>
                              {item.best || '—'}
                              <SplitNote result={results[pool][item.event]} />
                            </td>
                            <td className={item.standard ? 'standard-cell' : 'empty-cell'}>
                              {item.standard || '—'}
                            </td>
                            <td>
                              {item.gap !== null ? (
                                <span className={item.gap <= 0 ? 'gap-reached' : 'gap-upcoming'}>
                                  {item.gap <= 0 ? '−' : '+'}
                                  {formatTime(Math.abs(item.gap))}
                                </span>
                              ) : (
                                <span className="empty-cell">—</span>
                              )}
                            </td>
                            <td>
                              <span className={`status status-${item.status}`}>
                                <span />
                                {statusLabels[item.status]}
                              </span>
                            </td>
                            <td>
                              {item.best && (
                                <button
                                  className="remove-button"
                                  disabled={syncing}
                                  aria-label={`Supprimer le temps ${item.event}`}
                                  title="Supprimer ce temps"
                                  onClick={() => removeTime(item.event)}
                                >
                                  <X size={15} />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {visible.length === 0 && (
                    <div className="empty-state">
                      Aucune épreuve dans cette catégorie pour le moment.
                    </div>
                  )}
                </div>
                <div className="table-footer">
                  <span>
                    {visible.length} épreuve{visible.length !== 1 ? 's' : ''} affichée
                    {visible.length !== 1 ? 's' : ''}
                  </span>
                  <span>Les temps sont exprimés en min:sec.cent</span>
                </div>
              </section>

              <div className="right-column">
                <section className="panel focus-card">
                  <div className="focus-header">
                    <span className="focus-icon">
                      <Target size={20} />
                    </span>
                    <span className="focus-label">
                      <span /> PROCHAIN OBJECTIF
                    </span>
                  </div>
                  {next ? (
                    <>
                      <h2>
                        Si proche du
                        <br />
                        <em>prochain niveau.</em>
                      </h2>
                      <p>Votre standard le plus proche, parmi les temps saisis.</p>
                      <div className="focus-event">
                        <div>
                          <span>ÉPREUVE</span>
                          <strong>
                            {eventParts(next.event).distance} {eventParts(next.event).stroke}
                          </strong>
                        </div>
                        <ArrowUpRight size={19} />
                      </div>
                      <div className="progress-label">
                        <span>
                          Meilleur temps <strong>{next.best}</strong>
                          <SplitNote result={results[pool][next.event]} />
                        </span>
                        <span>
                          Standard <strong>{next.standard}</strong>
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          style={{
                            width: `${Math.min(100, (next.standardTime! / next.bestTime!) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="remaining">
                        <span>
                          Encore <strong>{formatTime(next.gap!)} s</strong> à gagner
                        </span>
                        <span>Vous y êtes presque !</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <h2>
                        Votre prochain
                        <br />
                        <em>objectif vous attend.</em>
                      </h2>
                      <p>
                        Ajoutez des temps et sélectionnez un standard pour découvrir votre prochain
                        objectif.
                      </p>
                      <div className="focus-empty">
                        <Target size={22} />
                        <span>Aucun objectif à venir pour cette sélection.</span>
                      </div>
                    </>
                  )}
                </section>
                <section className="panel standards-card">
                  <div className="small-panel-title">
                    <div>
                      <div className="eyebrow muted">VOTRE RÉFÉRENCE</div>
                      <h2>Standards</h2>
                    </div>
                    <span className="metric-icon blue">
                      <Layers2 size={18} />
                    </span>
                  </div>
                  <div className="standard-detail">
                    <span className="detail-icon">
                      <Flag size={17} />
                    </span>
                    <div>
                      <strong>{selectedProgram.label}</strong>
                      <p>{selectedProgram.note}</p>
                    </div>
                  </div>
                  <div className="standard-detail">
                    <span className="detail-icon">
                      <Waves size={17} />
                    </span>
                    <div>
                      <strong>
                        {pool === '25m' ? 'Petit bassin' : 'Grand bassin'} · {pool}
                      </strong>
                      <p>Comparaison sans conversion de bassin</p>
                    </div>
                  </div>
                  <p className="standards-warning">
                    Les résultats indiquent des temps atteints, pas une admissibilité officielle.
                    Vérifiez les règles et dates de qualification.
                  </p>
                </section>
                <section className="tip-card" id="aide">
                  <div className="tip-icon">
                    <Info size={17} />
                  </div>
                  <div>
                    <strong>Bon à savoir</strong>
                    <p>
                      Les temps synchronisés sont enregistrés localement. Les modifications
                      manuelles et les sélections sont temporaires. Swimrankings peut bloquer la
                      synchronisation. Vérifiez l’âge applicable auprès de la compétition.
                    </p>
                  </div>
                </section>
              </div>
            </div>
          </div>
          <div id="standards" hidden={page !== 'standards'}>
            <StandardsReference
              filters={referenceFilters}
              onChange={(changes) => {
                if (changes.pool && !changes.program) updateReferenceDefaults(changes);
                else
                  setReferenceFilters((previous) => ({
                    ...previous,
                    ...changes,
                  }));
              }}
              reachedProgram={reachedProgram}
              hasValidProfileAge={validAge && !!sex}
            />
          </div>
          <footer className="footer">
            <span>
              <Waves size={16} /> SwimPulse{' '}
              <span>· Fait pour les nageurs qui visent plus loin.</span>
            </span>
            <span>
              Les petits progrès font les grandes performances. <span>✦</span>
            </span>
          </footer>
        </div>
      </main>
      {editing && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditing(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading">
              <div>
                <div className="eyebrow muted">SAISIE MANUELLE</div>
                <h2 id="modal-title">Ajouter un temps</h2>
              </div>
              <button className="icon-button" aria-label="Fermer" onClick={() => setEditing(false)}>
                <X size={19} />
              </button>
            </div>
            <p>
              Ajoutez le meilleur temps du nageur en bassin de {pool === '25m' ? '25' : '50'}{' '}
              mètres.
            </p>
            <form onSubmit={saveTime}>
              <label>
                ÉPREUVE
                <select value={event} onChange={(e) => setEvent(e.target.value)}>
                  {events.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label>
                MEILLEUR TEMPS
                <input
                  autoFocus
                  placeholder="ex. 1:08.42"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value);
                    setError('');
                  }}
                  aria-describedby={error ? 'time-error' : 'time-help'}
                />
              </label>
              <small id="time-help">
                Format : secondes.centièmes ou minutes:secondes.centièmes
              </small>
              <label>
                DATE DU TEMPS (FACULTATIF)
                <input
                  type="date"
                  value={timeDate}
                  onChange={(e) => {
                    setTimeDate(e.target.value);
                    setError('');
                  }}
                />
              </label>
              {error && (
                <div className="form-error" id="time-error" role="alert">
                  {error}
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setEditing(false)}
                >
                  Annuler
                </button>
                <button type="submit" className="button button-primary">
                  <Check size={16} /> Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
