/**
 * 家庭麻将预约系统 - 后端服务（零依赖，使用 Node 内置 http 模块）
 *
 * 运行： node server.js   （默认端口 3000，可用 PORT 环境变量覆盖）
 * 管理密码： 默认 dyh168168，可用 ADMIN_KEY 环境变量覆盖
 *
 * 预约模型（座位级）：
 *   每张桌子有 4 个座位：上(up) / 右(right) / 下(down) / 左(left)
 *   同一天 + 同一时段 + 同一桌 + 同一座位 只能被一个人预约
 *   每桌最多 4 人（4 个座位），两人桌合计最多 8 人
 *   一人可在同一桌同一时段预约多个座位（positions 数组）
 *
 * 管理员微信提醒（可选，见 notifyAdmin）：
 *   配置 SERVERCHAN_KEY 或 PUSHPLUS_TOKEN 后，
 *   有用户预约/取消、管理员代约/取消时，会推送消息到管理员微信。
 *   未配置则静默跳过，不影响主流程。
 *
 * 数据持久化在 data.json（自动创建）。
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_FILE = path.join(ROOT, 'data.json');
const ADMIN_KEY = process.env.ADMIN_KEY || 'dyh168168';

// ---------- 静态配置 ----------
const SLOTS = [
  { key: 'afternoon', name: '下午场', time: '13:00-17:00' },
  { key: 'evening', name: '晚上场', time: '19:30-23:30' },
];
const TABLES = [
  { key: 'A', name: '麻将桌A', capacity: 4 },
  { key: 'B', name: '麻将桌B', capacity: 4 },
];
const SEATS = [
  { key: 'up', name: '上' },
  { key: 'right', name: '右' },
  { key: 'down', name: '下' },
  { key: 'left', name: '左' },
];
const SEAT_KEYS = SEATS.map(s => s.key);
function slotOf(key) { return SLOTS.find(s => s.key === key); }
function tableOf(key) { return TABLES.find(t => t.key === key); }

// ---------- 数据层 ----------
function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!Array.isArray(d.bookings)) d.bookings = [];
    if (!Array.isArray(d.availableDates)) d.availableDates = [];
    return d;
  } catch (e) {
    return { bookings: [], availableDates: [] };
  }
}
function save(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// ---------- 时间工具 ----------
function ymd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function getDates() {
  const now = new Date();
  const today = ymd(now);
  const t2 = new Date(now.getTime() + 86400000);
  const tomorrow = ymd(t2);
  return { today, tomorrow };
}
// 星期几（中文）：输入 YYYY-MM-DD，按本地时区计算
function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][w];
}
// 判断日期是否已过（早于今天当天）
function isPastDate(dateStr) {
  return dateStr < ymd(new Date());
}
function label(d) {
  const parts = d.split('-');
  return `${parseInt(parts[1], 10)}月${parseInt(parts[2], 10)}日`;
}

// ---------- 座位占用工具 ----------
// 返回某桌某时段已被占用的座位 map: { 座位key: {nickname, bookingId} }
function occupiedMap(data, date, slot, table) {
  const map = {};
  data.bookings
    .filter(b => b.status !== 'cancelled' && b.date === date && b.slot === slot && b.table === table)
    .forEach(b => (b.positions || []).forEach(p => { map[p] = { nickname: b.nickname, bookingId: b.id }; }));
  return map;
}
// 返回某桌某时段空闲座位数组
function freePositions(data, date, slot, table) {
  const occ = occupiedMap(data, date, slot, table);
  return SEAT_KEYS.filter(p => !occ[p]);
}

// ---------- HTTP 辅助 ----------
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { resolve({}); }
    });
  });
}

const MIME = {
  '.html': 'text/html', '.js': 'application/javascript',
  '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.url': 'application/octet-stream',
};
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const file = path.join(PUBLIC, safe);
  if (!file.startsWith(PUBLIC)) { send(res, 403, { error: 'forbidden' }); return; }
  fs.readFile(file, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': `${MIME[ext] || 'application/octet-stream'}; charset=utf-8` });
    res.end(content);
  });
}

// ---------- 微信提醒（管理员通知） ----------
// 通过 Server酱(ServerChan) 或 PushPlus 把预约/取消事件推送到管理员微信。
// 未配置任何 key 时静默跳过，不影响主流程。
const SERVERCHAN_KEY = process.env.SERVERCHAN_KEY || '';
const PUSHPLUS_TOKEN = process.env.PUSHPLUS_TOKEN || '';

function bookingText(b) {
  const slot = slotOf(b.slot);
  const table = tableOf(b.table);
  const pos = (b.positions || []).map(p => (SEATS.find(s => s.key === p) || {}).name).join('、');
  return `${b.nickname} · ${label(b.date)} ${slot ? slot.name : ''} ${table ? table.name : ''} 座位:${pos || '—'}`;
}

function notifyAdmin(title, content) {
  if (!SERVERCHAN_KEY && !PUSHPLUS_TOKEN) {
    console.log('[wx] 未配置微信推送 key，跳过通知');
    return;
  }
  // 两个渠道相互独立：都配置则都推送，方便「换人」与「多人接收」灵活组合
  if (SERVERCHAN_KEY) {
    // Server酱（新版 sctapi）：GET https://sctapi.ftqq.com/{key}.send?title=&desp=
    // 注意：免费版一个 SendKey 仅绑定扫码的那一个人的微信
    const q = `title=${encodeURIComponent(title)}&desp=${encodeURIComponent(content)}`;
    const req = https.request({
      hostname: 'sctapi.ftqq.com',
      path: `/${SERVERCHAN_KEY}.send?${q}`,
      method: 'GET',
    }, r => r.resume());
    req.on('error', e => console.log('[wx] ServerChan error:', e.message));
    req.end();
  }
  if (PUSHPLUS_TOKEN) {
    // PushPlus：POST https://www.pushplus.plus/send
    // 既支持一对一 token，也支持「一对多」群组 token（多人扫码关注该群组即可同时收到）
    const payload = JSON.stringify({ token: PUSHPLUS_TOKEN, title, content, template: 'txt' });
    const req = https.request({
      hostname: 'www.pushplus.plus',
      path: '/send',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, r => r.resume());
    req.on('error', e => console.log('[wx] PushPlus error:', e.message));
    req.write(payload);
    req.end();
  }
}

// 校验座位数组是否合法且空闲，返回 {ok, error, positions}
function validatePositions(data, date, slot, table, positions) {
  if (!Array.isArray(positions) || positions.length < 1 || positions.length > 4) {
    return { ok: false, error: '每次需选择 1-4 个座位' };
  }
  const set = new Set(positions);
  if (set.size !== positions.length) return { ok: false, error: '座位不能重复选择' };
  for (const p of positions) {
    if (!SEAT_KEYS.includes(p)) return { ok: false, error: '座位无效' };
  }
  const occ = occupiedMap(data, date, slot, table);
  const conflict = positions.find(p => occ[p]);
  if (conflict) return { ok: false, error: `座位「${SEATS.find(s => s.key === conflict).name}」已被 ${occ[conflict].nickname} 预约`, bookedBy: occ[conflict].nickname };
  // 该桌已占用 + 本次选择 不能超过 4
  const used = Object.keys(occ).length;
  if (used + positions.length > 4) return { ok: false, error: '该桌剩余座位不足' };
  return { ok: true, positions };
}

// ---------- 业务处理 ----------
async function handleApi(req, res, pathname, query) {
  const dates = getDates();
  const data = load();

  // 状态查询：返回今天/明天日期、时段、桌子(含座位)、当前有效预约
  if (pathname === '/api/status' && req.method === 'GET') {
    const active = data.bookings
      .filter(b => b.status !== 'cancelled')
      .map(b => ({
        id: b.id, date: b.date, slot: b.slot, table: b.table,
        nickname: b.nickname, positions: b.positions || [], count: (b.positions || []).length,
      }));
    return send(res, 200, {
      today: dates.today,
      tomorrow: dates.tomorrow,
      todayLabel: label(dates.today),
      tomorrowLabel: label(dates.tomorrow),
      slots: SLOTS,
      tables: TABLES,
      seats: SEATS,
      bookings: active,
      availableDates: data.availableDates || [],
    });
  }

  // 创建预约（按座位）
  if (pathname === '/api/book' && req.method === 'POST') {
    const body = await readBody(req);
    const { userId, nickname, date, slot, table } = body;
    let positions = body.positions;
    if (!userId || !nickname || !date || !slot || !table) {
      return send(res, 400, { ok: false, error: '缺少必填字段' });
    }
    if (isPastDate(date)) return send(res, 400, { ok: false, error: '不能预约过去的日期' });
    const avail = data.availableDates || [];
    if (!avail.find(x => x.date === date)) return send(res, 400, { ok: false, error: '该日期暂不可预约，请联系管理员发布' });
    if (!slotOf(slot)) return send(res, 400, { ok: false, error: '时间段无效' });
    if (!tableOf(table)) return send(res, 400, { ok: false, error: '麻将桌无效' });
    const v = validatePositions(data, date, slot, table, positions);
    if (!v.ok) return send(res, v.bookedBy ? 409 : 400, { ok: false, error: v.error, bookedBy: v.bookedBy });
    const booking = {
      id: 'b' + Date.now() + Math.floor(Math.random() * 1000),
      date, slot, table,
      positions: v.positions,
      nickname: String(nickname).slice(0, 20),
      count: v.positions.length,
      userId: String(userId),
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    data.bookings.push(booking);
    save(data);
    notifyAdmin('🀄 麻将预约提醒', `有人提交了麻将预约\n\n${bookingText(booking)}`);
    return send(res, 200, { ok: true, booking });
  }

  // 取消预约（本人或管理员）
  if (pathname === '/api/cancel' && req.method === 'POST') {
    const body = await readBody(req);
    const { id, userId, key } = body;
    const b = data.bookings.find(x => x.id === id);
    if (!b) return send(res, 404, { ok: false, error: '预约不存在' });
    if (b.userId !== String(userId) && key !== ADMIN_KEY) {
      return send(res, 403, { ok: false, error: '无权取消该预约' });
    }
    b.status = 'cancelled';
    save(data);
    notifyAdmin('🀄 麻将预约取消', `「${b.nickname}」取消了预约\n\n${bookingText(b)}`);
    return send(res, 200, { ok: true });
  }

  // 我的预约
  if (pathname === '/api/my' && req.method === 'GET') {
    const userId = query.userId;
    const mine = data.bookings
      .filter(b => b.userId === userId && b.status !== 'cancelled')
      .map(b => ({ id: b.id, date: b.date, slot: b.slot, table: b.table, nickname: b.nickname, positions: b.positions || [], count: (b.positions || []).length }));
    return send(res, 200, { bookings: mine });
  }

  // 管理员接口
  if (pathname.startsWith('/api/admin/')) {
    if (req.method === 'GET') {
      if (query.key !== ADMIN_KEY) return send(res, 401, { ok: false, error: '管理员密码错误' });
      if (pathname === '/api/admin/bookings') {
        const list = data.bookings.slice().sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));
        const datesOut = Object.assign({}, dates, { available: data.availableDates || [] });
        return send(res, 200, { ok: true, bookings: list, slots: SLOTS, tables: TABLES, seats: SEATS, dates: datesOut });
      }
      return send(res, 404, { ok: false, error: '接口不存在' });
    }
    // POST 类
    const body = await readBody(req);
    if (body.key !== ADMIN_KEY) return send(res, 401, { ok: false, error: '管理员密码错误' });
    if (pathname === '/api/admin/publish') {
      const { date } = body;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return send(res, 400, { ok: false, error: '日期格式错误' });
      if (isPastDate(date)) return send(res, 400, { ok: false, error: '不能发布过去的日期' });
      const avail = data.availableDates || (data.availableDates = []);
      if (!avail.find(x => x.date === date)) avail.push({ date, weekday: weekdayOf(date) });
      avail.sort((a, b) => a.date.localeCompare(b.date));
      save(data);
      return send(res, 200, { ok: true, availableDates: avail });
    }
    if (pathname === '/api/admin/unpublish') {
      const { date } = body;
      const avail = data.availableDates || [];
      if (!avail.find(x => x.date === date)) return send(res, 400, { ok: false, error: '该日期未发布' });
      const hasActive = data.bookings.filter(b => b.status !== 'cancelled' && b.date === date).length;
      if (hasActive) return send(res, 400, { ok: false, error: `该日期已有 ${hasActive} 条有效预约，请先取消后再关闭` });
      data.availableDates = avail.filter(x => x.date !== date);
      save(data);
      return send(res, 200, { ok: true, availableDates: data.availableDates });
    }
    if (pathname === '/api/admin/add') {
      const { date, slot, table, nickname, positions, count } = body;
      if (!date || !slot || !table || !nickname) return send(res, 400, { ok: false, error: '缺少字段' });
      if (!slotOf(slot) || !tableOf(table)) return send(res, 400, { ok: false, error: '参数无效' });
      let pos = positions;
      if (!Array.isArray(pos) || pos.length === 0) {
        // 未指定座位：自动分配前 count 个空闲座位
        const n = parseInt(count, 10) || 1;
        const free = freePositions(data, date, slot, table);
        if (free.length < n) return send(res, 400, { ok: false, error: '该桌空闲座位不足' });
        pos = free.slice(0, n);
      }
      const v = validatePositions(data, date, slot, table, pos);
      if (!v.ok) return send(res, v.bookedBy ? 409 : 400, { ok: false, error: v.error });
      const booking = {
        id: 'b' + Date.now() + Math.floor(Math.random() * 1000),
        date, slot, table,
        positions: v.positions,
        nickname: String(nickname).slice(0, 20),
        count: v.positions.length,
        userId: 'admin', status: 'active',
        createdAt: new Date().toISOString(),
      };
      data.bookings.push(booking); save(data);
      notifyAdmin('🀄 管理员代约', `管理员手动添加了预约\n\n${bookingText(booking)}`);
      return send(res, 200, { ok: true, booking });
    }
    if (pathname === '/api/admin/delete') {
      const b = data.bookings.find(x => x.id === body.id);
      if (!b) return send(res, 404, { ok: false, error: '预约不存在' });
      b.status = 'cancelled'; save(data);
      notifyAdmin('🀄 预约已取消(管理员)', `管理员取消了预约\n\n${bookingText(b)}`);
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/admin/update') {
      const b = data.bookings.find(x => x.id === body.id);
      if (!b) return send(res, 404, { ok: false, error: '预约不存在' });
      if (body.nickname) b.nickname = String(body.nickname).slice(0, 20);
      if (body.count) b.count = parseInt(body.count, 10) || b.count;
      if (body.date) b.date = body.date;
      if (body.slot && slotOf(body.slot)) b.slot = body.slot;
      if (body.table && tableOf(body.table)) b.table = body.table;
      save(data);
      return send(res, 200, { ok: true, booking: b });
    }
    return send(res, 404, { ok: false, error: '接口不存在' });
  }

  return send(res, 404, { ok: false, error: '接口不存在' });
}

// ---------- 启动前初始化（兜底） ----------
// 若管理员尚未发布任何可约日期，则默认开启“今天/明天”，保证系统立即可用；
// 一旦管理员发布过任意日期，availableDates 非空，便完全由管理员掌控（可增删）。
function ensureDefaultDates(){
  const data = load();
  if(data.availableDates.length === 0){
    const { today, tomorrow } = getDates();
    data.availableDates = [
      { date: today, weekday: weekdayOf(today) },
      { date: tomorrow, weekday: weekdayOf(tomorrow) },
    ];
    save(data);
    console.log('[init] 未检测到已发布日期，已默认开启 今天/明天 可预约（管理员可在后台增删）');
  }
}

// ---------- 启动 ----------
const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname, parsed.query);
    } else {
      serveStatic(req, res, pathname);
    }
  } catch (e) {
    send(res, 500, { ok: false, error: '服务器错误: ' + e.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  ensureDefaultDates();
  console.log(`家庭麻将预约系统已启动: http://localhost:${PORT}`);
  console.log(`管理员后台: http://localhost:${PORT}/admin.html  (密码: ${ADMIN_KEY})`);
  if (SERVERCHAN_KEY || PUSHPLUS_TOKEN) {
    console.log(`微信提醒已启用: ${SERVERCHAN_KEY ? 'Server酱' : ''}${SERVERCHAN_KEY && PUSHPLUS_TOKEN ? ' + ' : ''}${PUSHPLUS_TOKEN ? 'PushPlus' : ''}`);
  } else {
    console.log('微信提醒未配置（设置 SERVERCHAN_KEY 或 PUSHPLUS_TOKEN 后启用）');
  }
});
