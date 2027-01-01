import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Image as ImageIcon, Inbox, Layers, Plus } from 'lucide-react';
import { EmptyState, StatusBadge } from '../components/ui.jsx';
import { formatDateTime } from '../lib/time.js';
import { projectBelongsToAccount } from '../lib/metrics.js';
import { parseNodes } from '../lib/threads.js';
import Composer from './composer/Composer.jsx';

const FILTERS = ['ALL', 'IDEA', 'DRAFT', 'APPROVED', 'PUBLISHED', 'FAILED', 'SKIP'];
const ORDER = { FAILED: 0, APPROVED: 1, PUBLISHING: 2, DRAFT: 3, IDEA: 4, PUBLISHED: 5, SKIP: 6 };

function sortProjects(list) {
  return [...list].sort((a, b) => {
    const o = (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9);
    if (o) return o;
    const ta = a.scheduled_at ? new Date(a.scheduled_at).getTime() : Infinity;
    const tb = b.scheduled_at ? new Date(b.scheduled_at).getTime() : Infinity;
    return a.status === 'PUBLISHED' ? tb - ta : ta - tb;
  });
}

function ProjectCard({ project, tz, selected, onSelect }) {
  const nodes = useMemo(() => parseNodes(project.thread_nodes_json), [project.thread_nodes_json]);
  const media = nodes.reduce((n, x) => n + x.media_urls.length, 0);
  const preview = nodes[0]?.text?.split('\n')[0] || '';
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
        selected ? 'border-fg bg-elevated' : 'border-line bg-surface hover:bg-elevated'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-sm font-semibold leading-snug">{project.title || 'Tanpa judul'}</span>
        <StatusBadge status={project.status} />
      </div>
      {preview && <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-muted">{preview}</p>}
      <div className="tnum mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <CalendarClock size={12} />
          {project.scheduled_at ? formatDateTime(project.scheduled_at, tz, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Belum dijadwal'}
        </span>
        <span className="inline-flex items-center gap-1"><Layers size={12} /> {nodes.length}</span>
        {media > 0 && <span className="inline-flex items-center gap-1"><ImageIcon size={12} /> {media}</span>}
        {project.topic_tag && <span className="truncate">#{project.topic_tag}</span>}
      </div>
    </button>
  );
}

export default function ProjectsTab({ account, overview, settings, incomingDraft, onConsumeIncomingDraft }) {
  const projects = useMemo(
    () => sortProjects(overview.data.projects.filter((p) => projectBelongsToAccount(p, account))),
    [overview.data.projects, account],
  );
  const [filter, setFilter] = useState('ALL');
  const [selection, setSelection] = useState(() => {
    const first = projects.find((p) => p.status !== 'SKIP');
    return first ? { kind: 'existing', id: first.project_id } : null;
  });
  const [prefill, setPrefill] = useState(null);
  const dirtyRef = useRef(false);
  const composerRef = useRef(null);

  // Reset when switching accounts.
  useEffect(() => {
    const first = projects.find((p) => p.status !== 'SKIP');
    setSelection(first ? { kind: 'existing', id: first.project_id } : null);
    setFilter('ALL');
    dirtyRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.account_id]);

  // Load any Shopee auto-draft handed over from the Chrome extension banner.
  useEffect(() => {
    if (!incomingDraft?.data) return;
    const key = `ext-${incomingDraft.id}`;
    setPrefill(incomingDraft);
    setSelection({ kind: 'new', key });
    dirtyRef.current = false;
    onConsumeIncomingDraft?.();
    requestAnimationFrame(() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [incomingDraft, onConsumeIncomingDraft]);

  const activeProjects = useMemo(() => projects.filter((p) => p.status !== 'SKIP'), [projects]);

  const counts = useMemo(() => {
    const c = { ALL: activeProjects.length };
    for (const p of projects) c[p.status] = (c[p.status] || 0) + 1;
    return c;
  }, [projects, activeProjects]);

  const visible = filter === 'ALL' ? activeProjects : projects.filter((p) => p.status === filter);
  const selectedProject = selection?.kind === 'existing' ? projects.find((p) => p.project_id === selection.id) || null : null;

  function confirmLeave() {
    return !dirtyRef.current || window.confirm('Ada perubahan yang belum disimpan. Buang perubahan?');
  }

  function select(next) {
    if (!confirmLeave()) return;
    dirtyRef.current = false;
    setPrefill(null);
    setSelection(next);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  const composerKey = selection?.kind === 'new' ? selection.key : selection?.id || 'none';

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* Queue column */}
      <aside className="space-y-3 lg:sticky lg:top-[72px]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Antrean</h2>
          <button className="btn-primary h-8 px-3.5" onClick={() => select({ kind: 'new', key: `new-${Date.now()}` })}>
            <Plus size={15} /> Baru
          </button>
        </div>
        <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {FILTERS.map((f) => (
            <button key={f} className={`pill ${filter === f ? 'pill-active' : ''}`} onClick={() => setFilter(f)}>
              {f}
              <span className="tnum opacity-60">{counts[f] || 0}</span>
            </button>
          ))}
        </div>
        <div className="space-y-2 lg:max-h-[calc(100dvh-220px)] lg:overflow-y-auto lg:pr-1">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
              Tidak ada projek {filter !== 'ALL' && <>berstatus <b className="text-fg">{filter}</b></>}.
            </div>
          ) : (
            visible.map((p) => (
              <ProjectCard
                key={p.project_id}
                project={p}
                tz={account.timezone}
                selected={selection?.kind === 'existing' && selection.id === p.project_id}
                onSelect={() => select({ kind: 'existing', id: p.project_id })}
              />
            ))
          )}
        </div>
      </aside>

      {/* Composer column */}
      <div ref={composerRef} className="scroll-mt-[72px]">
        {selection ? (
          <Composer
            key={composerKey}
            account={account}
            project={selectedProject}
            initialDraft={selection?.kind === 'new' && prefill ? prefill : null}
            settings={settings}
            onSave={overview.saveProject}
            onDirtyChange={(d) => {
              dirtyRef.current = d;
            }}
            onSaved={(projectId) => {
              setPrefill(null);
              setSelection({ kind: 'existing', id: projectId });
            }}
            onSkipped={(projectId) => {
              dirtyRef.current = false;
              setPrefill(null);
              const next = activeProjects.find((p) => p.project_id !== projectId);
              setSelection(next ? { kind: 'existing', id: next.project_id } : null);
            }}
          />
        ) : (
          <EmptyState
            icon={Inbox}
            title="Pilih atau buat projek"
            actions={<button className="btn-primary" onClick={() => select({ kind: 'new', key: `new-${Date.now()}` })}><Plus size={16} /> Projek baru</button>}
          >
            Pilih thread dari antrean di kiri, atau mulai thread baru.
          </EmptyState>
        )}
      </div>
    </div>
  );
}
