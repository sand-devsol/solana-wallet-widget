// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: wallet;

// Solana Wallet Widget: gains and losses of a Solana wallet, coin by coin.
// It only reads the PUBLIC address. It signs nothing, moves no funds and needs no API key.
// NEVER write your seed phrase or private key here.
//
// Widget parameter (optional): ADDRESS (or several, to add them up), 24h | buy, CURRENCY, value | movers
// Example: 7xKX...9fGh, 24h, EUR, movers

const SOL = "So11111111111111111111111111111111111111112";
const JUPITER = ["https://api.jup.ag", "https://lite-api.jup.ag"];
const RPC = "https://api.mainnet-beta.solana.com";
const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const SIGNS = { USD: "$", EUR: "€", GBP: "£", MXN: "MX$", BRL: "R$" };
const REFRESH_MINUTES = 15;
const MAX_MINTS = 200;   // how many different coins to ask prices for
const MAX_WALLETS = 5;   // each one adds about 2 seconds, and iOS gives widgets little time
const MIN_MOVER = 1;     // when sorting by movement, coins worth less than this (in USD) go after the rest

const COLORS = {
  ground: Color.dynamic(new Color("#FFFFFF"), new Color("#0F1720")),
  ink: Color.dynamic(new Color("#0F1720"), new Color("#F2F6FA")),
  gray: Color.dynamic(new Color("#5B6875"), new Color("#9DABB9")),
  up: Color.dynamic(new Color("#0B7A4B"), new Color("#4ADE9C")),
  down: Color.dynamic(new Color("#C22737"), new Color("#FF8F8F")),
};

const T = {
  buy: "Since purchase", day: "Last 24 h", total: "Total", more: n => "+" + n + " more", of: (a, b) => a + " of " + b + " coins", at: "at",
  noCost: "no purchase", noDay: "no data", noPrice: "no price", add: "Add your wallet", addHelp: "Open the script in Scriptable", bad: "Invalid address", badHelp: "Public addresses only, up to " + MAX_WALLETS,
  empty: "No coins with a price", failed: "No connection", failedHelp: "It will retry by itself",
  list: "Coin list", loading: "Loading…", updating: "Updating…",
  menu: "Solana wallet", noWallet: "No wallet set", wallet: "Change wallet", addWallet: "Add another wallet", period: "Period", order: "Order", byValue: "By value", byMove: "Biggest movers", currency: "Currency", small: "Preview small", medium: "Preview medium", large: "Preview large", close: "Close",
  askWallet: "Public address", askWalletHelp: "Paste the public address of your wallet.\n\nNever paste your seed phrase or private key: they are not needed, and anyone who has them can empty the wallet.",
  askCurrency: "Currency", askCurrencyHelp: "3-letter code: USD, EUR, MXN, GBP, BRL…", save: "Save", cancel: "Cancel", ok: "OK",
  tooMany: "You can add up to " + MAX_WALLETS + " wallets.", secret: "Nothing was saved", secretHelp: "That does not look like a public Solana address. If it was your seed phrase or private key, clear it from the clipboard.", badCurrency: "The code must have 3 letters.",
};
const LOCALE = "en-US";
// 12 or 24 hour clock, as in the device's region.
const HOUR_CYCLE = (() => {
  try { return new Intl.DateTimeFormat(Device.locale().split("@")[0].replace(/_/g, "-"), { hour: "numeric" }).resolvedOptions().hour12 ? "h12" : "h23"; } catch (e) { return "h12"; }
})();

// ---------- Settings and cache (stored only on the device) ----------
const files = FileManager.local();
const pathOf = name => files.joinPath(files.documentsDirectory(), name);
const SETTINGS_FILE = pathOf("solana-wallet-widget.json"), CACHE_FILE = pathOf("solana-wallet-widget-cache.json");
const readFile = (path, fallback) => { try { return files.fileExists(path) ? JSON.parse(files.readString(path)) : fallback; } catch (e) { return fallback; } };
const writeFile = (path, data) => files.writeString(path, JSON.stringify(data));

