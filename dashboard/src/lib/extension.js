// Bridge to the "Threads Planner Bridge" Chrome extension (externally_connectable).

const runtime = () => (typeof window !== 'undefined' ? window.chrome?.runtime : undefined);

export const hasExtensionRuntime = () => typeof runtime()?.sendMessage === 'function';

export function sendToExtension(extensionId, message, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const rt = runtime();
    if (!extensionId) return reject(new Error('Extension ID belum diisi di Settings.'));
    if (!rt?.sendMessage) {
      return reject(
        new Error(
          'Extension tidak terdeteksi. Gunakan Chrome dengan Threads Planner Bridge terpasang, dan buka dashboard dari localhost:5173 atau *.pages.dev.',
        ),
      );
    }
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('Extension tidak merespons (timeout).'));
    }, timeoutMs);
    try {
      rt.sendMessage(extensionId, message, (response) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const lastError = runtime()?.lastError;
        if (lastError) return reject(new Error(lastError.message || 'Gagal menghubungi extension.'));
        if (!response) return reject(new Error('Respons kosong dari extension.'));
        if (response.ok === false) return reject(new Error(response.error || 'Extension mengembalikan error.'));
        resolve(response);
      });
    } catch (err) {
      clearTimeout(timer);
      reject(new Error(err?.message || 'Extension ID tidak valid.'));
    }
  });
}

export const pingExtension = (extensionId) => sendToExtension(extensionId, { type: 'PING' }, 5000);

export const getPendingDraft = (extensionId) =>
  sendToExtension(extensionId, { type: 'GET_PENDING_DRAFT' }, 5000);

export const clearPendingDraft = (extensionId, id) =>
  sendToExtension(extensionId, { type: 'CLEAR_PENDING_DRAFT', id }, 5000);

/**
 * Sends GENERATE_THREAD and polls JOB_STATUS for progress updates.
 * Resolves with { data: { title, topic_tag, nodes: [{ step, text, image_prompts, media_urls }] }, warnings }.
 */
export async function generateViaExtension(extensionId, { account, project, r2Config }, onStatus) {
  const jobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const poll = setInterval(async () => {
    try {
      const res = await sendToExtension(extensionId, { type: 'JOB_STATUS', jobId }, 4000);
      if (res?.job) onStatus?.(res.job);
    } catch {
      /* progress is best-effort */
    }
  }, 2000);
  try {
    return await sendToExtension(
      extensionId,
      { type: 'GENERATE_THREAD', jobId, account, project, r2Config },
      12 * 60 * 1000,
    );
  } finally {
    clearInterval(poll);
  }
}
