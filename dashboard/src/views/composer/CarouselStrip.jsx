import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ExternalLink, ImageOff, ImagePlus, Link2, Plus, X } from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { Spinner } from '../../components/ui.jsx';
import { R2_ALLOWED_TYPES, uploadToR2, validateImageFile } from '../../lib/api.js';
import { MAX_CAROUSEL, isAmazonHostedUrl } from '../../lib/threads.js';

function Thumb({ url, index, total, onMove, onRemove, disabled, flagged }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [url]);
  return (
    <div
      className={`group relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-thumb border bg-elevated ${
        flagged ? 'border-danger' : 'border-line'
      }`}
    >
      {broken ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-center text-muted hover:text-link"
          title={`Gagal memuat preview — klik untuk buka URL:\n${url}`}
        >
          <ImageOff size={18} />
          <span className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold">
            Cek URL <ExternalLink size={9} />
          </span>
        </a>
      ) : (
        <img
          src={url}
          alt={`Media ${index + 1}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      )}
      <span className="tnum absolute left-1.5 top-1.5 rounded-full bg-black/70 px-1.5 text-[10px] font-semibold text-white">
        {index + 1}
      </span>
      {flagged && (
        <span className="absolute inset-x-0 bottom-7 mx-1 rounded bg-danger px-1 text-center text-[9px] font-bold uppercase text-white">
          Amazon host
        </span>
      )}
      {!disabled && (
        <>
          <button
            type="button"
            onClick={onRemove}
            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white opacity-100 transition-opacity hover:bg-black sm:opacity-0 sm:group-hover:opacity-100"
            aria-label="Hapus gambar"
          >
            <X size={13} />
          </button>
          <div className="absolute inset-x-1 bottom-1 flex justify-between opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black disabled:opacity-30"
              aria-label="Geser kiri"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black disabled:opacity-30"
              aria-label="Geser kanan"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Horizontal carousel per node. `onChange` accepts an updater fn (prev => next)
 * so sequential async uploads never clobber each other.
 */
export default function CarouselStrip({ urls, onChange, accountId, settings, disabled, isAmazon }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState([]);
  const [showUrl, setShowUrl] = useState(false);
  const [urlInput, setUrlInput] = useState('');

  const room = MAX_CAROUSEL - urls.length - uploading.length;

  async function handleFiles(fileList) {
    const files = [...fileList].slice(0, Math.max(0, room));
    if (fileList.length > files.length) toast.warn(`Maksimal ${MAX_CAROUSEL} media per node.`);
    const canUpload = settings.r2UploadUrl && settings.r2UploadApiKey;
    if (!canUpload && !settings.demoMode) {
      toast.error('Isi R2 Upload URL & UPLOAD_API_KEY di Settings dulu.');
      return;
    }
    for (const file of files) {
      const invalid = validateImageFile(file);
      if (invalid) {
        toast.error(invalid);
        continue;
      }
      const temp = { id: Math.random().toString(36).slice(2), preview: URL.createObjectURL(file) };
      setUploading((u) => [...u, temp]);
      try {
        let url;
        if (canUpload) {
          url = (await uploadToR2(settings, accountId, file)).url;
          URL.revokeObjectURL(temp.preview);
        } else {
          url = temp.preview; // Demo Mode: local preview only
          toast.info('Demo Mode: gambar hanya preview lokal (tidak diupload ke R2).');
        }
        onChange((prev) => [...prev, url]);
      } catch (err) {
        URL.revokeObjectURL(temp.preview);
        toast.error(`Upload gagal: ${err.message}`);
      } finally {
        setUploading((u) => u.filter((x) => x.id !== temp.id));
      }
    }
  }

  function addUrl(e) {
    e?.preventDefault();
    const value = urlInput.trim();
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      toast.error('URL tidak valid.');
      return;
    }
    if (parsed.protocol !== 'https:') {
      toast.error('Gunakan URL HTTPS publik.');
      return;
    }
    if (room <= 0) {
      toast.warn(`Maksimal ${MAX_CAROUSEL} media per node.`);
      return;
    }
    if (isAmazon && isAmazonHostedUrl(value)) {
      toast.warn('Akun AMAZON_GLOBAL: jangan re-host foto Amazon. Gunakan gambar Google Flow AI.');
    }
    onChange((prev) => (prev.includes(value) ? prev : [...prev, value]));
    setUrlInput('');
    setShowUrl(false);
  }

  const move = (i, dir) =>
    onChange((prev) => {
      const next = [...prev];
      const j = i + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const remove = (i) => onChange((prev) => prev.filter((_, k) => k !== i));

  if (disabled && urls.length === 0) return null;

  return (
    <div className="mt-3 space-y-2">
      <div className="scrollbar-none flex gap-2 overflow-x-auto pb-1">
        {urls.map((url, i) => (
          <Thumb
            key={`${url}-${i}`}
            url={url}
            index={i}
            total={urls.length}
            disabled={disabled}
            flagged={isAmazon && isAmazonHostedUrl(url)}
            onMove={(dir) => move(i, dir)}
            onRemove={() => remove(i)}
          />
        ))}
        {uploading.map((u) => (
          <div key={u.id} className="relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-thumb border border-line bg-elevated">
            <img src={u.preview} alt="" className="h-full w-full object-cover opacity-40" />
            <div className="absolute inset-0 flex items-center justify-center text-fg">
              <Spinner size={18} />
            </div>
          </div>
        ))}
        {!disabled && room > 0 && (
          <>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-[88px] w-[88px] shrink-0 flex-col items-center justify-center gap-1 rounded-thumb border border-dashed border-line text-muted transition-colors hover:border-muted hover:text-fg"
              title="Upload ke Cloudflare R2 (JPG/PNG/WEBP, maks 8 MB)"
            >
              <ImagePlus size={18} />
              <span className="text-[10.5px] font-semibold">Upload R2</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUrl((s) => !s)}
              className="flex h-[88px] w-[88px] shrink-0 flex-col items-center justify-center gap-1 rounded-thumb border border-dashed border-line text-muted transition-colors hover:border-muted hover:text-fg"
              title="Tempel URL gambar HTTPS"
            >
              <Link2 size={18} />
              <span className="text-[10.5px] font-semibold">Paste URL</span>
            </button>
          </>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={R2_ALLOWED_TYPES.join(',')}
        multiple
        hidden
        onChange={(e) => {
          handleFiles(e.target.files || []);
          e.target.value = '';
        }}
      />
      {showUrl && !disabled && (
        <form onSubmit={addUrl} className="flex gap-2">
          <input
            autoFocus
            className="input h-9 font-mono text-xs"
            placeholder="https://…/image.jpg"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <button type="submit" className="btn-secondary h-9 px-3" disabled={!urlInput.trim()}>
            <Plus size={15} /> Tambah
          </button>
        </form>
      )}
      {urls.length === 1 && !disabled && (
        <p className="text-[11px] text-muted">1 gambar = single image post. Tambah ≥2 untuk carousel.</p>
      )}
      {isAmazon && urls.some(isAmazonHostedUrl) && (
        <p className="flex items-center gap-1.5 text-xs text-danger">
          <AlertTriangle size={13} /> Gambar ber-host Amazon terdeteksi — ganti dengan gambar Google Flow AI.
        </p>
      )}
    </div>
  );
}