const isAddress = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const PERIODS = { "24h": "day", day: "day", buy: "buy" }, ORDERS = ["value", "movers"];
const wordsOf = text => String(text ?? "").split(/[\s,;|]+/).filter(Boolean);

// The widget parameter wins over the saved settings, so each widget can have its own wallets.
// "wallet" holds one address, or several separated by commas.
function readOptions(parameter) {
  const saved = readFile(SETTINGS_FILE, {}), options = { wallet: saved.wallet ?? "", period: saved.period ?? "buy", currency: saved.currency ?? "USD", order: saved.order ?? "value", bad: false }, wallets = new Set();
  for (const word of wordsOf(parameter)) {
    if (isAddress(word)) wallets.add(word);
    else if (ORDERS.includes(word.toLowerCase())) options.order = word.toLowerCase();
    else if (PERIODS[word.toLowerCase()]) options.period = PERIODS[word.toLowerCase()];
    else if (/^[a-z]{3}$/i.test(word)) options.currency = word.toUpperCase();
    else options.bad = true;
  }
  if (wallets.size) options.wallet = [...wallets].join(",");
  if (wallets.size > MAX_WALLETS) options.bad = true;
  return options;
}

// ---------- Data ----------
const wait = ms => new Promise(resolve => Timer.schedule(ms, false, () => resolve(undefined)));

// Tries each address in order. If a service is busy (429) or fails, it waits and goes on with the next one.
async function getJSON(name, urls, body) {
  let problem = "";
  for (let i = 0; i < urls.length; i++) {
    if (i) await wait(2000);
    try {
      const request = new Request(urls[i]);
      request.timeoutInterval = 10;
      if (body) { request.method = "POST"; request.headers = { "Content-Type": "application/json" }; request.body = JSON.stringify(body); }
      const data = await request.loadJSON(), status = request.response.statusCode;
      if (status === 200) return data;
      problem = "HTTP " + status;
    } catch (e) { problem = String(e.message ?? e); }
  }
  throw new Error(name + ": " + problem);
}
const optional = promise => promise.catch(e => { console.warn(String(e.message ?? e)); return null; });

// Amount of each coin: { mint: amount }. NFTs (1 unit with no decimals) are left out.
async function getBalances(wallet) {
  const amounts = {}, add = (mint, n) => { if (n > 0) amounts[mint] = (amounts[mint] ?? 0) + n; };
  try {
    const held = await getJSON("balances", JUPITER.map(host => host + "/ultra/v1/balances/" + wallet));
    if (typeof held?.SOL?.uiAmount !== "number") throw new Error("balances: unexpected reply");
    for (const [mint, b] of Object.entries(held)) if (!(b.amount === "1" && b.uiAmount === 1)) add(mint === "SOL" ? SOL : mint, b.uiAmount);
  } catch (e) {
    console.warn(String(e.message));   // backup: Solana's public node
    for (const mint of Object.keys(amounts)) delete amounts[mint];
    const ask = async (method, params) => { const r = await getJSON(method, [RPC, RPC], { jsonrpc: "2.0", id: 1, method, params }); if (!r.result) throw new Error(method + ": no result"); return r.result.value; };
    add(SOL, await ask("getBalance", [wallet]) / 1e9);
    for (const programId of TOKEN_PROGRAMS) for (const account of await ask("getTokenAccountsByOwner", [wallet, { programId }, { encoding: "jsonParsed" }])) {
      const { mint, tokenAmount } = account.account.data.parsed.info;
      if (!(tokenAmount.amount === "1" && tokenAmount.decimals === 0)) add(mint, Number(tokenAmount.uiAmountString));
    }
  }
  return amounts;
}

async function getAllBalances(wallets) {
  const total = {};
  for (let i = 0; i < wallets.length; i++) {
    if (i) await wait(2000);
    for (const [mint, amount] of Object.entries(await getBalances(wallets[i]))) total[mint] = (total[mint] ?? 0) + amount;
  }
  return total;
}

