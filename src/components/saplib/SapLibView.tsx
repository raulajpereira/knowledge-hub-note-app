'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useI18n } from '@/i18n/client';
import { api } from '@/lib/client/api';
import { SAPLIB_AREAS, SAPLIB_PHASES, type SapLibArea } from '@/lib/saplib';
import { useToast } from '@/components/ui';
import './saplib.css';

// Biblioteca SAP (approved prototype, 20/12/2026): a home by goal and area, a
// page per module (overview, exam, study, implementation guides, the open
// documentation read here, the team), one search over everything, the
// person's studies and the team's practice questions. The state lives in the
// address (?m=&tab=&doc=&q=&v=), so every view can be linked.

type ModuleSum = {
  key: string;
  area: SapLibArea;
  pt: string;
  en: string;
  certs: Array<{ code: string; exam: string; title: string }>;
  lessons: number;
  courses: number;
  guides: number;
  docs: number;
  done: number;
  notes: number;
  questions: number;
};
type Overview = {
  modules: ModuleSum[];
  sources: Array<{ id: string; items: number; status: string; license: string; syncedAt: string | null }>;
};
type Post = {
  id: string;
  kind: 'note' | 'question';
  module: string;
  itemId: string | null;
  itemTitle: string;
  pageUrl: string;
  pageTitle: string;
  body: string;
  answer: string;
  author: string;
  mine: boolean;
  createdAt: string;
};
type Cert = {
  id: string;
  title: string;
  url: string;
  summary: string;
  code?: string;
  exam?: string;
  minutes?: number;
  cut?: number;
  topics?: Array<{ title: string; percent: string | number }>;
  type?: string;
};
type Lesson = { id: string; title: string; url: string; done: boolean };
type Course = {
  id: string;
  title: string;
  url: string;
  minutes: number;
  journey: string;
  units: Array<{ id: string; title: string; lessons: Lesson[] }>;
};
type Guide = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  url: string;
  phase: string;
  product: string;
};
type Detail = {
  module: { key: string; area: SapLibArea; pt: string; en: string };
  certs: Cert[];
  courses: Course[];
  guides: Guide[];
  docs: Array<{ repo: string; label: string; pages: number }>;
  posts: Post[];
};
type DocSection = { product: string; section: string; pages: Array<{ id: string; title: string }> };
type Doc = {
  id: string;
  module: string;
  title: string;
  section: string;
  product: string;
  url: string;
  repo: string;
  license: string;
  gone: boolean;
  html: string;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
  posts: Post[];
};
type Hit = {
  id: string;
  kind: string;
  module: string;
  area: string;
  title: string;
  summary: string;
  url: string;
  phase: string;
  product: string;
  open: boolean;
};

const COL: Record<string, string> = {
  SuccessFactors: 'var(--sl-sf)',
  HCM: 'var(--sl-hcm)',
  BTP: 'var(--sl-btp)',
};
const STEP4 = ['Descobrir', 'Implementar', 'Integrar', 'Operar'];

