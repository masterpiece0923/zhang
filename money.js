/* 「帳」的錢怎麼算：純計算，不碰畫面和網路，手機和 node 測試都能用
 * 「一窗」的 Money.java 照同一套規則算（兩邊跑同一份 tests/money.cases.json），這裡改了那邊也要改
 *
 * 錢分成兩邊：cash 現金、bank 帳戶
 * 「💰 記帳」事件裡每行一筆消費：[餐飲] 午餐 NT$85（現金，手動記帳）
 *   標「現金」的扣現金；其他（非現金、刷卡…，還有 v12 以前沒標的）都扣帳戶
 * 「💵 收支紀錄」事件裡每行一筆，# 後面是編號（記下的時間）：
 *   [資金] 薪水 NT$5,000（帳戶，#1733812345678）  加到哪邊；v13 以前沒寫，備註有「現金」算現金，其他算帳戶
 *   [領錢] ATM NT$1,000（#…）                     帳戶換成現金
 *   [存錢] 郵局 NT$1,000（#…）                    現金換成帳戶
 *   [校正] 現金 NT$1,200（當天 -198，#…）          數過的實際金額，從這裡重新開始算；
 *                                                 「當天」是校正時那天已經加減了多少，之後才不會再扣一次
 */
(function (root) {
  const START = "2026-12-01";                          // 從這天開始記帳
  const LINE = /^[\[【]([^\]】]+)[\]】]\s*(.+?)\s*(?:NT\$|NTD|\$)?\s*([\d,]+(?:\.\d+)?)\s*元?\s*(?:[（(]([^）)]*)[）)])?\s*$/;
  const PAY = /^(現金|非現金|刷卡|信用卡|轉帳|悠遊卡|行動支付)$/;
  const NAMES = { cash: "現金", bank: "帳戶" };
  const WORDS = { in: "資金", cash: "領錢", save: "存錢", fix: "校正" };
  const TYPES = { 資金: "in", 領錢: "cash", 存錢: "save", 校正: "fix" };

  const nt = n => "NT$" + Math.round(n).toLocaleString("en-US");
  const amount = s => Math.round(Number(s.replace(/,/g, "")));
  const parts = s => (s || "").split(/[，,]/).map(x => x.trim()).filter(Boolean);

  /* ---------- 日曆的一行 → 一筆 ---------- */
  // 一筆消費；讀不懂回傳 null，金額是 0 的（例如「晚餐 NT$0（自己煮）」）照樣回傳，由呼叫的人略過
  function parseExpense(line) {
    const m = String(line).match(LINE); if (!m) return null;
    const list = parts(m[4]), payW = list.find(x => PAY.test(x)) || "";
    return { cat: m[1].trim(), desc: m[2].trim(), amt: amount(m[3]), payW,
      pay: payW === "現金" ? "現金" : payW ? "非現金" : "", src: list.filter(x => x !== payW).join("，") };
  }

  // 一筆資金／領錢／存錢／校正；不是這幾種就回傳 null。n：這天的第幾筆，給沒有編號的用
  function parseFund(line, date, n) {
    const m = String(line).match(LINE), type = m && TYPES[m[1].trim()]; if (!type) return null;
    const amt = amount(m[3]), note = m[2].trim(), list = parts(m[4]), idm = (m[4] || "").match(/#(\d+)/);
    if (!(amt > 0 || (type === "fix" && amt === 0))) return null;
    const t = { id: idm ? Number(idm[1]) : Number(date.replace(/-/g, "")) * 1000 + n, type, date, amt, note, line };
    if (type === "in") t.pool = list.includes("現金") ? "cash" : list.includes("帳戶") ? "bank" : guess(note);
    if (type === "fix") {
      t.pool = note === "現金" ? "cash" : note === "帳戶" ? "bank" : ""; if (!t.pool) return null;
      const d = (m[4] || "").match(/當天\s*(-?\d+)/); t.day = d ? Number(d[1]) : 0;
    }
    return t;
  }
  const guess = note => String(note).includes("現金") ? "cash" : "bank";
  const poolOf = t => t.pool || guess(t.note);         // 手機裡還留著 v12 記的，沒有 pool

  /* ---------- 一筆 → 日曆的一行 ---------- */
  const clean = s => String(s).replace(/[\[\]【】（）()#\n]/g, " ").replace(/\s+/g, " ").trim() || "（無備註）";
  function fundLine(t) {
    const info = t.type === "in" ? NAMES[poolOf(t)] + "，" : t.type === "fix" ? `當天 ${t.day || 0}，` : "";
    return `[${WORDS[t.type]}] ${clean(t.note)} ${nt(t.amt)}（${info}#${t.id}）`;
  }
  // 事件標題後半：「資金 NT$5,000・領錢 NT$1,000・校正」
  function fundTitle(list) {
    const sum = type => list.filter(t => t.type === type).reduce((s, t) => s + t.amt, 0);
    return ["in", "cash", "save"].map(k => sum(k) ? `${WORDS[k]} ${nt(sum(k))}` : "")
      .concat(list.some(t => t.type === "fix") ? "校正" : "").filter(Boolean).join("・");
  }

  /* ---------- 各剩多少 ---------- */
  // 這一筆讓 pool（cash 或 bank）加減多少；沒有 type 的是消費
  function change(x, pool) {
    if (!x.type) return (x.pay === "現金" ? "cash" : "bank") === pool ? -x.amt : 0;
    if (x.type === "in") return poolOf(x) === pool ? x.amt : 0;
    if (x.type === "cash") return pool === "cash" ? x.amt : -x.amt;
    if (x.type === "save") return pool === "bank" ? x.amt : -x.amt;
    return 0;
  }
  const sum = (list, pool) => list.reduce((s, x) => s + change(x, pool), 0);

  // 從最後一次校正開始算；沒校正過就從 START 開始
  function balance(expenses, funds, pool) {
    const fix = funds.filter(t => t.type === "fix" && t.pool === pool)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).pop();
    const from = fix ? fix.date : START;
    return (fix ? fix.amt - fix.day : 0) + sum(expenses.concat(funds).filter(x => x.date >= from), pool);
  }

  // 把 pool 改成實際金額 amt 的那一筆
  function makeFix(expenses, funds, pool, amt, date, id) {
    return { id, type: "fix", pool, date, amt, note: NAMES[pool], day: sum(expenses.concat(funds).filter(x => x.date === date), pool) };
  }

  const Money = { START, LINE, NAMES, parseExpense, parseFund, poolOf, fundLine, fundTitle, balance, makeFix };
  if (typeof module === "object" && module.exports) module.exports = Money;
  else root.Money = Money;
})(this);