async function getPrices(mints) {
  const prices = {};
  for (let i = 0; i < mints.length; i += 50) {
    if (i) await wait(2000);   // without a key, Jupiter takes one request every 2 seconds
    const path = "/price/v3?ids=" + mints.slice(i, i + 50).join(",");
    Object.assign(prices, await getJSON("prices", [...JUPITER, JUPITER[0]].map(host => host + path)));
  }
  return prices;
}

async function getSymbols(mints) {
  const symbols = {};
  for (let i = 0; i < mints.length; i += 30) {
    const pairs = await optional(getJSON("symbols", ["https://api.dexscreener.com/tokens/v1/solana/" + mints.slice(i, i + 30).join(",")]));
    for (const pair of Array.isArray(pairs) ? pairs : []) for (const token of [pair.baseToken, pair.quoteToken]) if (token?.symbol && mints.includes(token.address)) symbols[token.address] = token.symbol.slice(0, 12);
  }
  const unnamed = mints.filter(mint => !symbols[mint]);   // Jupiter knows the coins that DexScreener does not
  for (let i = 0; i < unnamed.length; i += 100) {
    await wait(2000);
    const tokens = await optional(getJSON("names", JUPITER.map(host => host + "/tokens/v2/search?query=" + unnamed.slice(i, i + 100).join(","))));
    for (const token of Array.isArray(tokens) ? tokens : []) if (token?.symbol && unnamed.includes(token.id)) symbols[token.id] = token.symbol.slice(0, 12);
  }
  return symbols;
}

async function getRate(currency) {
  if (currency === "USD") return 1;
  const reply = await getJSON("currency", ["https://api.frankfurter.dev/v1/latest?base=USD&symbols=" + currency]);
  if (!(reply.rates?.[currency] > 0)) throw new Error("currency: no rate");
  return reply.rates[currency];
}

// How much of each coin was purchased and its average cost, adding up all the wallets: { mint: { size, averageCost } }.
// This Jupiter service is undocumented: if it fails for any wallet, the widget shows the last 24 hours.
async function getCosts(wallets) {
  const costs = {}, replies = await Promise.all(wallets.map(wallet => getJSON("costs", ["https://datapi.jup.ag/v1/pnl?addresses=" + wallet])));
  replies.forEach((reply, i) => {
    for (const [mint, { pnl }] of Object.entries(reply?.[wallets[i]] ?? {})) {
      if (!(pnl?.averageCost > 0 && pnl.size > 0)) continue;
      const { size, averageCost } = costs[mint] ?? { size: 0, averageCost: 0 }, all = size + pnl.size;
      costs[mint] = { size: all, averageCost: (size * averageCost + pnl.size * pnl.averageCost) / all };
    }
  });
  return costs;
}

async function download(wallet, currency, old) {
  const wallets = wallet.split(",");
  const [amounts, costs, rate] = await Promise.all([getAllBalances(wallets), optional(getCosts(wallets)), optional(getRate(currency))]);
  const known = mint => (mint === SOL ? 2 : costs?.[mint] ? 1 : 0);
  const mints = Object.keys(amounts).sort((a, b) => known(b) - known(a)).slice(0, MAX_MINTS);
  const prices = mints.length ? await getPrices(mints) : {}, value = mint => amounts[mint] * (prices[mint]?.usdPrice ?? 0);
  // Every coin with a price is listed, however small. Without a price, only the ones that were purchased: the rest is mostly spam.
  const listed = mints.filter(mint => value(mint) > 0 || costs?.[mint]).sort((a, b) => value(b) - value(a));
  const symbols = { ...old?.symbols, [SOL]: "SOL" };
  Object.assign(symbols, await getSymbols(listed.filter(mint => !symbols[mint])));
  const coins = listed.map(mint => {
    if (!(value(mint) > 0)) return { mint, symbol: symbols[mint] ?? mint.slice(0, 4) + "…", amount: amounts[mint], price: null, change: null, cost: null, bought: 0 };
    const change = prices[mint].priceChange24h, { averageCost: cost, size } = costs?.[mint] ?? {};
    const bought = size ? Math.min(size, amounts[mint]) : 0;   // coins received by transfer have no purchase price
    return { mint, symbol: symbols[mint] ?? mint.slice(0, 4) + "…", amount: amounts[mint], price: prices[mint].usdPrice, change: change > -100 ? change : null, cost: bought ? cost : null, bought };
  });
  const rates = { ...old?.rates, USD: 1, ...(rate ? { [currency]: rate } : {}) };
  return { at: Date.now(), coins, rates, symbols: Object.fromEntries(listed.filter(mint => symbols[mint]).map(mint => [mint, symbols[mint]])) };
}

