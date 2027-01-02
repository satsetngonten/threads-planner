import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  ExternalLink,
  Lock,
  MessageSquarePlus,
  Save,
  Scissors,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { Avatar, Spinner, StatusBadge } from '../../components/ui.jsx';
import { generateViaExtension } from '../../lib/extension.js';
import {
  autoSplit,
  emptyNode,
  isAmazonHostedUrl,
  newProjectId,
  parseNodes,
  serializeNodes,
  uid,
  validateNode,
  validateTopicTag,
} from '../../lib/threads.js';
import { formatDateTime, isoToLocalInput, localInputToISO, zoneLabel } from '../../lib/time.js';
import NodeEditor from './NodeEditor.jsx';

function toDraft(project, account, initialDraft) {
  if (!project && initialDraft?.data) {
    const out = initialDraft.data;
    const nodes = Array.isArray(out.nodes) && out.nodes.length
      ? out.nodes.map((n) => ({
          id: uid(),
          text: String(n.text || ''),
          media_urls: Array.isArray(n.media_urls) ? n.media_urls.filter((u) => /^https:\/\//.test(u)) : [],
          image_prompts: Array.isArray(n.image_prompts) ? n.image_prompts : [],
        }))
      : [emptyNode()];
    return {
      project_id: newProjectId(),
      title: String(out.title || initialDraft.product?.title || '').slice(0, 120),
      topic_tag: String(out.topic_tag || '').replace(/[.&]/g, '').slice(0, 50),
      scheduledLocal: '',
      status: 'DRAFT',
      nodes,
      published_url: '',
      published_at: '',
      last_error: '',
      isNew: true,
    };
  }
  return {
    project_id: project?.project_id || newProjectId(),
    title: project?.title || '',
    topic_tag: project?.topic_tag || '',
    scheduledLocal: isoToLocalInput(project?.scheduled_at, account.timezone),
    status: project?.status || 'IDEA',
    nodes: parseNodes(project?.thread_nodes_json),
    published_url: project?.published_url || '',
    published_at: project?.published_at || '',
    last_error: project?.last_error || '',
    isNew: !project,
  };
}

const snapshot = (d) =>
  JSON.stringify([d.title, d.topic_tag, d.scheduledLocal, d.nodes.map((n) => [n.text, n.media_urls])]);

export default function Composer({ account, project, initialDraft, settings, onSave, onSaved, onSkipped, onDirtyChange }) {
  const toast = useToast();
  const tz = account.timezone;
  const isAmazon = account.monetization_type === 'AMAZON_GLOBAL';

  const [draft, setDraft] = useState(() => toDraft(project, account, initialDraft));
  const [contentMode, setContentMode] = useState(() =>
    account.monetization_type === 'DIGITAL_PRODUCT' ? 'digital_product' : 'affiliate',
  );
  const [saving, setSaving] = useState(null);
  const [gen, setGen] = useState(null);
  const savedRef = useRef(initialDraft ? '' : snapshot(draft));
  const dirty = snapshot(draft) !== savedRef.current;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!initialDraft?.warnings?.length) return;
    initialDraft.warnings.forEach((w) => toast.warn(w));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Pick up server-side changes (status, published_url, last_error) when not editing.
  useEffect(() => {
    if (!project || dirtyRef.current) return;
    const next = toDraft(project, account);
    savedRef.current = snapshot(next);
    setDraft(next);
  }, [project, account]);

  const locked = draft.status === 'PUBLISHED' || draft.status === 'PUBLISHING';
  const validations = useMemo(() => draft.nodes.map((n, i) => validateNode(n.text, i)), [draft.nodes]);
  const topic = validateTopicTag(draft.topic_tag);
  const scheduledISO = draft.scheduledLocal ? localInputToISO(draft.scheduledLocal, tz) : '';
  const inPast = scheduledISO && new Date(scheduledISO).getTime() < Date.now();

  const approveIssues = useMemo(() => {
    const issues = [];
    if (!draft.title.trim()) issues.push('Judul wajib diisi.');
    if (!topic.ok) issues.push(topic.msg);
    if (!scheduledISO) issues.push('Jadwal (scheduled_at) wajib diisi.');
    validations.forEach((v, i) => {
      if (v.bytesOver) issues.push(`Node ${i + 1} melebihi 500 byte (${v.bytes}).`);
      if (v.linksOver) issues.push(`Node ${i + 1} punya ${v.links} link (maks 5).`);
      if (v.empty && !draft.nodes[i].media_urls.length) issues.push(`Node ${i + 1} kosong.`);
    });
    if (draft.nodes.some((n) => n.media_urls.some((u) => u.startsWith('blob:'))))
      issues.push('Ada gambar preview lokal (belum diupload ke R2).');
    if (isAmazon && draft.nodes.some((n) => n.media_urls.some(isAmazonHostedUrl)))
      issues.push('AMAZON_GLOBAL: hapus gambar ber-host Amazon.');
    return issues;
  }, [draft, topic, scheduledISO, validations, isAmazon]);

  const draftBlock = draft.topic_tag.trim() && !topic.ok ? topic.msg : null;

  // ------------------------------------------------------------ mutations
  const patch = (p) => setDraft((d) => ({ ...d, ...p }));
  const updateNode = (id, p) => setDraft((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...p } : n)) }));
  const updateMedia = (id) => (updater) =>
    setDraft((d) => ({
      ...d,
      nodes: d.nodes.map((n) =>
        n.id === id ? { ...n, media_urls: typeof updater === 'function' ? updater(n.media_urls) : updater } : n,
      ),
    }));
  const addReply = () => setDraft((d) => ({ ...d, nodes: [...d.nodes, emptyNode()] }));
  const removeNode = (id) => setDraft((d) => ({ ...d, nodes: d.nodes.filter((n) => n.id !== id) }));

  function handleAutoSplit() {
    const res = autoSplit(draft.nodes);
    patch({ nodes: res.nodes });
    toast.success(
      res.added > 0
        ? `Auto-Split: +${res.added} node baru · total ${res.nodes.length} node (≤5 link & ≤480 byte).`
        : `Penomoran diperbarui · ${res.nodes.length} node sudah dalam batas.`,
    );
  }

  async function copyAndOpen(url, promptText, label) {
    try {
      await navigator.clipboard.writeText(promptText);
      toast.success(`Prompt ${label} disalin — tinggal Cmd+V di tab yang terbuka ✓`);
    } catch {
      toast.warn(`Tab ${label} dibuka (salin prompt manual jika clipboard diblokir).`);
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function handleOpenGemini() {
    const mon = String(account.monetization_type || 'SHOPEE_ID').toUpperCase();
    const lang = String(account.language || 'id').toLowerCase();
    const topic = draft.title.trim() || (lang.startsWith('id') ? '[ISI TOPIK / PRODUK / CERITA]' : '[ENTER TOPIC / PRODUCT]');
    const existing = draft.nodes.map((n) => n.text.trim()).filter(Boolean).join('\n---\n');
    const modeId = {
      persona: 'MODE: BANGUN PERSONA (0 link). Node 1 = opini/insight relatable; Node 2-3 = sudut pandang & pengalaman; Node akhir = pertanyaan pemicu komentar.',
      storytelling: 'MODE: STORYTELLING. Node 1 = momen pembuka yang bikin kepo; Node 2-3 = konflik kecil & pelajaran; Node akhir = takeaway hangat + pertanyaan.',
      digital_product: 'MODE: PRODUK DIGITAL. Node 1 = masalah + hasil nyata (0 link); Node 2-3 = value/cara kerja; Node akhir = soft CTA + https://LINK_PRODUK_DIGITAL.',
      affiliate: 'MODE: AFFILIATE. Node 1 = hook fresh (hemat / problem-solution / review jujur / storytelling, 0 link); Node 2..N = rekomendasi + link + CTA urgensi halus.',
    };
    const modeEn = {
      persona: 'CONTENT MODE: PERSONAL BRAND / AUTHORITY (0 links). Node 1 = sharp opinion/insight; final node = reply-sparking question.',
      storytelling: 'CONTENT MODE: STORYTELLING. Node 1 = vivid opening moment (0 links); middle = tension & lesson; final = reflective takeaway.',
      digital_product: 'CONTENT MODE: DIGITAL PRODUCT. Node 1 = pain + outcome (0 links); middle = value breakdown; final = soft CTA + https://YOUR_LINK.',
      affiliate: 'CONTENT MODE: AFFILIATE. Node 1 = scroll-stopping hook (0 links); Node 2..N = benefits + link + soft urgency CTA.',
    };
    const prompt = lang.startsWith('id')
      ? [
          `Buatkan 1 utas Threads 3-4 node untuk @${account.handle} (niche: ${account.niche || 'General'}, monetisasi: ${mon}).`,
          'GAYA BAHASA: obrolan sehari-hari kayak anak muda & ibu-ibu lagi ngerumpi ("bun", "bestie", "jujurly", "nyesel baru tau"). DILARANG pakai bahasa iklan kaku AI ("solusi terbaik", "temukan", "tingkatkan", "dapatkan sekarang", "jangan lewatkan", "Capek gak sih").',
          modeId[contentMode] || modeId.affiliate,
          `Topik / Produk: ${topic}`,
          draft.topic_tag ? `Topic tag: ${draft.topic_tag}` : '',
          existing ? `Draft saat ini:\n${existing}` : '',
          '',
          'ATURAN FORMAT:',
          '1. Balas HANYA 1 blok kode ```json valid:',
          '   { "title": "...", "topic_tag": "1-50 karakter tanpa . dan &", "nodes": [{ "step": 1, "text": "<= 480 byte UTF-8, <= 5 URL, TANPA URL di step 1", "image_prompts": ["English prompt for Google Flow AI"] }] }',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          'You are a conversational Threads copywriter (zero robotic AI clichés).',
          `Account: @${account.handle} | Niche: ${account.niche || 'General'} | Monetization: ${mon} | Language: ${lang}`,
          modeEn[contentMode] || modeEn.affiliate,
          `Topic / Brief: ${topic}`,
          draft.topic_tag ? `Preferred Topic Tag: ${draft.topic_tag}` : '',
          existing ? `Existing draft:\n${existing}` : '',
          '',
          'STRICT CONSTRAINTS:',
          '1. Output ONLY a valid JSON object inside a ```json code block.',
          '2. Schema: { "title": "...", "topic_tag": "1-50 chars no . or &", "nodes": [{ "step": 1, "text": "<= 480 UTF-8 bytes, <= 5 URLs, NO URL in step 1", "image_prompts": ["English photorealistic prompt"] }] }',
          mon === 'AMAZON_GLOBAL'
            ? '3. Use photorealistic editorial scene prompts only (NO Amazon product photos, NO #ad text — appended on publish).'
            : '3. Node 1 must have 0 external links.',
        ]
          .filter(Boolean)
          .join('\n');
    copyAndOpen('https://gemini.google.com/app', prompt, 'Gemini Web');
  }

  function handleOpenFlow() {
    const existingPrompt = draft.nodes.flatMap((n) => n.image_prompts || []).find((p) => p?.trim());
    const topic = draft.title.trim() || account.niche || 'minimalist modern lifestyle product';
    const prompt =
      existingPrompt ||
      `Photorealistic editorial product photography of ${topic}, natural soft daylight, clean aesthetic background, 4:5 vertical framing, high detail, no text, no watermark, no brand logos.`;
    copyAndOpen('https://flow.google.com/', prompt, 'Google Flow');
  }

  async function handleGenerate() {
    if (!settings.extensionId) {
      toast.error('Isi Extension ID di Settings untuk memakai Threads Planner Bridge.');
      return;
    }
    const hasContent = draft.nodes.some((n) => n.text.trim() || n.media_urls.length);
    if (hasContent && !window.confirm('Generate akan mengganti isi node saat ini. Lanjutkan?')) return;
    setGen({ message: 'Menghubungi extension…' });
    try {
      const res = await generateViaExtension(
        settings.extensionId,
        {
          account,
          project: {
            project_id: draft.project_id,
            account_id: account.account_id,
            title: draft.title,
            topic_tag: draft.topic_tag,
            scheduled_at: scheduledISO,
            status: draft.status,
            content_mode: contentMode,
            thread_nodes_json: serializeNodes(draft.nodes),
          },
          r2Config: { r2UploadUrl: settings.r2UploadUrl, r2UploadApiKey: settings.r2UploadApiKey },
        },
        (job) => job?.message && setGen({ message: job.message }),
      );
      const out = res.data || {};
      const nodes = Array.isArray(out.nodes) && out.nodes.length
        ? out.nodes.map((n) => ({
            id: uid(),
            text: String(n.text || ''),
            media_urls: Array.isArray(n.media_urls) ? n.media_urls.filter((u) => /^https:\/\//.test(u)) : [],
            image_prompts: Array.isArray(n.image_prompts) ? n.image_prompts : [],
          }))
        : null;
      if (!nodes) throw new Error('Extension tidak mengembalikan nodes.');
      setDraft((d) => ({
        ...d,
        title: out.title || d.title,
        topic_tag: out.topic_tag ? String(out.topic_tag).replace(/[.&]/g, '').slice(0, 50) : d.topic_tag,
        nodes,
      }));
      (res.warnings || []).forEach((w) => toast.warn(w));
      toast.success(`Thread dibuat: ${nodes.length} node, ${nodes.reduce((s, n) => s + n.media_urls.length, 0)} gambar.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGen(null);
    }
  }

  async function save(kind) {
    if (kind === 'approve' && approveIssues.length) {
      toast.error(approveIssues[0]);
      return;
    }
    if (kind !== 'approve' && draftBlock) {
      toast.error(draftBlock);
      return;
    }
    const status = kind === 'approve' ? 'APPROVED' : 'DRAFT';
    const payload = {
      project_id: draft.project_id,
      account_id: account.account_id,
      title: draft.title.trim(),
      topic_tag: draft.topic_tag.trim(),
      thread_nodes_json: serializeNodes(draft.nodes),
      scheduled_at: scheduledISO,
      status,
      notify_telegram: kind === 'telegram',
    };
    setSaving(kind);
    try {
      const res = await onSave(payload);
      const finalId = res?.project_id || draft.project_id;
      const next = { ...draft, project_id: finalId, status, isNew: false, last_error: '' };
      savedRef.current = snapshot(next);
      setDraft(next);
      toast.success(
        kind === 'approve'
          ? 'Disetujui & dijadwalkan ✓'
          : kind === 'telegram'
            ? 'Draft disimpan & dikirim ke Telegram ✓'
            : 'Draft disimpan ✓',
      );
      onSaved?.(finalId);
    } catch (err) {
      toast.error(`Gagal menyimpan: ${err.message}`);
    } finally {
      setSaving(null);
    }
  }

  async function handleSkipDelete() {
    if (draft.isNew) {
      if (dirty && !window.confirm('Buang draft baru ini?')) return;
      onSkipped?.(draft.project_id, true);
      return;
    }
    const label = draft.title.trim() || draft.project_id;
    if (!window.confirm(`Hapus "${label}" dari antrean aktif?\n\nStatus diubah menjadi SKIP dan jadwal dikosongkan (tetap bisa dilihat di tab SKIP).`)) {
      return;
    }
    const payload = {
      project_id: draft.project_id,
      account_id: account.account_id,
      title: draft.title.trim(),
      topic_tag: draft.topic_tag.trim(),
      thread_nodes_json: serializeNodes(draft.nodes),
      scheduled_at: '',
      status: 'SKIP',
      notify_telegram: false,
    };
    setSaving('skip');
    try {
      await onSave(payload);
      const next = { ...draft, scheduledLocal: '', status: 'SKIP', last_error: '' };
      savedRef.current = snapshot(next);
      setDraft(next);
      toast.success('Draft dihapus dari antrean (SKIP) ✓');
      onSkipped?.(draft.project_id, false);
    } catch (err) {
      toast.error(`Gagal menghapus: ${err.message}`);
    } finally {
      setSaving(null);
    }
  }

  const busy = !!saving || !!gen;

  return (
    <div className="card overflow-clip">
      {/* Meta header */}
      <div className="space-y-4 border-b border-line p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={draft.status} />
          <span className="font-mono text-xs text-muted">{draft.isNew ? 'Projek baru' : draft.project_id}</span>
          {dirty && <span className="text-xs font-medium text-warn">• Belum disimpan</span>}
          {locked && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted">
              <Lock size={12} /> Terkunci ({draft.status})
            </span>
          )}
        </div>

        {draft.published_url && (
          <a
            href={draft.published_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 break-all text-sm font-medium text-link hover:underline"
          >
            <ExternalLink size={14} className="shrink-0" /> {draft.published_url}
            {draft.published_at && <span className="ml-1 shrink-0 text-xs font-normal text-muted">· {formatDateTime(draft.published_at, tz)}</span>}
          </a>
        )}
        {draft.last_error && (
          <div className="flex items-start gap-2 rounded-2xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span className="break-words"><b>last_error:</b> {draft.last_error}</span>
          </div>
        )}

        <div>
          <label className="label" htmlFor="c-title">Judul</label>
          <input
            id="c-title"
            className="input"
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
            disabled={locked}
            placeholder="Judul internal projek"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="c-topic">Topic tag</label>
            <input
              id="c-topic"
              className={`input ${draft.topic_tag && !topic.ok ? 'border-danger focus:border-danger' : ''}`}
              value={draft.topic_tag}
              onChange={(e) => patch({ topic_tag: e.target.value })}
              disabled={locked}
              maxLength={60}
              placeholder="mis. Skincare Lokal"
            />
            <div className="tnum mt-1 flex justify-between text-[11px]">
              <span className={draft.topic_tag && !topic.ok ? 'text-danger' : 'text-muted'}>
                {draft.topic_tag && !topic.ok ? topic.msg : '1–50 karakter, tanpa "." atau "&"'}
              </span>
              <span className="text-muted">{[...draft.topic_tag.trim()].length}/50</span>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="c-sched">Jadwal</label>
            <input
              id="c-sched"
              type="datetime-local"
              className="input tnum"
              value={draft.scheduledLocal}
              onChange={(e) => patch({ scheduledLocal: e.target.value })}
              disabled={locked}
            />
            <div className="tnum mt-1 truncate text-[11px] text-muted" title={scheduledISO}>
              {scheduledISO ? (
                <>
                  <span className="font-mono">{scheduledISO}</span>
                  {inPast && <span className="ml-1 text-warn">· sudah lewat</span>}
                </>
              ) : (
                zoneLabel(tz)
              )}
            </div>
          </div>
        </div>
      </div>

      {isAmazon && (
        <div className="flex items-start gap-2.5 border-b border-warn/30 bg-warn/10 px-4 py-3 text-[13px] leading-snug text-warn sm:px-5">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            <b>Guardrail AMAZON_GLOBAL:</b> gunakan hanya gambar AI dari Google Flow — jangan re-host foto produk Amazon.
            Disclosure afiliasi (#ad / “As an Amazon Associate…”) otomatis ditambahkan saat publish.
          </span>
        </div>
      )}

      {/* Toolbar */}
      {!locked && (
        <div className="scrollbar-none flex gap-2 overflow-x-auto border-b border-line px-4 py-3 sm:px-5">
          <button className="btn-secondary h-8 px-3.5" onClick={addReply} disabled={busy}>
            <MessageSquarePlus size={15} /> Tambah Balasan
          </button>
          <button className="btn-secondary h-8 px-3.5" onClick={handleAutoSplit} disabled={busy}>
            <Scissors size={15} /> Auto-Split (maks 5 link)
          </button>
          <select
            aria-label="Mode konten"
            title="Pilih mode konten untuk prompt Gemini"
            value={contentMode}
            onChange={(e) => setContentMode(e.target.value)}
            disabled={busy}
            className="h-8 rounded-full border border-line bg-canvas px-3 text-xs font-semibold text-fg outline-none hover:border-muted"
          >
            <option value="affiliate">Mode: Affiliate</option>
            <option value="persona">Mode: Persona</option>
            <option value="storytelling">Mode: Storytelling</option>
            <option value="digital_product">Mode: Produk Digital</option>
          </select>
          <button className="btn-secondary h-8 px-3.5" onClick={handleGenerate} disabled={busy}>
            {gen ? <Spinner size={15} /> : <Sparkles size={15} />} Generate via Extension
          </button>
          <button className="btn-secondary h-8 px-3.5" onClick={handleOpenGemini} disabled={busy} title="Salin prompt & buka Gemini Web">
            <ExternalLink size={14} /> Gemini Web
          </button>
          <button className="btn-secondary h-8 px-3.5" onClick={handleOpenFlow} disabled={busy} title="Salin image prompt & buka Google Flow">
            <ExternalLink size={14} /> Google Flow
          </button>
        </div>
      )}
      {gen && (
        <div className="flex items-center gap-2 border-b border-line bg-elevated px-4 py-2.5 text-sm sm:px-5">
          <Spinner size={14} /> <span className="text-muted">{gen.message}</span>
        </div>
      )}

      {/* Thread nodes */}
      <div className="px-4 pt-5 sm:px-5">
        {draft.nodes.map((node, i) => (
          <NodeEditor
            key={node.id}
            node={node}
            index={i}
            isLast={i === draft.nodes.length - 1 && locked}
            handle={account.handle}
            validation={validations[i]}
            onText={(text) => updateNode(node.id, { text })}
            onMedia={updateMedia(node.id)}
            onRemove={() => removeNode(node.id)}
            locked={locked}
            accountId={account.account_id}
            settings={settings}
            isAmazon={isAmazon}
          />
        ))}
        {!locked && (
          <button
            type="button"
            onClick={addReply}
            disabled={busy}
            className="group mb-5 flex w-full items-center gap-3 text-left text-sm text-muted"
          >
            <div className="flex w-9 justify-center">
              <Avatar handle={account.handle} size={22} className="opacity-50 transition-opacity group-hover:opacity-100" />
            </div>
            <span className="transition-colors group-hover:text-fg">Tambahkan ke thread</span>
          </button>
        )}
      </div>

      {/* Sticky footer */}
      {!locked && (
        <div className="sticky bottom-0 z-10 border-t border-line bg-surface px-4 py-3 sm:px-5">
          {approveIssues.length > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs text-muted" title={approveIssues.join('\n')}>
              <AlertCircle size={13} className="shrink-0 text-warn" />
              <span className="truncate">
                {approveIssues[0]}
                {approveIssues.length > 1 && ` (+${approveIssues.length - 1} lainnya)`}
              </span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {draft.status !== 'SKIP' && (
              <button
                type="button"
                className="btn-ghost mr-auto text-danger hover:bg-danger/10 hover:text-danger"
                onClick={handleSkipDelete}
                disabled={busy}
                title="Hapus dari antrean & kosongkan jadwal (status SKIP)"
              >
                {saving === 'skip' ? <Spinner size={15} /> : <Trash2 size={15} />}
                <span>Hapus</span>
              </button>
            )}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <button className="btn-ghost" onClick={() => save('draft')} disabled={busy || !!draftBlock}>
                {saving === 'draft' ? <Spinner size={15} /> : <Save size={15} />} Simpan Draft
              </button>
              <button className="btn-secondary" onClick={() => save('telegram')} disabled={busy || !!draftBlock}>
                {saving === 'telegram' ? <Spinner size={15} /> : <Send size={15} />} Telegram
              </button>
              <button
                className="btn-primary px-5"
                onClick={() => save('approve')}
                disabled={busy || approveIssues.length > 0}
                title={approveIssues.join('\n') || 'Set status APPROVED'}
              >
                {saving === 'approve' ? <Spinner size={15} /> : <CalendarCheck size={15} />} Approve & Jadwalkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