const PT = {
  title: 'Biblioteca SAP',
  sub: (c: number, l: number, g: number, d: number) =>
    `${c} certificações · ${l.toLocaleString('pt-PT')} lições · ${g.toLocaleString('pt-PT')} guias oficiais · ${d.toLocaleString('pt-PT')} páginas de documentação aberta para ler aqui`,
  search: 'Pesquisar em tudo: exames, lições, guias, documentação, notas da equipa…',
  home: 'Início',
  find: 'Pesquisar',
  studies: 'Os meus estudos',
  bank: 'Banco de perguntas',
  intents: [
    ['cert', 'Vou certificar-me', 'Exame, pesos dos tópicos e programa de estudo'],
    ['impl', 'Vou implementar', 'Guias de implementação por fase'],
    ['int', 'Vou integrar', 'EC ↔ S/4HANA, Integration Suite, APIs'],
    ['dev', 'Vou desenvolver', 'BTP, CAP, ABAP Cloud, Build, documentação aberta'],
  ] as Array<readonly [string, string, string]>,
  modules: (n: number) => `${n} módulos`,
  lessons: 'lições',
  guides: 'guias',
  courses: 'cursos',
  readHere: 'páginas para ler aqui',
  legend:
    'exame · lições do programa de estudo · guias que abrem na SAP · páginas que se lêem aqui (licença aberta)',
  none: 'Nada nesta área para este objetivo.',
  tabs: {
    geral: 'Visão geral',
    cert: 'Certificação',
    estudo: 'Estudar',
    guias: 'Guias de implementação',
    docs: 'Documentação (ler aqui)',
    equipa: 'Equipa',
  },
  roadmap: 'Roteiro',
  noPhase: 'Sem guias nesta fase.',
  more: (n: number) => `+${n} guias`,
  start: 'Por onde começar',
  noCourse: 'Sem curso oficial para este módulo: começa pelos guias da fase Descobrir.',
  fromTeam: 'Da equipa',
  noNotes: 'Ainda sem notas.',
  seeTeam: (n: number, q: number) => `Ver ${n} notas e ${q} perguntas`,
  exam: 'Página do exame ↗',
  duration: 'duração',
  toPass: 'para passar',
  type: 'tipo',
  system: 'Em sistema',
  scenario: 'Por cenário',
  systemD: 'tarefas num SAP real',
  scenarioD: 'roleplay com avatar de IA ou vídeo',
  weights: 'O que sai e quanto pesa',
  noWeights:
    'Exame por cenário: a SAP não publica tópicos com peso. Prepara-te com o programa de estudo e as perguntas da equipa.',
  noCert: 'Este módulo não tem certificação própria no catálogo atual da SAP.',
  noExam: 'Sem exame próprio',
  progress: 'O meu progresso',
  openSap: 'Abrir na SAP ↗',
  noStudy: 'Sem programa de estudo oficial para este módulo.',
  lessonDone: 'Lição feita',
  all: 'Todas',
  opensSap: 'abre na SAP',
  openLic: 'leitura aqui',
  guidesFoot:
    'Os guias do help.sap.com abrem na SAP. Com a extensão do KnowledgeHub, as notas da equipa aparecem ao lado dessas páginas.',
  filterIndex: 'Filtrar índice',
  pickPage: 'Escolhe uma página no índice.',
  onPage: 'Nesta página',
  noPageNotes: 'Ainda sem notas da equipa nesta página.',
  source: (repo: string, lic: string) =>
    `Fonte: ${repo} · SAP SE · licença ${lic}. Mostrado sem alterações e atualizado automaticamente do GitHub.`,
  goneDoc: 'Esta página já não existe na fonte: fica aqui guardada, mas pode estar desatualizada.',
  teamNotes: 'Notas da equipa',
  practice: 'Perguntas de treino',
  newNote: 'Nova nota',
  newQ: 'Nova pergunta',
  notePh: 'Dica, armadilha ou decisão de projeto…',
  qPh: 'Pergunta',
  aPh: 'Resposta',
  save: 'Guardar',
  saveNote: 'Guardar nota',
  add: 'Adicionar',
  del: 'Apagar',
  practiceBtn: 'Praticar',
  showA: 'Mostrar resposta',
  hideA: 'Esconder resposta',
  next: 'Seguinte →',
  module: 'Módulo',
  bankSub:
    'A SAP já não publica perguntas de exemplo: os exames são práticos. Estas são da equipa, ligadas a cada módulo.',
  noQs: 'Ainda não há perguntas. Cria a primeira à direita.',
  studiesSub: 'Progresso por certificação, a partir das lições que marcas como feitas.',
  tryQ: 'Experimenta:',
  types: {
    all: 'Tudo',
    cert: 'Exames',
    team: 'Equipa',
    doc: 'Documentação',
    guide: 'Guias',
    lesson: 'Lições',
  },
  allAreas: 'Todas as áreas',
  min2: 'Escreve pelo menos 2 letras.',
  noHits: 'Sem resultados.',
  semantic: 'Inclui resultados pelo significado.',
  kind: { cert: 'Exame', lesson: 'Lição', guide: 'Guia', doc: 'ler aqui', tutorial: 'Tutorial' } as Record<
    string,
    string
  >,
  ext: 'Painel nas páginas SAP',
  extOk: 'Extensão ligada: as notas da equipa aparecem nas páginas da SAP.',
  extNo: 'Instale a extensão do KnowledgeHub (Definições › Extensão do navegador) e volte a carregar aqui.',
  extFail: 'Não foi possível ligar a extensão.',
  saved: 'Guardado',
  failed: 'Não foi possível guardar.',
  loading: 'A carregar…',
  back: '← Voltar',
  prev: '← Anterior',
  nextPage: 'Seguinte →',
  you: 'tu',
};
const EN: typeof PT = {
  ...PT,
  title: 'SAP Library',
  sub: (c, l, g, d) =>
    `${c} certifications · ${l.toLocaleString('en-GB')} lessons · ${g.toLocaleString('en-GB')} official guides · ${d.toLocaleString('en-GB')} pages of open documentation to read here`,
  search: 'Search everything: exams, lessons, guides, documentation, team notes…',
  home: 'Home',
  find: 'Search',
  studies: 'My studies',
  bank: 'Question bank',
  intents: [
    ['cert', 'I am getting certified', 'Exam, topic weights and study programme'],
    ['impl', 'I am implementing', 'Implementation guides by phase'],
    ['int', 'I am integrating', 'EC ↔ S/4HANA, Integration Suite, APIs'],
    ['dev', 'I am developing', 'BTP, CAP, ABAP Cloud, Build, open documentation'],
  ],
  modules: (n) => `${n} modules`,
  lessons: 'lessons',
  guides: 'guides',
  courses: 'courses',
  readHere: 'pages to read here',
  legend: 'exam · study programme lessons · guides that open at SAP · pages read here (open licence)',
  none: 'Nothing in this area for this goal.',
  tabs: {
    geral: 'Overview',
    cert: 'Certification',
    estudo: 'Study',
    guias: 'Implementation guides',
    docs: 'Documentation (read here)',
    equipa: 'Team',
  },
  roadmap: 'Roadmap',
  noPhase: 'No guides in this phase.',
  more: (n) => `+${n} guides`,
  start: 'Where to start',
  noCourse: 'No official course for this module: start with the Discover guides.',
  fromTeam: 'From the team',
  noNotes: 'No notes yet.',
  seeTeam: (n, q) => `See ${n} notes and ${q} questions`,
  exam: 'Exam page ↗',
  duration: 'duration',
  toPass: 'to pass',
  type: 'type',
  system: 'System-based',
  scenario: 'Scenario-based',
  systemD: 'tasks in a real SAP system',
  scenarioD: 'roleplay with an AI avatar or a video',
  weights: 'What is assessed and how much it weighs',
  noWeights:
    'Scenario-based exam: SAP publishes no weighted topics. Prepare with the study programme and the team’s questions.',
  noCert: 'This module has no certification of its own in SAP’s current catalogue.',
  noExam: 'No exam of its own',
  progress: 'My progress',
  openSap: 'Open at SAP ↗',
  noStudy: 'No official study programme for this module.',
  lessonDone: 'Lesson done',
  all: 'All',
  opensSap: 'opens at SAP',
  openLic: 'read here',
  guidesFoot:
    'help.sap.com guides open at SAP. With the KnowledgeHub extension, the team’s notes show next to those pages.',
  filterIndex: 'Filter the index',
  pickPage: 'Pick a page in the index.',
  onPage: 'On this page',
  noPageNotes: 'No team notes on this page yet.',
  source: (repo, lic) =>
    `Source: ${repo} · SAP SE · licence ${lic}. Shown unchanged and updated automatically from GitHub.`,
  goneDoc: 'This page no longer exists at the source: it is kept here, but may be out of date.',
  teamNotes: 'Team notes',
  practice: 'Practice questions',
  newNote: 'New note',
  newQ: 'New question',
  notePh: 'Tip, pitfall or project decision…',
  qPh: 'Question',
  aPh: 'Answer',
  save: 'Save',
  saveNote: 'Save note',
  add: 'Add',
  del: 'Delete',
  practiceBtn: 'Practise',
  showA: 'Show answer',
  hideA: 'Hide answer',
  next: 'Next →',
  module: 'Module',
  bankSub:
    'SAP no longer publishes sample questions: exams are practical. These are the team’s, linked to each module.',
  noQs: 'No questions yet. Create the first one on the right.',
  studiesSub: 'Progress per certification, from the lessons you mark as done.',
  tryQ: 'Try:',
  types: {
    all: 'All',
    cert: 'Exams',
    team: 'Team',
    doc: 'Documentation',
    guide: 'Guides',
    lesson: 'Lessons',
  },
  allAreas: 'All areas',
  min2: 'Type at least 2 letters.',
  noHits: 'No results.',
  semantic: 'Includes results by meaning.',
  kind: { cert: 'Exam', lesson: 'Lesson', guide: 'Guide', doc: 'read here', tutorial: 'Tutorial' },
  ext: 'Panel on SAP pages',
  extOk: 'Extension linked: the team’s notes show on SAP pages.',
  extNo: 'Install the KnowledgeHub extension (Settings › Browser extension) and click here again.',
  extFail: 'Could not link the extension.',
  saved: 'Saved',
  failed: 'Could not save.',
  loading: 'Loading…',
  back: '← Back',
  prev: '← Previous',
  nextPage: 'Next →',
  you: 'you',
};

const intentMatch = (m: ModuleSum, k: string) =>
  !k ||
  (k === 'cert'
    ? m.certs.length > 0
    : k === 'impl'
      ? m.guides > 0
      : k === 'int'
        ? /int|ecp|-is$|ec$|sec/.test(m.key)
        : m.area === 'BTP');
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