// If the network fails, the last good data is shown, with its time.
async function getData({ wallet, currency }) {
  const cache = readFile(CACHE_FILE, {});
  try {
    const data = await download(wallet, currency, cache[wallet]);
    const others = Object.entries(cache).filter(([key]) => key !== wallet).sort((a, b) => b[1].at - a[1].at).slice(0, 4);
    writeFile(CACHE_FILE, Object.fromEntries([[wallet, data], ...others]));
    return data;
  } catch (e) {
    console.error(String(e.message ?? e));
    return cache[wallet] ? { ...cache[wallet], stale: true } : null;
  }
}

// Link that opens the coin list with the same options as the widget.
function listLink({ wallet, period, currency, order }) {
  const url = URLScheme.forRunningScript();
  return url + (url.includes("?") ? "&" : "?") + "coins=" + [wallet, period, currency, order].join(",");
}
const pageOf = c => "https://dexscreener.com/solana/" + c.mint;

// ---------- Maths ----------
const sum = (list, f) => list.reduce((total, item) => total + f(item), 0);

function summarize(data, options) {
  const { period, currency } = options, movers = options.order === "movers";
  const buy = period === "buy" && data.coins.some(c => c.cost != null), rate = data.rates[currency];
  const coins = data.coins.map(c => {
    const value = c.amount * (c.price ?? 0), now = buy ? c.bought * c.price : value;
    const before = buy ? (c.cost == null ? null : c.bought * c.cost) : c.change == null ? null : value / (1 + c.change / 100);
    return { ...c, value, before, gain: before == null ? null : now - before, percent: before > 0 ? (now / before - 1) * 100 : null };
  });
  if (movers) {   // biggest rises and falls first, then the coins worth very little both now and a day ago, then the ones with no percent
    const group = c => (c.percent == null ? 2 : Math.max(c.value, c.change == null ? 0 : c.value / (1 + c.change / 100)) < MIN_MOVER ? 1 : 0);
    coins.sort((a, b) => group(a) - group(b) || Math.abs(b.percent ?? 0) - Math.abs(a.percent ?? 0));
  }
  const known = coins.filter(c => c.gain != null), before = sum(known, c => c.before), gain = sum(known, c => c.gain);
  return { buy, movers, coins, known: known.length, gain, percent: before > 0 ? gain / before * 100 : 0, total: sum(coins, c => c.value), at: data.at, stale: !!data.stale, rate: rate ?? 1, currency: rate ? currency : "USD", link: listLink(options) };
}

