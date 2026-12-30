// Realistic demo data (Demo Mode). Generated relative to "now" so charts,
// countdowns and schedules always look current. Deterministic via seeded RNG.
import { dateKeyInZone, shiftDateKey, todayKeyInZone } from './time.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const img = (seed) => `https://picsum.photos/seed/${seed}/720/720`;
const nodes = (list) =>
  JSON.stringify(list.map(([text, media = []], i) => ({ step: i + 1, text, media_urls: media })));

export function createMockOverview() {
  const now = Date.now();
  const r = rng(20261230);

  const accounts = [
    {
      account_id: 'ACC-001',
      handle: 'racun.skincare.id',
      monetization_type: 'SHOPEE_ID',
      language: 'id',
      timezone: 'Asia/Jakarta',
      niche: 'Skincare & Beauty',
      token_expires_at: iso(now + 6 * DAY + 4 * 3600000),
      status: 'ACTIVE',
    },
    {
      account_id: 'ACC-002',
      handle: 'deskgear.finds',
      monetization_type: 'AMAZON_GLOBAL',
      language: 'en',
      timezone: 'America/New_York',
      niche: 'Desk Setup & Tech',
      token_expires_at: iso(now + 48 * DAY),
      status: 'ACTIVE',
    },
    {
      account_id: 'ACC-003',
      handle: 'notionkit.id',
      monetization_type: 'DIGITAL_PRODUCT',
      language: 'id',
      timezone: 'Asia/Jakarta',
      niche: 'Productivity Templates',
      token_expires_at: iso(now + 33 * DAY),
      status: 'ACTIVE',
    },
    {
      account_id: 'ACC-004',
      handle: 'dapur.hemat',
      monetization_type: 'SHOPEE_ID',
      language: 'id',
      timezone: 'Asia/Makassar',
      niche: 'Kitchen & Home',
      token_expires_at: iso(now + 21 * DAY),
      status: 'ACTIVE',
    },
  ];

  const P = (o) => ({
    root_post_id: '',
    published_url: '',
    published_at: '',
    last_error: '',
    ...o,
  });

  const projects = [
    // ---------------- ACC-001 Shopee skincare
    P({
      project_id: 'PRJ-1001',
      account_id: 'ACC-001',
      title: '5 Sunscreen Lokal Under 50rb',
      topic_tag: 'Skincare Lokal',
      scheduled_at: iso(now - 9 * DAY),
      status: 'PUBLISHED',
      root_post_id: '18034567890123456',
      published_url: 'https://www.threads.net/@racun.skincare.id/post/DEMO1001',
      published_at: iso(now - 9 * DAY),
      thread_nodes_json: nodes([
        ['Kulit kusam & belang gara-gara skip sunscreen? 😩 Ini 5 sunscreen lokal under 50rb yang ringan, gak whitecast, aman buat kulit berminyak 🧵', [img('spf1'), img('spf2')]],
        ['1. Gel sunscreen SPF 50 PA++++ — teksturnya kayak air, cepet nyerap\nhttps://s.shopee.co.id/demoA1\n\n2. Sunscreen spray buat touch-up\nhttps://s.shopee.co.id/demoA2'],
        ['Cek keranjang kuning sebelum promo 12.12 habis ya bestie ✨'],
      ]),
    }),
    P({
      project_id: 'PRJ-1002',
      account_id: 'ACC-001',
      title: 'Serum Niacinamide vs Vitamin C',
      topic_tag: 'Skincare Lokal',
      scheduled_at: iso(now - 3 * DAY),
      status: 'PUBLISHED',
      root_post_id: '18034567890123457',
      published_url: 'https://www.threads.net/@racun.skincare.id/post/DEMO1002',
      published_at: iso(now - 3 * DAY),
      thread_nodes_json: nodes([
        ['Niacinamide atau Vitamin C dulu? Jawabannya tergantung masalah kulitmu 👇', [img('serum1')]],
        ['Bekas jerawat & pori besar → niacinamide 5–10%\nhttps://s.shopee.co.id/demoB1'],
      ]),
    }),
    P({
      project_id: 'PRJ-1003',
      account_id: 'ACC-001',
      title: 'Moisturizer Barrier Repair',
      topic_tag: 'Skin Barrier',
      scheduled_at: iso(now + 1 * DAY + 2 * 3600000),
      status: 'APPROVED',
      thread_nodes_json: nodes([
        ['Skin barrier rusak itu tanda-tandanya: perih pas cuci muka, merah, gampang jerawatan. Ini cara benerinnya 🧵', [img('moist1'), img('moist2'), img('moist3')]],
        ['Step 1: stop exfoliasi dulu 2 minggu.\nStep 2: pakai moisturizer ceramide.\nhttps://s.shopee.co.id/demoC1'],
      ]),
    }),
    P({
      project_id: 'PRJ-1004',
      account_id: 'ACC-001',
      title: 'Racun Lip Tint Tahan Lama',
      topic_tag: 'Makeup Murah',
      scheduled_at: '',
      status: 'DRAFT',
      thread_nodes_json: nodes([
        ['Lip tint yang gak luntur walau makan gorengan? Ada! 💄', []],
        ['https://s.shopee.co.id/demoD1 https://s.shopee.co.id/demoD2 https://s.shopee.co.id/demoD3 https://s.shopee.co.id/demoD4 https://s.shopee.co.id/demoD5 https://s.shopee.co.id/demoD6 https://s.shopee.co.id/demoD7'],
      ]),
    }),
    P({
      project_id: 'PRJ-1005',
      account_id: 'ACC-001',
      title: 'Ide: Skincare routine pagi 3 menit',
      topic_tag: '',
      scheduled_at: '',
      status: 'IDEA',
      thread_nodes_json: nodes([['Routine pagi 3 menit buat yang sering telat ngantor…']]),
    }),
    P({
      project_id: 'PRJ-1006',
      account_id: 'ACC-001',
      title: 'Toner Exfoliating Pemula',
      topic_tag: 'Skincare Lokal',
      scheduled_at: iso(now - 1 * DAY),
      status: 'FAILED',
      last_error: 'Threads API 190: Invalid OAuth access token — token kedaluwarsa atau dicabut.',
      thread_nodes_json: nodes([['Toner exfoliating buat pemula: mulai dari PHA dulu, bukan AHA 10% 🙅‍♀️', [img('toner1')]]]),
    }),

    // ---------------- ACC-002 Amazon
    P({
      project_id: 'PRJ-2001',
      account_id: 'ACC-002',
      title: 'Minimal Desk Setup Under $200',
      topic_tag: 'Desk Setup',
      scheduled_at: iso(now - 6 * DAY),
      status: 'PUBLISHED',
      root_post_id: '18034567890223456',
      published_url: 'https://www.threads.net/@deskgear.finds/post/DEMO2001',
      published_at: iso(now - 6 * DAY),
      thread_nodes_json: nodes([
        ['I rebuilt my desk setup for under $200. Here are the 4 upgrades that actually changed how I work 🧵', [img('desk1'), img('desk2')]],
        ['1. Monitor light bar — no glare, frees up desk space\nhttps://amzn.to/demo201\n\n2. Low-profile mechanical keyboard\nhttps://amzn.to/demo202'],
      ]),
    }),
    P({
      project_id: 'PRJ-2002',
      account_id: 'ACC-002',
      title: 'Cable Management Kit',
      topic_tag: 'Desk Setup',
      scheduled_at: iso(now + 2 * DAY),
      status: 'APPROVED',
      thread_nodes_json: nodes([
        ['Messy cables kill a clean setup. This $25 kit fixed mine in 20 minutes.', [img('cable1')]],
        ['Under-desk tray + velcro ties + adhesive clips\nhttps://amzn.to/demo203'],
      ]),
    }),
    P({
      project_id: 'PRJ-2003',
      account_id: 'ACC-002',
      title: 'Ergonomic Chair Showdown',
      topic_tag: 'Ergonomics',
      scheduled_at: '',
      status: 'DRAFT',
      thread_nodes_json: nodes([
        ['Your back will thank you. 3 ergonomic chairs compared after 30 days each.', ['https://m.media-amazon.com/images/I/demo-chair.jpg']],
      ]),
    }),
    P({
      project_id: 'PRJ-2004',
      account_id: 'ACC-002',
      title: 'Idea: USB-C hub buying guide',
      topic_tag: '',
      scheduled_at: '',
      status: 'IDEA',
      thread_nodes_json: nodes([['What to look for in a USB-C hub (most people get #3 wrong)']]),
    }),

    // ---------------- ACC-003 Digital product
    P({
      project_id: 'PRJ-3001',
      account_id: 'ACC-003',
      title: 'Template Notion Keuangan Pribadi',
      topic_tag: 'Notion Template',
      scheduled_at: iso(now - 5 * DAY),
      status: 'PUBLISHED',
      root_post_id: '18034567890323456',
      published_url: 'https://www.threads.net/@notionkit.id/post/DEMO3001',
      published_at: iso(now - 5 * DAY),
      thread_nodes_json: nodes([
        ['Gaji habis sebelum tanggal 20? Aku bikin sistem budgeting 50/30/20 di Notion yang otomatis ngitung sisa jatah harian 🧵', [img('notion1'), img('notion2'), img('notion3')]],
        ['Fitur:\n• Dashboard cashflow bulanan\n• Tracker langganan\n• Target tabungan dengan progress bar'],
        ['Template-nya bisa diduplikat di sini 👉 https://notionkit.id/keuangan'],
      ]),
    }),
    P({
      project_id: 'PRJ-3002',
      account_id: 'ACC-003',
      title: 'Second Brain untuk Mahasiswa',
      topic_tag: 'Produktivitas',
      scheduled_at: iso(now + 3 * DAY),
      status: 'APPROVED',
      thread_nodes_json: nodes([
        ['Skripsi, organisasi, part-time — semua kepegang pakai 1 dashboard Notion. Ini struktur PARA versi mahasiswa 🧵', [img('para1')]],
        ['Download gratis versi lite: https://notionkit.id/para-lite'],
      ]),
    }),
    P({
      project_id: 'PRJ-3003',
      account_id: 'ACC-003',
      title: 'Habit Tracker Ramadan',
      topic_tag: 'Notion Template',
      scheduled_at: '',
      status: 'DRAFT',
      thread_nodes_json: nodes([['Habit tracker 30 hari dengan streak otomatis ✨']]),
    }),

    // ---------------- ACC-004 Kitchen
    P({
      project_id: 'PRJ-4001',
      account_id: 'ACC-004',
      title: 'Alat Dapur Anak Kos Wajib Punya',
      topic_tag: 'Dapur Kos',
      scheduled_at: iso(now - 4 * DAY),
      status: 'PUBLISHED',
      root_post_id: '18034567890423456',
      published_url: 'https://www.threads.net/@dapur.hemat/post/DEMO4001',
      published_at: iso(now - 4 * DAY),
      thread_nodes_json: nodes([
        ['Anak kos tapi pengen masak sehat? 6 alat dapur di bawah 100rb ini bikin hemat jutaan setahun 🍳', [img('kitchen1'), img('kitchen2')]],
        ['1. Rice cooker mini multifungsi\nhttps://s.shopee.co.id/demoK1'],
      ]),
    }),
    P({
      project_id: 'PRJ-4002',
      account_id: 'ACC-004',
      title: 'Wadah Meal Prep Anti Bocor',
      topic_tag: 'Meal Prep',
      scheduled_at: iso(now + 1 * DAY),
      status: 'APPROVED',
      thread_nodes_json: nodes([['Meal prep seminggu cuma 2 jam. Kuncinya di wadah yang tepat 👇', [img('prep1')]]]),
    }),
  ];

  // Insights: per-day rows for every published project.
  const insights = [];
  for (const p of projects.filter((x) => x.status === 'PUBLISHED')) {
    const acc = accounts.find((a) => a.account_id === p.account_id);
    const tz = acc.timezone;
    const pubKey = dateKeyInZone(new Date(p.published_at), tz);
    const today = todayKeyInZone(tz);
    const base = 2500 + Math.floor(r() * 9000);
    for (let d = 0; d < 30; d++) {
      const key = shiftDateKey(pubKey, d);
      if (key > today) break;
      const decay = Math.exp(-d / 3.2);
      const views = Math.round(base * decay + r() * 220 + 40);
      const likes = Math.round(views * (0.035 + r() * 0.03));
      insights.push({
        date: key,
        account_id: p.account_id,
        project_id: p.project_id,
        media_id: p.root_post_id,
        views,
        likes,
        replies: Math.round(likes * (0.12 + r() * 0.1)),
        reposts: Math.round(likes * (0.05 + r() * 0.06)),
        quotes: Math.round(likes * (0.01 + r() * 0.02)),
        shares: Math.round(likes * (0.06 + r() * 0.08)),
      });
    }
  }

  return { accounts, projects, insights };
}
