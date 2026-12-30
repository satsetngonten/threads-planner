import { useLayoutEffect, useRef } from 'react';
import { AlertTriangle, Sparkles, Trash2 } from 'lucide-react';
import { Avatar } from '../../components/ui.jsx';
import { MAX_BYTES, MAX_LINKS } from '../../lib/threads.js';
import CarouselStrip from './CarouselStrip.jsx';

function AutoTextarea({ value, onChange, disabled, placeholder, ariaLabel }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 72)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      rows={3}
      className="mt-1 w-full resize-none bg-transparent text-[15px] leading-[1.45] text-fg outline-none placeholder:text-muted disabled:opacity-70"
    />
  );
}

export default function NodeEditor({
  node,
  index,
  isLast,
  handle,
  validation,
  onText,
  onMedia,
  onRemove,
  locked,
  accountId,
  settings,
  isAmazon,
}) {
  const isRoot = index === 0;
  const { bytes, links, bytesOver, linksOver, rootHasLink } = validation;
  return (
    <div className="flex gap-3">
      {/* Avatar + signature Threads connector line */}
      <div className="flex w-9 flex-col items-center">
        <Avatar handle={handle} size={36} />
        {!isLast && <div className="mt-1.5 w-[2px] flex-1 rounded-full bg-thread" />}
      </div>

      <div className="min-w-0 flex-1 pb-6">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold">{handle}</span>
          <span className="text-sm text-muted">
            · Node {index + 1} — {isRoot ? 'Root Post' : 'Reply Chain'}
          </span>
          {!isRoot && !locked && (
            <button
              type="button"
              onClick={onRemove}
              className="ml-auto flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-danger"
              aria-label={`Hapus node ${index + 1}`}
              title="Hapus balasan"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        <AutoTextarea
          value={node.text}
          onChange={onText}
          disabled={locked}
          ariaLabel={`Teks node ${index + 1}`}
          placeholder={isRoot ? 'Mulai thread… (hook kuat, tanpa link)' : 'Tambahkan balasan…'}
        />

        <div className="tnum mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className={bytesOver ? 'font-semibold text-danger' : 'text-muted'}>
            {bytes}/{MAX_BYTES} byte
          </span>
          <span className={linksOver ? 'font-semibold text-danger' : 'text-muted'}>
            {links}/{MAX_LINKS} link
          </span>
          {rootHasLink && (
            <span className="inline-flex items-center gap-1 text-warn">
              <AlertTriangle size={12} /> Link di Root Post bisa menurunkan jangkauan — pindahkan ke balasan.
            </span>
          )}
        </div>

        {node.image_prompts?.length > 0 && node.media_urls.length === 0 && (
          <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-elevated px-3 py-2 text-xs text-muted">
            <Sparkles size={13} className="mt-0.5 shrink-0" />
            <span>
              <b className="text-fg">Image prompt:</b> {node.image_prompts.join(' · ')}
            </span>
          </div>
        )}

        <CarouselStrip
          urls={node.media_urls}
          onChange={onMedia}
          accountId={accountId}
          settings={settings}
          disabled={locked}
          isAmazon={isAmazon}
        />
      </div>
    </div>
  );
}