const number = (v, options) => new Intl.NumberFormat(LOCALE, options).format(v);
const fixed = (v, digits) => number(v, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const compact = v => (v >= 1e9 ? fixed(v / 1e9, 1) + "B" : v >= 1e6 ? fixed(v / 1e6, 1) + "M" : v >= 1e4 ? fixed(v / 1e3, 1) + "K" : null);
const withSign = (text, currency) => (currency === "EUR" ? text + " €" : (SIGNS[currency] ?? currency + " ") + text);
const signOf = (v, zero) => (Math.abs(v) < zero ? "" : v < 0 ? "−" : "+");

const money = (usd, s) => { const v = usd * s.rate; return v > 0 && v < 0.01 ? "<" + withSign("0.01", s.currency) : withSign(compact(v) ?? fixed(v, v >= 1000 ? 0 : 2), s.currency); };
const price = (usd, s) => { const v = usd * s.rate; return withSign(v >= 0.995 ? compact(v) ?? fixed(v, 2) : number(v, { maximumSignificantDigits: 3, maximumFractionDigits: 12 }), s.currency); };
const gainText = (usd, s) => { const v = usd * s.rate, a = Math.abs(v); return signOf(v, 0.005) + withSign(compact(a) ?? fixed(a, a >= 100 ? 0 : 2), s.currency); };
const percentText = p => { const a = Math.abs(p); return signOf(p, 0.005) + (compact(a) ?? fixed(a, a >= 100 ? 0 : a >= 10 ? 1 : 2)) + "%"; };
const amountText = n => compact(n) ?? number(n, n >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 });
const holdingText = (c, s) => amountText(c.amount) + (c.price == null ? "" : " " + T.at + " " + price(c.price, s));
const valueText = (c, s) => (c.price == null ? "–" : money(c.value, s));
const missingText = (c, s) => (c.price == null ? T.noPrice : s.buy ? T.noCost : T.noDay);
const toneOf = (v, zero = 0.005) => (v == null || Math.abs(v) < zero ? COLORS.gray : v < 0 ? COLORS.down : COLORS.up);
const timeText = at => new Date(at).toLocaleString(LOCALE, Date.now() - at > 864e5 ? { day: "numeric", month: "short" } : { hour: HOUR_CYCLE === "h12" ? "numeric" : "2-digit", minute: "2-digit", hourCycle: HOUR_CYCLE });

// ---------- Drawing ----------
function write(parent, text, font, color, scale = 0.7) {
  const t = parent.addText(text);
  t.font = font; t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = scale;
  return t;
}
const regular = size => Font.regularSystemFont(size), semibold = size => Font.semiboldSystemFont(size), bold = size => Font.boldSystemFont(size);
const column = (parent, spacing = 2) => { const s = parent.addStack(); s.layoutVertically(); s.spacing = spacing; return s; };
const line = (parent, spacing = 6) => { const s = parent.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.spacing = spacing; return s; };
// Right-aligned text in a column of fixed width, so that the numbers line up.
function cell(parent, width, text, font, color) {
  const box = line(parent, 0);
  box.size = new Size(width, 0);
  box.addSpacer();
  write(box, text, font, color, 0.6);
}

function hero(parent, s, size) {
  write(parent, s.buy ? T.buy : T.day, regular(12), COLORS.gray);
  write(parent, gainText(s.gain, s), bold(size), toneOf(s.gain), 0.5);
  const row = line(parent);
  write(row, percentText(s.percent), semibold(14), toneOf(s.percent));
  return row;
}
const updated = s => (s.stale ? "⚠︎ " : "") + timeText(s.at);

function drawSmall(w, s) {
  hero(w, s, 26);
  w.addSpacer();
  const rated = s.coins.filter(c => c.percent != null), top = (s.movers ? rated : rated.sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))).slice(0, 2);
  for (const c of top) {
    const row = line(w);
    write(row, c.symbol, semibold(12), COLORS.ink);
    row.addSpacer();
    write(row, percentText(c.percent), semibold(12), toneOf(c.percent));
    w.addSpacer(3);
  }
  const foot = line(w);
  write(foot, T.total, regular(12), COLORS.gray);
  foot.addSpacer();
  write(foot, (s.stale ? "⚠︎ " : "") + money(s.total, s), regular(12), COLORS.gray);
}