export function SapLibView() {
  const { lang } = useI18n();
  const L = lang === 'en' ? EN : PT;
  const toast = useToast();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const view =
    sp.get('v') ?? (sp.get('m') ? 'm' : sp.get('q') !== null ? 'search' : sp.get('doc') ? 'doc' : 'home');
  const go = useCallback(
    (p: Record<string, string | null>, replace = false) => {
      const next = new URLSearchParams();
      for (const [k, v] of Object.entries(p)) if (v) next.set(k, v);
      const url = `${path}${next.size ? `?${next}` : ''}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url);
    },
    [path, router],
  );
  const [ov, setOv] = useState<Overview | null>(null);
  const reload = useCallback(
    () =>
      api<Overview>('/saplib')
        .then(setOv)
        .catch(() => setOv({ modules: [], sources: [] })),
    [],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  // a doc link without its module (links inside pages): find the module, then open it there
  const docOnly = sp.get('doc') && !sp.get('m');
  useEffect(() => {
    if (!docOnly) return;
    void api<{ doc: Doc }>(`/saplib/doc/${sp.get('doc')}`).then((r) =>
      go({ m: r.doc.module, tab: 'docs', doc: r.doc.id }, true),
    );
  }, [docOnly, sp, go]);

  return (
    <section className="sl" aria-label={L.title}>
      <header className="sl-top">
        <nav className="sl-nav" aria-label={L.title}>
          {(
            [
              ['home', L.home],
              ['search', L.find],
              ['studies', L.studies],
              ['bank', L.bank],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-current={view === k || (k === 'home' && view === 'm') ? 'page' : undefined}
              onClick={() =>
                go(k === 'home' ? {} : k === 'search' ? { q: sp.get('q') ?? '', v: 'search' } : { v: k })
              }
            >
              {l}
            </button>
          ))}
        </nav>
        <ExtButton L={L} />
      </header>
      {!ov ? (
        <p className="sl-muted">{L.loading}</p>
      ) : view === 'm' && sp.get('m') ? (
        <ModuleView
          key={sp.get('m')}
          L={L}
          lang={lang}
          ov={ov}
          mkey={sp.get('m')!}
          tab={sp.get('tab') ?? 'geral'}
          doc={sp.get('doc')}
          go={go}
          onChange={reload}
          toast={toast}
        />
      ) : view === 'search' ? (
        <SearchView L={L} lang={lang} ov={ov} q={sp.get('q') ?? ''} go={go} />
      ) : view === 'studies' ? (
        <StudiesView L={L} lang={lang} ov={ov} go={go} />
      ) : view === 'bank' ? (
        <BankView L={L} lang={lang} ov={ov} toast={toast} onChange={reload} />
      ) : (
        <HomeView L={L} lang={lang} ov={ov} go={go} />
      )}
    </section>
  );
}

type Go = (p: Record<string, string | null>, replace?: boolean) => void;
type Toast = ReturnType<typeof useToast>;
const nameOf = (m: { pt: string; en: string }, lang: string) => (lang === 'en' ? m.en : m.pt);

// ── extension pairing ───────────────────────────────────────────────────────

function ExtButton({ L }: { L: typeof PT }) {
  const toast = useToast();
  const [paired, setPaired] = useState<boolean | null>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== location.origin) return;
      const d = e.data as { type?: string; paired?: boolean };
      if (d?.type === 'kh-ext-pong') setPaired(!!d.paired);
      if (d?.type === 'kh-ext-paired') setPaired(true);
    };
    window.addEventListener('message', on);
    window.postMessage({ type: 'kh-ext-ping' }, location.origin);
    return () => window.removeEventListener('message', on);
  }, []);
  const pair = async () => {
    try {
      const r = await api<{ token: string }>('/saplib/pair', {});
      const ok = await new Promise<boolean>((done) => {
        const on = (e: MessageEvent) => {
          if (e.source === window && (e.data as { type?: string })?.type === 'kh-ext-paired') {
            window.removeEventListener('message', on);
            done(true);
          }
        };
        window.addEventListener('message', on);
        window.postMessage({ type: 'kh-ext-pair', token: r.token }, location.origin);
        setTimeout(() => {
          window.removeEventListener('message', on);
          done(false);
        }, 3000);
      });
      toast(ok ? { message: L.extOk, tone: 'success' } : { message: L.extNo, tone: 'error', duration: 9000 });
      if (ok) setPaired(true);
    } catch {
      toast({ message: L.extFail, tone: 'error' });
    }
  };
  return (
    <button
      type="button"
      className="sl-chip"
      data-on={paired ? '' : undefined}
      onClick={() => void pair()}
      title={paired ? L.extOk : L.extNo}
    >
      <span className="sl-dot" style={{ background: paired ? 'var(--sl-btp)' : 'rgb(var(--t) / .4)' }} />
      {L.ext}
    </button>
  );
}

// ── home ────────────────────────────────────────────────────────────────────

function HomeView({ L, lang, ov, go }: { L: typeof PT; lang: string; ov: Overview; go: Go }) {
  const [intent, setIntent] = useState('');
  const [q, setQ] = useState('');
  const tot = ov.modules.reduce(
    (a, m) => ({ c: a.c + m.certs.length, l: a.l + m.lessons, g: a.g + m.guides, d: a.d + m.docs }),
    { c: 0, l: 0, g: 0, d: 0 },
  );
  return (
    <div className="sl-body">
      <h1>{L.title}</h1>
      <p className="sl-muted sl-lead">{L.sub(tot.c, tot.l, tot.g, tot.d)}</p>
      <form
        className="sl-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go({ v: 'search', q });
        }}
      >
        <SearchIcon />
        <input
          id="sl-home-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={L.search}
          aria-label={L.find}
          autoComplete="off"
        />
      </form>
      <div className="sl-intents" role="group">
        {L.intents.map(([k, t, d]) => (
          <button
            key={k}
            type="button"
            className="sl-intent"
            aria-pressed={intent === k}
            onClick={() => setIntent((x) => (x === k ? '' : k))}
          >
            <b>{t}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>
      <div className="sl-areas">
        {SAPLIB_AREAS.map((a) => {
          const list = ov.modules.filter((m) => m.area === a && intentMatch(m, intent));
          return (
            <section key={a} className="sl-panel sl-area">
              <h2>
                <i style={{ background: COL[a] }} />
                {a === 'HCM' ? 'HCM (S/4HANA)' : a}
                <span className="sl-muted">{L.modules(list.length)}</span>
              </h2>
              {list.length ? (
                list.map((m) => (
                  <a
                    key={m.key}
                    className="sl-mrow"
                    href={`?m=${m.key}`}
                    onClick={(e) => {
                      e.preventDefault();
                      go({ m: m.key });
                    }}
                  >
                    <span className="sl-mrow-t">{nameOf(m, lang)}</span>
                    <span className="sl-badges">
                      {m.certs.map((c) => (
                        <span key={c.code} className="sl-bd sl-mono">
                          {c.code}
                        </span>
                      ))}
                      {m.lessons > 0 && (
                        <span className="sl-bd">
                          {m.lessons} {L.lessons}
                        </span>
                      )}
                      {m.guides > 0 && (
                        <span className="sl-bd" data-k="out">
                          {m.guides} {L.guides}
                        </span>
                      )}
                      {m.docs > 0 && (
                        <span className="sl-bd" data-k="read">
                          {m.docs.toLocaleString(lang === 'en' ? 'en-GB' : 'pt-PT')} {L.readHere}
                        </span>
                      )}
                    </span>
                    {m.lessons > 0 && (
                      <span className="sl-bar" style={{ '--c': COL[a] } as React.CSSProperties}>
                        <i style={{ width: `${pct(m.done, m.lessons)}%` }} />
                      </span>
                    )}
                  </a>
                ))
              ) : (
                <p className="sl-muted">{L.none}</p>
              )}
            </section>
          );
        })}
      </div>
      <p className="sl-foot">
        <span className="sl-bd sl-mono">C_THR81</span> <span className="sl-bd">{L.lessons}</span>{' '}
        <span className="sl-bd" data-k="out">
          {L.guides}
        </span>{' '}
        <span className="sl-bd" data-k="read">
          {L.readHere}
        </span>{' '}
        — {L.legend}
      </p>
    </div>
  );
}

// ── one module ──────────────────────────────────────────────────────────────

function ModuleView(p: {
  L: typeof PT;
  lang: string;
  ov: Overview;
  mkey: string;
  tab: string;
  doc: string | null;
  go: Go;
  onChange: () => void;
  toast: Toast;
}) {
  const { L, lang, mkey, tab, go } = p;
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const load = useCallback(
    () =>
      api<Detail>(`/saplib/m/${mkey}`)
        .then(setD)
        .catch(() => setErr(true)),
    [mkey],
  );
  useEffect(() => {
    void load();
  }, [load]);
  if (err) return <p className="sl-muted sl-body">{L.noHits}</p>;
  if (!d) return <p className="sl-muted sl-body">{L.loading}</p>;
  const col = COL[d.module.area]!;
  const lessons = d.courses.flatMap((c) => c.units.flatMap((u) => u.lessons));
  const done = lessons.filter((l) => l.done).length;
  const c = d.certs[0];
  const notes = d.posts.filter((x) => x.kind === 'note');
  const qs = d.posts.filter((x) => x.kind === 'question');
  const tabs = (
    ['geral', 'cert', 'estudo', 'guias', ...(d.docs.length ? ['docs'] : []), 'equipa'] as const
  ).filter(Boolean) as Array<keyof typeof L.tabs>;
  const setTab = (t: string, extra: Record<string, string | null> = {}) =>
    go({ m: mkey, tab: t, ...extra }, true);
  const toggle = async (l: Lesson) => {
    const v = !l.done;
    setD(
      (x) =>
        x && {
          ...x,
          courses: x.courses.map((cc) => ({
            ...cc,
            units: cc.units.map((u) => ({
              ...u,
              lessons: u.lessons.map((y) => (y.id === l.id ? { ...y, done: v } : y)),
            })),
          })),
        },
    );
    try {
      await api('/saplib/progress', { itemId: l.id, done: v }, 'PUT');
      p.onChange();
    } catch {
      p.toast({ message: L.failed, tone: 'error' });
      void load();
    }
  };
  const onPost = () => {
    void load();
    p.onChange();
  };
  return (
    <div className="sl-body" style={{ '--c': col } as React.CSSProperties}>
      <div className="sl-crumb">
        <a
          href="?"
          onClick={(e) => {
            e.preventDefault();
            go({});
          }}
        >
          {L.title}
        </a>{' '}
        › {d.module.area} › {nameOf(d.module, lang)}
      </div>
      {tab !== 'docs' && (
        <div className="sl-hero">
          <div>
            <h1>{nameOf(d.module, lang)}</h1>
            <p className="sl-muted sl-lead">
              {d.courses.length} {L.courses} · {lessons.length} {L.lessons} · {d.guides.length} {L.guides}
              {d.docs.length
                ? ` · ${d.docs.reduce((a, x) => a + x.pages, 0).toLocaleString(lang === 'en' ? 'en-GB' : 'pt-PT')} ${L.readHere}`
                : ''}
            </p>
            <div className="sl-row">
              {lessons.length > 0 && (
                <div className="sl-prog">
                  <div className="sl-row sl-small">
                    <span className="sl-muted">{L.progress}</span>
                    <span className="sl-sp" />
                    <b className="sl-mono">{pct(done, lessons.length)}%</b>
                  </div>
                  <span className="sl-bar">
                    <i style={{ width: `${pct(done, lessons.length)}%` }} />
                  </span>
                </div>
              )}
              <span className="sl-bd">
                {notes.length} {L.teamNotes.toLowerCase()}
              </span>
              <span className="sl-bd">
                {qs.length} {L.practice.toLowerCase()}
              </span>
            </div>
          </div>
          {c ? (
            <button type="button" className="sl-exam" onClick={() => setTab('cert')}>
              <span className="sl-row">
                {d.certs.map((x) => (
                  <span key={x.id} className="sl-bd sl-mono" data-k="exam">
                    {x.exam}
                  </span>
                ))}
              </span>
              <span className="sl-row sl-exam-n">
                <span>
                  <b className="sl-big">{c.minutes}′</b>
                  <small>{L.duration}</small>
                </span>
                <span>
                  <b className="sl-big">{c.cut}%</b>
                  <small>{L.toPass}</small>
                </span>
                <span>
                  <b className="sl-big sl-big-s">{c.type === 'system' ? L.system : L.scenario}</b>
                  <small>{L.type}</small>
                </span>
              </span>
            </button>
          ) : (
            <div className="sl-panel sl-muted">{L.noExam}</div>
          )}
        </div>
      )}
      <div className="sl-tabs" role="tablist">
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {L.tabs[k]}
          </button>
        ))}
      </div>
      {tab === 'geral' && (
        <>
          <h2 className="sl-h2">{L.roadmap}</h2>
          <div className="sl-steps">
            {STEP4.map((ph, i) => {
              const gs = d.guides.filter((g) => g.phase === ph);
              return (
                <div key={ph} className="sl-step">
                  <span className="sl-k">
                    {i + 1}. {ph}
                  </span>
                  {gs.slice(0, 5).map((g) => (
                    <a key={g.id} href={g.url} target="_blank" rel="noopener noreferrer">
                      {g.title}
                    </a>
                  ))}
                  {!gs.length && <span className="sl-muted sl-small">{L.noPhase}</span>}
                  {gs.length > 5 && (
                    <button type="button" className="sl-chip" onClick={() => setTab('guias', { ph })}>
                      {L.more(gs.length - 5)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="sl-grid2">
            <div className="sl-panel">
              <h2 className="sl-h2">{L.start}</h2>
              {d.courses.length ? (
                d.courses.slice(0, 3).map((x) => (
                  <div key={x.id} className="sl-res">
                    <span className="sl-ic">▶</span>
                    <div>
                      <button type="button" className="sl-link" onClick={() => setTab('estudo')}>
                        {x.title}
                      </button>
                      <div className="sl-muted sl-small">
                        {x.units.length} · {Math.round(x.minutes / 60)} h · {x.journey}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <p className="sl-muted">{L.noCourse}</p>
              )}
            </div>
            <div className="sl-panel">
              <h2 className="sl-h2">{L.fromTeam}</h2>
              {notes.slice(0, 2).map((n) => (
                <PostCard key={n.id} L={L} p={n} />
              ))}
              {!notes.length && <p className="sl-muted">{L.noNotes}</p>}
              <button type="button" className="sl-chip" onClick={() => setTab('equipa')}>
                {L.seeTeam(notes.length, qs.length)}
              </button>
            </div>
          </div>
        </>
      )}
      {tab === 'cert' &&
        (d.certs.length ? (
          d.certs.map((x) => (
            <div key={x.id} className="sl-exam sl-exam-big">
              <div className="sl-row">
                <span className="sl-bd sl-mono" data-k="exam">
                  {x.exam}
                </span>
                <span className="sl-muted">SAP Certified</span>
                <span className="sl-sp" />
                <a className="sl-btn" href={x.url} target="_blank" rel="noopener noreferrer">
                  {L.exam}
                </a>
              </div>
              <h2>{x.title.replace('SAP Certified - ', '')}</h2>
              <div className="sl-row sl-exam-n">
                <span>
                  <b className="sl-big">{x.minutes} min</b>
                  <small>{L.duration}</small>
                </span>
                <span>
                  <b className="sl-big">{x.cut}%</b>
                  <small>{L.toPass}</small>
                </span>
                <span>
                  <b className="sl-big sl-big-s">{x.type === 'system' ? L.system : L.scenario}</b>
                  <small>{x.type === 'system' ? L.systemD : L.scenarioD}</small>
                </span>
              </div>
              {x.topics?.length ? (
                <>
                  <h3>{L.weights}</h3>
                  {x.topics.map((t) => (
                    <div key={t.title} className="sl-topic">
                      <div className="sl-row">
                        <span>{t.title}</span>
                        <span className="sl-sp" />
                        <b className="sl-mono">{t.percent}%</b>
                      </div>
                      <span className="sl-bar">
                        <i style={{ width: `${t.percent}%` }} />
                      </span>
                    </div>
                  ))}
                </>
              ) : (
                <p className="sl-muted">{L.noWeights}</p>
              )}
              {x.summary && <p className="sl-muted sl-small">{x.summary}</p>}
            </div>
          ))
        ) : (
          <div className="sl-panel sl-muted">{L.noCert}</div>
        ))}
      {tab === 'estudo' &&
        (d.courses.length ? (
          d.courses.map((x) => <CourseBlock key={x.id} L={L} c={x} onToggle={toggle} />)
        ) : (
          <div className="sl-panel sl-muted">{L.noStudy}</div>
        ))}
      {tab === 'guias' && <GuidesView L={L} guides={d.guides} />}
      {tab === 'docs' && (
        <DocsView
          L={L}
          d={d}
          doc={p.doc}
          go={(doc) => go({ m: mkey, tab: 'docs', doc }, true)}
          toast={p.toast}
        />
      )}
      {tab === 'equipa' && <TeamView L={L} module={mkey} posts={d.posts} toast={p.toast} onChange={onPost} />}
    </div>
  );
}

function CourseBlock({ L, c, onToggle }: { L: typeof PT; c: Course; onToggle: (l: Lesson) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const all = c.units.flatMap((u) => u.lessons);
  const n = all.filter((l) => l.done).length;
  return (
    <div className="sl-panel sl-course">
      <div className="sl-row">
        <h2 className="sl-h2 sl-m0">{c.title}</h2>
        <span className="sl-bd">{Math.round(c.minutes / 60)} h</span>
        <span className="sl-sp" />
        <span className="sl-mono sl-small sl-muted">
          {n}/{all.length}
        </span>
        <a className="sl-chip" href={c.url} target="_blank" rel="noopener noreferrer">
          {L.openSap}
        </a>
      </div>
      <span className="sl-bar sl-my">
        <i style={{ width: `${pct(n, all.length)}%` }} />
      </span>
      {c.units.map((u) => {
        const dn = u.lessons.filter((l) => l.done).length;
        return (
          <div key={u.id} className="sl-unit">
            <button
              type="button"
              aria-expanded={!!open[u.id]}
              onClick={() => setOpen((o) => ({ ...o, [u.id]: !o[u.id] }))}
            >
              <span className="sl-caret">{open[u.id] ? '▾' : '▸'}</span>
              {u.title}
              <span className="sl-sp" />
              <span className="sl-mono sl-small sl-muted">
                {dn}/{u.lessons.length}
              </span>
            </button>
            {open[u.id] &&
              u.lessons.map((l) => (
                <div key={l.id} className="sl-lesson">
                  <button
                    type="button"
                    className="sl-cb"
                    role="checkbox"
                    aria-checked={l.done}
                    aria-label={L.lessonDone}
                    onClick={() => onToggle(l)}
                  >
                    {l.done ? '✓' : ''}
                  </button>
                  <a href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.title}
                  </a>
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function GuidesView({ L, guides }: { L: typeof PT; guides: Guide[] }) {
  const sp = useSearchParams();
  const [ph, setPh] = useState(sp.get('ph') ?? '');
  const phs = SAPLIB_PHASES.filter((x) => guides.some((g) => g.phase === x));
  const list = guides.filter((g) => !ph || g.phase === ph);
  return (
    <>
      <div className="sl-row sl-mb">
        <button type="button" className="sl-chip" aria-pressed={!ph} onClick={() => setPh('')}>
          {L.all} · {guides.length}
        </button>
        {phs.map((x) => (
          <button key={x} type="button" className="sl-chip" aria-pressed={ph === x} onClick={() => setPh(x)}>
            {x} · {guides.filter((g) => g.phase === x).length}
          </button>
        ))}
      </div>
      <div className="sl-panel">
        {list.map((g) => (
          <div key={g.id} className="sl-res">
            <span className="sl-ic">↗</span>
            <div>
              <a className="sl-link" href={g.url} target="_blank" rel="noopener noreferrer">
                {g.title}
              </a>{' '}
              <span className="sl-bd" data-k="out">
                {L.opensSap}
              </span>
              {g.summary && <div className="sl-muted sl-small">{g.summary}</div>}
              <div className="sl-dim">
                {g.product} · {g.phase}
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="sl-foot">{L.guidesFoot}</p>
    </>
  );
}

// ── the open documentation, read here ───────────────────────────────────────

function DocsView({
  L,
  d,
  doc,
  go,
  toast,
}: {
  L: typeof PT;
  d: Detail;
  doc: string | null;
  go: (doc: string | null) => void;
  toast: Toast;
}) {
  const [repo, setRepo] = useState(d.docs[0]?.repo ?? '');
  const [idx, setIdx] = useState<DocSection[] | null>(null);
  const [f, setF] = useState('');
  const [page, setPage] = useState<Doc | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const art = useRef<HTMLElement>(null);
  useEffect(() => {
    setIdx(null);
    void api<{ sections: DocSection[] }>(
      `/saplib/m/${d.module.key}/docs?repo=${encodeURIComponent(repo)}`,
    ).then((r) => setIdx(r.sections));
  }, [d.module.key, repo]);
  const loadDoc = useCallback(
    (id: string) =>
      api<{ doc: Doc }>(`/saplib/doc/${id}`)
        .then((r) => {
          setPage(r.doc);
          if (r.doc.repo && r.doc.repo !== repo) setRepo(r.doc.repo);
          art.current?.closest('.sl')?.scrollTo({ top: 0 });
        })
        .catch(() => setPage(null)),
    [repo],
  );
  useEffect(() => {
    if (doc) void loadDoc(doc);
    else if (idx?.[0]?.pages[0]) go(idx[0].pages[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, idx]);
  const ff = f.trim().toLowerCase();
  const shown = useMemo(
    () =>
      (idx ?? [])
        .map((s) => ({
          ...s,
          pages: ff ? s.pages.filter((x) => x.title.toLowerCase().includes(ff)) : s.pages,
        }))
        .filter((s) => s.pages.length),
    [idx, ff],
  );
  const curSec = page ? `${page.product}|${page.section}` : '';
  return (
    <div className="sl-reader">
      <aside className="sl-panel sl-toc" aria-label="Índice">
        {d.docs.length > 1 && (
          <div className="sl-row sl-mb">
            {d.docs.map((x) => (
              <button
                key={x.repo}
                type="button"
                className="sl-chip"
                aria-pressed={repo === x.repo}
                onClick={() => setRepo(x.repo)}
              >
                {x.label}
              </button>
            ))}
          </div>
        )}
        <input
          className="sl-in"
          id="sl-toc-q"
          value={f}
          onChange={(e) => setF(e.target.value)}
          placeholder={L.filterIndex}
          aria-label={L.filterIndex}
        />
        {!idx ? (
          <p className="sl-muted">{L.loading}</p>
        ) : (
          shown.map((s) => {
            const k = `${s.product}|${s.section}`;
            const isOpen = !!ff || open[k] || k === curSec;
            return (
              <div key={k}>
                <button
                  type="button"
                  className="sl-sec"
                  aria-expanded={isOpen}
                  onClick={() => setOpen((o) => ({ ...o, [k]: !isOpen }))}
                >
                  {isOpen ? '▾' : '▸'} {s.section} <span className="sl-dim">{s.pages.length}</span>
                </button>
                {isOpen &&
                  s.pages.slice(0, ff ? 200 : 400).map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      className="sl-tocp"
                      aria-current={page?.id === x.id ? 'page' : undefined}
                      onClick={() => go(x.id)}
                    >
                      {x.title}
                    </button>
                  ))}
              </div>
            );
          })
        )}
      </aside>
      <article className="sl-doc" ref={art}>
        {!page ? (
          <p className="sl-muted">{L.pickPage}</p>
        ) : (
          <>
            <div className="sl-dim">
              {page.product} › {page.section}
            </div>
            {page.gone && <p className="sl-warn">{L.goneDoc}</p>}
            <div className="sl-doc-html" dangerouslySetInnerHTML={{ __html: page.html }} />
            <div className="sl-row sl-mt">
              {page.prev && (
                <button type="button" className="sl-chip" onClick={() => go(page.prev!.id)}>
                  {L.prev}
                </button>
              )}
              <span className="sl-sp" />
              {page.next && (
                <button type="button" className="sl-chip" onClick={() => go(page.next!.id)}>
                  {L.nextPage}
                </button>
              )}
            </div>
            <p className="sl-attr">
              {L.source(page.repo, page.license)}{' '}
              <a href={page.url} target="_blank" rel="noopener noreferrer">
                {page.url.replace(/^https:\/\//, '')}
              </a>
            </p>
          </>
        )}
      </article>
      <aside className="sl-panel sl-side">
        <h2 className="sl-h2">{L.onPage}</h2>
        {page?.posts.map((x) => (
          <PostCard key={x.id} L={L} p={x} />
        ))}
        {page && !page.posts.length && <p className="sl-muted sl-small">{L.noPageNotes}</p>}
        {page && (
          <PostForm
            L={L}
            module={d.module.key}
            itemId={page.id}
            toast={toast}
            onSaved={() => void loadDoc(page.id)}
            compact
          />
        )}
      </aside>
    </div>
  );
}

// ── the team: notes and questions ───────────────────────────────────────────

function PostCard({ L, p, onDelete }: { L: typeof PT; p: Post; onDelete?: () => void }) {
  const when = new Date(p.createdAt).toLocaleDateString();
  return (
    <div className="sl-note" data-k={p.kind}>
      <div>{p.body}</div>
      {p.kind === 'question' && p.answer && <div className="sl-note-a">{p.answer}</div>}
      <small>
        {p.author || '—'}
        {p.mine ? ` (${L.you})` : ''} · {when}
        {p.itemTitle ? ` · ${p.itemTitle}` : p.pageTitle ? ` · ${p.pageTitle}` : ''}
        {p.mine && onDelete && (
          <button type="button" className="sl-link sl-del" onClick={onDelete}>
            {L.del}
          </button>
        )}
      </small>
    </div>
  );
}

function PostForm({
  L,
  module,
  itemId,
  toast,
  onSaved,
  compact,
  kind: kind0,
}: {
  L: typeof PT;
  module: string;
  itemId?: string;
  toast: Toast;
  onSaved: () => void;
  compact?: boolean;
  kind?: 'note' | 'question';
}) {
  const [kind, setKind] = useState<'note' | 'question'>(kind0 ?? 'note');
  const [bodyText, setBody] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useRef(`sl-f-${Math.random().toString(36).slice(2, 8)}`).current;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bodyText.trim() || (kind === 'question' && !answer.trim())) return;
    setBusy(true);
    try {
      await api('/saplib/posts', {
        kind,
        module,
        itemId: itemId ?? null,
        body: bodyText.trim(),
        answer: kind === 'question' ? answer.trim() : undefined,
      });
      setBody('');
      setAnswer('');
      toast({ message: L.saved, tone: 'success' });
      onSaved();
    } catch {
      toast({ message: L.failed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="sl-form" onSubmit={save}>
      {!kind0 && (
        <div className="sl-row">
          <button
            type="button"
            className="sl-chip"
            aria-pressed={kind === 'note'}
            onClick={() => setKind('note')}
          >
            {L.newNote}
          </button>
          <button
            type="button"
            className="sl-chip"
            aria-pressed={kind === 'question'}
            onClick={() => setKind('question')}
          >
            {L.newQ}
          </button>
        </div>
      )}
      <label htmlFor={`${id}-b`} className="sl-sr">
        {kind === 'note' ? L.newNote : L.qPh}
      </label>
      <textarea
        id={`${id}-b`}
        className="sl-in"
        rows={compact ? 3 : 4}
        value={bodyText}
        onChange={(e) => setBody(e.target.value)}
        placeholder={kind === 'note' ? L.notePh : L.qPh}
        maxLength={8000}
      />
      {kind === 'question' && (
        <>
          <label htmlFor={`${id}-a`} className="sl-sr">
            {L.aPh}
          </label>
          <textarea
            id={`${id}-a`}
            className="sl-in"
            rows={3}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={L.aPh}
            maxLength={8000}
          />
        </>
      )}
      <button
        className="sl-btn"
        disabled={busy || !bodyText.trim() || (kind === 'question' && !answer.trim())}
      >
        {kind === 'note' ? L.saveNote : L.add}
      </button>
    </form>
  );
}

function TeamView({
  L,
  module,
  posts,
  toast,
  onChange,
}: {
  L: typeof PT;
  module: string;
  posts: Post[];
  toast: Toast;
  onChange: () => void;
}) {
  const del = async (id: string) => {
    try {
      await api(`/saplib/posts/${id}`, undefined, 'DELETE');
      onChange();
    } catch {
      toast({ message: L.failed, tone: 'error' });
    }
  };
  const notes = posts.filter((p) => p.kind === 'note');
  const qs = posts.filter((p) => p.kind === 'question');
  return (
    <div className="sl-grid2">
      <div className="sl-panel">
        <h2 className="sl-h2">{L.teamNotes}</h2>
        {notes.map((p) => (
          <PostCard key={p.id} L={L} p={p} onDelete={() => void del(p.id)} />
        ))}
        {!notes.length && <p className="sl-muted">{L.noNotes}</p>}
        <h2 className="sl-h2 sl-mt">{L.practice}</h2>
        {qs.map((p) => (
          <PostCard key={p.id} L={L} p={p} onDelete={() => void del(p.id)} />
        ))}
      </div>
      <div className="sl-panel">
        <PostForm L={L} module={module} toast={toast} onSaved={onChange} />
      </div>
    </div>
  );
}

// ── search ──────────────────────────────────────────────────────────────────

function SearchView({
  L,
  lang,
  ov,
  q: q0,
  go,
}: {
  L: typeof PT;
  lang: string;
  ov: Overview;
  q: string;
  go: Go;
}) {
  const [q, setQ] = useState(q0);
  const [type, setType] = useState<keyof typeof L.types>('all');
  const [area, setArea] = useState('');
  const [res, setRes] = useState<{ hits: Hit[]; posts: Post[]; semantic: boolean } | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => inp.current?.focus(), []);
  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim().length < 2) return setRes(null);
      go({ v: 'search', q }, true);
      void api<{ hits: Hit[]; posts: Post[]; semantic: boolean }>(
        `/saplib/search?q=${encodeURIComponent(q)}${area ? `&area=${encodeURIComponent(area)}` : ''}`,
      )
        .then(setRes)
        .catch(() => setRes({ hits: [], posts: [], semantic: false }));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, area]);
  const modName = (k: string) => {
    const m = ov.modules.find((x) => x.key === k);
    return m ? nameOf(m, lang) : k;
  };
  const kindOf = (h: Hit): keyof typeof L.types =>
    h.kind === 'cert' ? 'cert' : h.kind === 'doc' ? 'doc' : h.kind === 'lesson' ? 'lesson' : 'guide';
  const count = (k: keyof typeof L.types) =>
    !res
      ? 0
      : k === 'all'
        ? res.hits.length + res.posts.length
        : k === 'team'
          ? res.posts.length
          : res.hits.filter((h) => kindOf(h) === k).length;
  const hits = res ? res.hits.filter((h) => type === 'all' || kindOf(h) === type) : [];
  const words = q
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1);
  const mark = (s: string) => {
    if (!words.length) return s;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return s.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
  };
  return (
    <div className="sl-body">
      <h1>{L.find}</h1>
      <form className="sl-search" role="search" onSubmit={(e) => e.preventDefault()}>
        <SearchIcon />
        <input
          ref={inp}
          id="sl-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="position, entitlements, iflow, picklist, payroll control center"
          aria-label={L.find}
          autoComplete="off"
        />
      </form>
      <div className="sl-row">
        <span className="sl-muted sl-small">{L.tryQ}</span>
        {[
          'position management',
          'entitlements',
          'picklist',
          'iflow',
          'payroll control center',
          'story reports',
        ].map((x) => (
          <button key={x} type="button" className="sl-chip" onClick={() => setQ(x)}>
            {x}
          </button>
        ))}
      </div>
      <div className="sl-row sl-my">
        {(Object.keys(L.types) as Array<keyof typeof L.types>).map((k) => (
          <button
            key={k}
            type="button"
            className="sl-chip"
            aria-pressed={type === k}
            onClick={() => setType(k)}
          >
            {L.types[k]} · {count(k)}
          </button>
        ))}
        <span className="sl-sp" />
        <select
          className="sl-chip"
          id="sl-area"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          aria-label={L.allAreas}
        >
          <option value="">{L.allAreas}</option>
          {SAPLIB_AREAS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>
      <div className="sl-panel">
        {q.trim().length < 2 ? (
          <p className="sl-muted">{L.min2}</p>
        ) : !res ? (
          <p className="sl-muted">{L.loading}</p>
        ) : (
          <>
            {(type === 'all' || type === 'team') &&
              res.posts.slice(0, type === 'all' ? 5 : 50).map((p) => (
                <div key={p.id} className="sl-res">
                  <span className="sl-ic">✎</span>
                  <div>
                    <a
                      className="sl-link"
                      href={`?m=${p.module}&tab=equipa`}
                      onClick={(e) => {
                        e.preventDefault();
                        go({ m: p.module, tab: 'equipa' });
                      }}
                    >
                      {mark(p.body.slice(0, 200))}
                    </a>{' '}
                    <span className="sl-bd">{L.types.team}</span>
                    <div className="sl-dim">
                      {p.author} · {modName(p.module)}
                    </div>
                  </div>
                </div>
              ))}
            {hits.map((h) => (
              <div key={h.id} className="sl-res">
                <span className="sl-ic">
                  {h.kind === 'cert' ? '🎓' : h.kind === 'doc' ? '📖' : h.kind === 'lesson' ? '▶' : '↗'}
                </span>
                <div>
                  {h.kind === 'doc' || h.kind === 'cert' ? (
                    <a
                      className="sl-link"
                      href={
                        h.kind === 'doc' ? `?m=${h.module}&tab=docs&doc=${h.id}` : `?m=${h.module}&tab=cert`
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        go(
                          h.kind === 'doc'
                            ? { m: h.module, tab: 'docs', doc: h.id }
                            : { m: h.module, tab: 'cert' },
                        );
                      }}
                    >
                      {mark(h.title)}
                    </a>
                  ) : (
                    <a
                      className="sl-link"
                      href={h.url || `?m=${h.module}&tab=estudo`}
                      target={h.url ? '_blank' : undefined}
                      rel="noopener noreferrer"
                    >
                      {mark(h.title)}
                    </a>
                  )}{' '}
                  <span
                    className="sl-bd"
                    data-k={
                      h.kind === 'doc'
                        ? 'read'
                        : h.kind === 'guide' || h.kind === 'tutorial'
                          ? 'out'
                          : undefined
                    }
                  >
                    {h.kind === 'guide' || h.kind === 'tutorial' ? L.opensSap : (L.kind[h.kind] ?? h.kind)}
                  </span>
                  {h.summary && <div className="sl-muted sl-small">{mark(h.summary)}</div>}
                  <div className="sl-dim">
                    {modName(h.module)}
                    {h.product ? ` · ${h.product}` : ''}
                    {h.phase ? ` · ${h.phase}` : ''}
                  </div>
                </div>
              </div>
            ))}
            {!hits.length && !(type === 'all' || type === 'team' ? res.posts.length : 0) && (
              <p className="sl-muted">{L.noHits}</p>
            )}
            {res.semantic && <p className="sl-foot">{L.semantic}</p>}
          </>
        )}
      </div>
    </div>
  );
}

// ── my studies ──────────────────────────────────────────────────────────────

function StudiesView({ L, lang, ov, go }: { L: typeof PT; lang: string; ov: Overview; go: Go }) {
  const ms = ov.modules.filter((m) => m.certs.length && m.lessons);
  return (
    <div className="sl-body">
      <h1>{L.studies}</h1>
      <p className="sl-muted sl-lead">{L.studiesSub}</p>
      <div className="sl-panel">
        {ms.map((m) => (
          <a
            key={m.key}
            className="sl-res sl-study"
            href={`?m=${m.key}&tab=estudo`}
            onClick={(e) => {
              e.preventDefault();
              go({ m: m.key, tab: 'estudo' });
            }}
            style={{ '--c': COL[m.area] } as React.CSSProperties}
          >
            <span
              className="sl-ic"
              style={{ background: `color-mix(in srgb, ${COL[m.area]} 35%, transparent)` }}
            >
              {m.area[0]}
            </span>
            <div className="sl-grow">
              <div className="sl-row">
                <span className="sl-link">{nameOf(m, lang)}</span>
                {m.certs.map((c) => (
                  <span key={c.code} className="sl-bd sl-mono">
                    {c.exam || c.code}
                  </span>
                ))}
                <span className="sl-sp" />
                <span className="sl-mono sl-small sl-muted">
                  {m.done}/{m.lessons}
                </span>
              </div>
              <span className="sl-bar sl-my">
                <i style={{ width: `${pct(m.done, m.lessons)}%` }} />
              </span>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── question bank ───────────────────────────────────────────────────────────

function BankView({
  L,
  lang,
  ov,
  toast,
  onChange,
}: {
  L: typeof PT;
  lang: string;
  ov: Overview;
  toast: Toast;
  onChange: () => void;
}) {
  const [qs, setQs] = useState<Post[] | null>(null);
  const [mod, setMod] = useState('');
  const [i, setI] = useState(0);
  const [show, setShow] = useState(false);
  const [newMod, setNewMod] = useState(
    ov.modules.find((m) => m.certs.length)?.key ?? ov.modules[0]?.key ?? '',
  );
  const load = useCallback(
    () =>
      api<{ posts: Post[] }>(`/saplib/posts?kind=question${mod ? `&module=${mod}` : ''}`).then((r) =>
        setQs(r.posts),
      ),
    [mod],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const q = qs?.length ? qs[i % qs.length] : null;
  const m = q ? ov.modules.find((x) => x.key === q.module) : null;
  return (
    <div className="sl-body">
      <h1>{L.bank}</h1>
      <p className="sl-muted sl-lead">{L.bankSub}</p>
      <div className="sl-grid2">
        <div>
          <div className="sl-row sl-mb">
            <select
              className="sl-chip"
              id="sl-bank-m"
              value={mod}
              onChange={(e) => {
                setMod(e.target.value);
                setI(0);
                setShow(false);
              }}
              aria-label={L.module}
            >
              <option value="">{L.all}</option>
              {ov.modules
                .filter((x) => x.questions)
                .map((x) => (
                  <option key={x.key} value={x.key}>
                    {nameOf(x, lang)} · {x.questions}
                  </option>
                ))}
            </select>
          </div>
          <div className="sl-flip">
            {!q ? (
              <p className="sl-muted">{qs ? L.noQs : L.loading}</p>
            ) : (
              <>
                <div className="sl-row">
                  {m && (
                    <span
                      className="sl-bd"
                      style={{ background: `color-mix(in srgb, ${COL[m.area]} 30%, transparent)` }}
                    >
                      {nameOf(m, lang)}
                    </span>
                  )}
                  <span className="sl-sp" />
                  <span className="sl-mono sl-small sl-muted">
                    {(i % qs!.length) + 1}/{qs!.length}
                  </span>
                </div>
                <div className="sl-flip-q">{q.body}</div>
                {show && <div className="sl-flip-a">{q.answer}</div>}
                <div className="sl-dim">{q.author}</div>
                <div className="sl-row sl-mt">
                  <button type="button" className="sl-btn" onClick={() => setShow((s) => !s)}>
                    {show ? L.hideA : L.showA}
                  </button>
                  <button
                    type="button"
                    className="sl-chip"
                    onClick={() => {
                      setI((x) => x + 1);
                      setShow(false);
                    }}
                  >
                    {L.next}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="sl-panel">
          <h2 className="sl-h2">{L.newQ}</h2>
          <label htmlFor="sl-bank-new" className="sl-small sl-muted">
            {L.module}
          </label>
          <select
            className="sl-in"
            id="sl-bank-new"
            value={newMod}
            onChange={(e) => setNewMod(e.target.value)}
          >
            {ov.modules.map((x) => (
              <option key={x.key} value={x.key}>
                {nameOf(x, lang)}
              </option>
            ))}
          </select>
          <PostForm
            L={L}
            module={newMod}
            kind="question"
            toast={toast}
            onSaved={() => {
              void load();
              onChange();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