function drawMedium(w, s) {
  const body = w.addStack();
  body.layoutHorizontally();
  const left = column(body);
  left.size = new Size(118, 0);
  hero(left, s, 26).addSpacer();   // the spacer fills the column: without it, iOS would center it
  left.addSpacer();
  write(left, T.total + " " + money(s.total, s), semibold(12), COLORS.ink);
  write(left, (s.known < s.coins.length ? T.of(s.known, s.coins.length) + " · " : "") + updated(s), regular(11), COLORS.gray);
  body.addSpacer(14);
  const right = column(body, 0), rows = s.coins.length > 5 ? 4 : 5;
  s.coins.slice(0, rows).forEach((c, i) => {
    if (i) right.addSpacer(7);
    const row = line(right);
    row.url = pageOf(c);
    write(row, c.symbol, semibold(13), COLORS.ink);
    row.addSpacer();
    write(row, c.price == null ? T.noPrice : money(c.value, s), regular(13), COLORS.gray);
    cell(row, 62, c.percent == null ? "–" : percentText(c.percent), semibold(13), toneOf(c.percent));
  });
  if (s.coins.length > rows) { right.addSpacer(7); drawRest(right, s, rows, 13); }
  right.addSpacer();
}

function drawRest(parent, s, shown, size) {
  const rest = s.coins.slice(shown), row = line(parent);
  row.url = s.link;
  write(row, T.more(rest.length), regular(size), COLORS.gray);
  row.addSpacer();
  write(row, money(sum(rest, c => c.value), s), regular(size), COLORS.gray);
}

function drawRows(parent, s, coins, gap) {
  coins.forEach((c, i) => {
    if (i) parent.addSpacer(gap);
    const row = line(parent, 8);
    row.url = pageOf(c);
    const left = column(row);
    write(left, c.symbol, semibold(15), COLORS.ink);
    write(left, holdingText(c, s), regular(12), COLORS.gray);
    row.addSpacer();
    const right = column(row), top = line(right, 0), bottom = line(right, 6);
    top.addSpacer(); bottom.addSpacer();
    write(top, valueText(c, s), semibold(15), COLORS.ink);
    if (c.percent == null) write(bottom, missingText(c, s), regular(12), COLORS.gray);
    else { write(bottom, gainText(c.gain, s), semibold(12), toneOf(c.gain)); write(bottom, percentText(c.percent), semibold(12), toneOf(c.percent)); }
  });
}

function drawLarge(w, s, columns = 1) {
  const head = w.addStack();
  head.layoutHorizontally();
  const left = column(head), row = hero(left, s, 34);
  if (s.known < s.coins.length) write(row, T.of(s.known, s.coins.length), regular(12), COLORS.gray);
  head.addSpacer();
  const right = column(head), a = line(right, 0), b = line(right, 0), c = line(right, 0);
  a.addSpacer(); write(a, T.total, regular(12), COLORS.gray);
  b.addSpacer(); write(b, money(s.total, s), semibold(17), COLORS.ink);
  c.addSpacer(); write(c, updated(s), regular(11), COLORS.gray);
  w.addSpacer(12);
  const screen = Device.screenSize().height, fit = columns > 1 || screen < 736 ? 4 : 5, gap = columns > 1 || screen > 890 ? 10 : 7;
  const shown = Math.min(s.coins.length, fit * columns), per = Math.ceil(shown / columns);
  if (columns === 1) drawRows(w, s, s.coins.slice(0, shown), gap);
  else {
    const body = w.addStack();
    body.layoutHorizontally(); body.topAlignContent();
    for (let i = 0; i < columns; i++) { if (i) body.addSpacer(28); drawRows(column(body, 0), s, s.coins.slice(i * per, Math.min(shown, (i + 1) * per)), gap); }
  }
  if (s.coins.length > shown) { w.addSpacer(10); drawRest(w, s, shown, 12); }
  w.addSpacer();
}

function drawMessage(w, title, help) {
  w.addSpacer();
  const t = write(w, title, bold(17), COLORS.ink); t.lineLimit = 2;
  w.addSpacer(4);
  const h = write(w, help, regular(12), COLORS.gray); h.lineLimit = 3;
  w.addSpacer();
}

// Lock Screen: iOS sets the color there, so the sign says whether it is up or down.
function drawLockScreen(w, family, s, title) {
  const white = Color.white();
  if (family === "accessoryInline") { w.addText(s ? "SOL Wallet " + gainText(s.gain, s) : title); return; }
  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true;
    const arrow = line(w, 0), value = line(w, 0);
    arrow.addSpacer();
    const icon = arrow.addImage(SFSymbol.named(!s ? "wallet.pass" : s.gain < 0 ? "arrow.down.right" : "arrow.up.right").image);
    icon.imageSize = new Size(16, 16); icon.tintColor = white;
    arrow.addSpacer(); value.addSpacer();
    write(value, s ? percentText(s.percent).replace(/^[+−]/, "") : "SOL", semibold(13), white, 0.5);
    value.addSpacer();
    return;
  }
  write(w, s ? (s.buy ? T.buy : T.day) : T.menu, semibold(13), white);
  write(w, s ? gainText(s.gain, s) + "  " + percentText(s.percent) : title, bold(15), white, 0.6);
  if (s) write(w, T.total + " " + money(s.total, s), regular(13), white);
}

async function createWidget(options, family) {
  const w = new ListWidget(), lock = family.startsWith("accessory");
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);
  if (!lock) { w.backgroundColor = COLORS.ground; const p = family === "small" ? 14 : 16; w.setPadding(p, p, p, p); }
  const ready = !options.bad && options.wallet !== "", data = ready ? await getData(options) : null;
  const [title, help] = options.bad ? [T.bad, T.badHelp] : !options.wallet ? [T.add, T.addHelp] : !data ? [T.failed, T.failedHelp] : [T.empty, timeText(data.at)];
  const s = data?.coins.length ? summarize(data, options) : null;
  if (lock) drawLockScreen(w, family, s, title);
  else if (!s) drawMessage(w, title, help);
  else if (family === "small") drawSmall(w, s);
  else if (family === "medium") drawMedium(w, s);
  else drawLarge(w, s, family === "extraLarge" ? 2 : 1);
  return w;
}

// ---------- Coin list inside the app ----------
function fillList(table, data, options, updating) {
  const add = (left, right, tone, height, sizes) => {
    const row = new UITableRow(), a = row.addText(...left);
    row.height = height; row.dismissOnSelect = false;
    a.widthWeight = 55; a.titleFont = semibold(sizes[0]); a.subtitleFont = regular(sizes[1]); a.titleColor = COLORS.ink; a.subtitleColor = COLORS.gray;
    if (right) {
      const b = row.addText(...right);
      b.widthWeight = 45; b.titleFont = semibold(sizes[0]); b.subtitleFont = regular(sizes[1]); b.titleColor = COLORS.ink; b.subtitleColor = tone; b.rightAligned();
    }
    table.addRow(row);
    return { row, title: a };
  };
  table.removeAllRows();
  if (!data?.coins.length) { add(updating ? [T.loading] : data ? [T.empty, timeText(data.at)] : [T.failed, T.failedHelp], null, null, 64, [17, 12]); return; }
  const s = summarize(data, options);
  const head = add([gainText(s.gain, s) + "  " + percentText(s.percent), (s.buy ? T.buy : T.day) + " · " + T.of(s.known, s.coins.length)], [money(s.total, s), updating ? T.updating : T.total + " · " + updated(s)], COLORS.gray, 68, [19, 12]);
  head.title.titleColor = toneOf(s.gain);
  for (const c of s.coins) {
    const missing = c.percent == null, change = missing ? missingText(c, s) : gainText(c.gain, s) + "  " + percentText(c.percent);
    add([c.symbol, holdingText(c, s)], [valueText(c, s), change], missing ? COLORS.gray : toneOf(c.percent), 54, [16, 13]).row.onSelect = () => { Safari.openInApp(pageOf(c), false); };
  }
}

// It opens at once with the last saved data and updates it while it is on screen.
async function openList(options) {
  const table = new UITable();
  let open = true;
  table.showSeparators = true;
  fillList(table, readFile(CACHE_FILE, {})[options.wallet], options, true);
  const closed = table.present(false).then(() => { open = false; });
  getData(options).then(data => { if (open) { fillList(table, data, options, false); table.reload(); } }).catch(e => console.error(String(e.message ?? e)));
  await closed;
}

// ---------- Menu inside the app ----------
async function notify(title, message) {
  const a = new Alert(); a.title = title; a.message = message; a.addAction(T.ok); await a.present();
}
async function ask(title, message, placeholder, text) {
  const a = new Alert(); a.title = title; a.message = message; a.addTextField(placeholder, text); a.addAction(T.save); a.addCancelAction(T.cancel);
  return (await a.present()) === 0 ? a.textFieldValue(0).trim() : null;
}
// Replaces the saved wallets, or adds to the ones it receives.
async function askWallet(current = "") {
  const text = await ask(current ? T.addWallet : T.askWallet, T.askWalletHelp, "7xKX…9fGh", "");
  if (text === null) return false;
  const added = wordsOf(text), wallets = [...new Set([...wordsOf(current), ...added])];
  if (!added.length || !added.every(isAddress)) { await notify(T.secret, T.secretHelp); return false; }
  if (wallets.length > MAX_WALLETS) { await notify(T.secret, T.tooMany); return false; }
  writeFile(SETTINGS_FILE, { ...readFile(SETTINGS_FILE, {}), wallet: wallets.join(",") });
  return true;
}
async function openMenu() {
  if (!readOptions("").wallet && !(await askWallet())) return;
  while (true) {
    const o = readOptions(""), a = new Alert(), actions = [];
    const add = (title, run) => { a.addAction(title); actions.push(run); };
    const preview = (title, family, show) => add(title, async () => { const w = await createWidget(o, family); await w[show](); });
    a.title = T.menu;
    a.message = wordsOf(o.wallet).map(w => w.slice(0, 4) + "…" + w.slice(-4)).join(" + ") || T.noWallet;
    add(T.list, () => openList(o));
    preview(T.small, "small", "presentSmall");
    preview(T.medium, "medium", "presentMedium");
    preview(T.large, "large", "presentLarge");
    add(T.period + ": " + (o.period === "buy" ? T.buy : T.day), async () => writeFile(SETTINGS_FILE, { ...readFile(SETTINGS_FILE, {}), period: o.period === "buy" ? "day" : "buy" }));
    add(T.order + ": " + (o.order === "movers" ? T.byMove : T.byValue), async () => writeFile(SETTINGS_FILE, { ...readFile(SETTINGS_FILE, {}), order: o.order === "movers" ? "value" : "movers" }));
    add(T.currency + ": " + o.currency, async () => {
      const code = (await ask(T.askCurrency, T.askCurrencyHelp, "USD", o.currency))?.toUpperCase();
      if (code == null) return;
      if (!/^[A-Z]{3}$/.test(code)) return notify(T.currency, T.badCurrency);
      writeFile(SETTINGS_FILE, { ...readFile(SETTINGS_FILE, {}), currency: code });
    });
    if (o.wallet && wordsOf(o.wallet).length < MAX_WALLETS) add(T.addWallet, () => askWallet(o.wallet));
    add(T.wallet, () => askWallet());
    a.addCancelAction(T.close);
    const choice = await a.presentSheet();
    if (choice < 0) return;
    await actions[choice]();
  }
}

const linked = args.queryParameters?.coins ? readOptions(args.queryParameters.coins) : null;   // opened from "+N more" in a widget
if (config.runsInWidget) Script.setWidget(await createWidget(readOptions(args.widgetParameter), config.widgetFamily ?? "small"));
else if (linked?.wallet && !linked.bad) await openList(linked);
else await openMenu();
Script.complete();
