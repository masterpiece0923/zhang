/* 「帳」的飲食建議：純計算，不碰畫面和網路，手機和 node 測試都能用
 * 一筆飲食紀錄：{date:"2026-12-21", time:"12:30", meal:"午餐", item:"雞腿便當", price:95, place:"學校", tags:["蛋白質","澱粉"]}
 * 日曆上「🍽️ 飲食紀錄」事件裡每行一筆：「12:30 午餐 雞腿便當 NT$95 @學校 #蛋白質 #澱粉」
 */
(function (root) {
  const MEALS = ["早餐", "午餐", "晚餐", "點心", "飲料", "宵夜"];
  const MAIN = ["早餐", "午餐", "晚餐", "宵夜"];
  const DAY = 864e5;

  /* ---------- 日曆的一行 ↔ 一筆紀錄 ---------- */
  const LINE = /^(\d{1,2}:\d{2})\s+(早餐|午餐|晚餐|點心|飲料|宵夜)\s+(.+?)(?:\s+NT\$([\d,]+))?(?:\s+@(\S+))?((?:\s+#\S+)*)\s*$/;
  const clean = (s, n) => String(s == null ? "" : s).replace(/[\n\r#@\[\]【】]/g, " ").replace(/NT\$/gi, "").replace(/\s+/g, " ").trim().slice(0, n);

  function toLine(r) {
    let s = `${r.time} ${r.meal} ${clean(r.item, 30)}`;
    if (r.price > 0) s += ` NT$${Math.round(r.price).toLocaleString("en-US")}`;
    if (r.place) s += ` @${clean(r.place, 12).replace(/\s/g, "")}`;
    (r.tags || []).forEach(t => { s += ` #${t}`; });
    return s;
  }
  function parseLine(line, date) {
    const m = String(line).trim().match(LINE);
    if (!m) return null;
    const [h, mi] = m[1].split(":");
    return {
      date, time: `${h.padStart(2, "0")}:${mi}`, meal: m[2], item: m[3].trim(),
      price: m[4] ? Number(m[4].replace(/,/g, "")) : 0, place: m[5] || "",
      tags: (m[6] || "").split("#").map(t => t.trim()).filter(Boolean),
    };
  }

  /* ---------- 時間、地點 ---------- */
  // 現在是哪一餐：5 點前算前一天的宵夜
  function slotOf(d) {
    const h = d.getHours() + d.getMinutes() / 60;
    if (h >= 5 && h < 10.5) return "早餐";
    if (h >= 10.5 && h < 14) return "午餐";
    if (h >= 14 && h < 17) return "點心";
    if (h >= 17 && h < 21) return "晚餐";
    return "宵夜";
  }
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const daysAgo = (date, now) => Math.round((Date.parse(iso(now)) - Date.parse(date)) / DAY);

  // 兩個經緯度相距幾公尺
  function meters(a, b) {
    const R = 6371000, rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  // 在不在你設定的地點裡（取最近、而且在範圍內的那個）
  function placeAt(pos, places) {
    let best = null;
    (places || []).forEach(p => {
      const d = meters(pos, p);
      if (d <= (p.r || 250) && (!best || d < best.d)) best = { ...p, d };
    });
    return best;
  }

  /* ---------- 不要一直吃一樣的 ---------- */
  // daysSince：距離上次吃隔了幾天（今天吃過 = 0，昨天 = 1；從沒吃過 = Infinity）
  // times7：最近 7 天（含今天）吃了幾次
  // 回傳要扣掉的分數，0 就是不扣。規則：
  //   今天吃過扣 2、昨天吃過扣 1、前天吃過扣 0.5，3 天以上不扣；
  //   另外最近 7 天每多吃一次（第 2 次起）再扣 0.3。
  // 例：repeatPenalty(1, 3) → 1 + 0.3×2 = 1.6；repeatPenalty(10, 2) → 0.3
  // （2026-12-22 先寫好讓建議能用；想練習可以刪掉重寫，跑 node tests/food.test.js 確認）
  function repeatPenalty(daysSince, times7) {
    const base = daysSince === 0 ? 2 : daysSince === 1 ? 1 : daysSince === 2 ? 0.5 : 0;
    return base + 0.3 * Math.max(0, times7 - 1);
  }

  /* ---------- 最近 3 天吃了哪些類型 ---------- */
  function recentTags(meals, now) {
    const recent = { _n: 0 };
    (meals || []).filter(r => { const d = daysAgo(r.date, now); return !r.fromLedger && d >= 0 && d <= 2; })
      .forEach(r => { recent._n++; r.tags.forEach(t => { recent[t] = (recent[t] || 0) + 1; }); });
    return recent;
  }

  // 可以加到「一窗」清單的事：最近 3 天至少記了 3 餐才判斷，不然資料太少會一直叫你買
  function tips(ctx) {
    const r = recentTags(ctx.meals, ctx.now), out = [];
    if (r._n >= 3 && !r["水果"]) out.push({ text: "買水果", why: "最近 3 天沒吃水果" });
    if (r._n >= 3 && (r["蔬菜"] || 0) < 2) out.push({ text: "買燙青菜或沙拉", why: "最近蔬菜吃得少" });
    if (ctx.budgetLeft != null && ctx.budgetLeft < 0) out.push({ text: "明天自己帶便當", why: `今天餐費超過 NT${-ctx.budgetLeft}` });
    return out;
  }

  /* ---------- 建議 ---------- */
  const key = s => String(s).replace(/\s+/g, "").toLowerCase();
  const GENERIC = {
    早餐: ["蛋餅", "飯糰", "鮪魚三明治", "蘿蔔糕加蛋"],
    午餐: ["自助餐", "雞腿便當", "牛肉麵", "滷肉飯加燙青菜"],
    點心: ["香蕉", "茶葉蛋", "無糖豆漿", "地瓜"],
    晚餐: ["自助餐", "鍋燒意麵", "水餃加青菜", "咖哩飯"],
    宵夜: ["茶葉蛋", "地瓜", "豆花", "關東煮"],
  };
  const GENERIC_TAGS = { 自助餐: ["蔬菜", "蛋白質", "澱粉"], 滷肉飯加燙青菜: ["蔬菜", "澱粉"], 水餃加青菜: ["蔬菜", "澱粉", "蛋白質"],
    香蕉: ["水果"], 地瓜: ["澱粉"], 茶葉蛋: ["蛋白質"], 無糖豆漿: ["蛋白質"], 關東煮: ["蛋白質", "蔬菜"] };

  // ctx：{now: Date, place: "學校"或"", meals: [...紀錄], nearby: [{name, dist}], budgetLeft: 數字或 null, avgPrice: 數字或 null}
  function suggest(ctx) {
    const now = ctx.now, slot = ctx.slot || slotOf(now), place = ctx.place || "";
    const meals = (ctx.meals || []).filter(r => { const d = daysAgo(r.date, now); return d >= 0 && d <= 60; });

    const recent = recentTags(meals, now);
    const lackVeg = (recent["蔬菜"] || 0) < 2, lackFruit = !recent["水果"];
    const fried = (recent["炸物"] || 0) >= 2, sugary = (recent["含糖飲料"] || 0) >= 3;

    // 把同一樣東西的紀錄合在一起
    const cand = new Map();
    meals.forEach(r => {
      const k = key(r.item); if (!k) return;
      const c = cand.get(k) || { item: r.item, n: 0, slotN: 0, hereN: 0, w: 0, last: Infinity, n7: 0, prices: [], tags: new Set(), drink: 0, snack: 0 };
      const d = daysAgo(r.date, now);
      c.item = r.item; c.n++;
      if (r.meal === slot) c.slotN++;
      if (place && r.place === place && r.meal === slot) c.hereN++;
      c.w += Math.exp(-d / 30) * (1 + (r.meal === slot ? 1.5 : 0) + (place && r.place === place ? 1 : 0));
      c.last = Math.min(c.last, d);
      if (d <= 6) c.n7++;
      if (r.price > 0) c.prices.push(r.price);
      if (r.meal === "飲料") c.drink++;
      if (r.meal === "點心") c.snack++;
      r.tags.forEach(t => c.tags.add(t));
      cand.set(k, c);
    });

    const out = [];
    const judge = (c, base, why) => {
      const tags = c.tags, price = c.prices.length ? Math.round(c.prices.reduce((a, b) => a + b, 0) / c.prices.length) : 0;
      let s = base;
      const pen = repeatPenalty(c.last, c.n7);
      s -= pen;
      if (c.n >= 2 && c.last >= 4 && c.last !== Infinity) why.push(`${c.last} 天沒吃了`);
      if (pen >= 1) why.push(c.last === 0 ? "今天吃過了" : "最近才吃過");
      if (ctx.budgetLeft != null && price > 0) {
        if (price > ctx.budgetLeft) { s -= 1; why.push("超過今天剩的餐費"); }
        else if (ctx.avgPrice && price <= ctx.avgPrice * 0.85) { s += 0.25; why.push("比你平常便宜"); }
      }
      if (lackVeg && tags.has("蔬菜")) { s += 0.5; why.push("最近蔬菜吃得少"); }
      if (lackFruit && tags.has("水果") && !MAIN.includes(slot)) { s += 0.3; why.push("補點水果"); }
      if (fried && tags.has("炸物")) { s -= 0.4; why.push("最近炸物有點多"); }
      if (sugary && tags.has("含糖飲料")) { s -= 0.4; why.push("最近含糖飲料有點多"); }
      out.push({ item: c.item, price, score: s, why: why.slice(0, 2).join("・"), tags: [...tags], nearby: c.nearby || 0 });
    };

    cand.forEach(c => {
      if (MAIN.includes(slot) && (c.drink + c.snack) / c.n >= 0.8) return;   // 正餐時間不推飲料、點心
      const why = [];
      if (c.hereN >= 2) why.push(`你在${place}${slot}常吃（${c.hereN} 次）`);
      else if (c.slotN >= 2) why.push(`${slot}常吃（${c.slotN} 次）`);
      else why.push(`吃過 ${c.n} 次`);
      judge(c, Math.log1p(c.w), why);
    });

    // 附近的店（在不熟的地方才會有）：沒吃過的排在習慣後面
    (ctx.nearby || []).slice(0, 8).forEach(shop => {
      if (cand.has(key(shop.name))) return;
      judge({ item: shop.name, n: 0, last: Infinity, n7: 0, prices: [], tags: new Set(), nearby: shop.dist }, 0.35 - shop.dist / 5000,
        [`附近 ${shop.dist} 公尺`]);
    });

    // 紀錄還太少：補常見選項
    if (out.length < 3) {
      (GENERIC[slot === "飲料" ? "點心" : slot] || []).forEach(name => {
        if (out.some(o => key(o.item) === key(name))) return;
        judge({ item: name, n: 0, last: Infinity, n7: 0, prices: [], tags: new Set(GENERIC_TAGS[name] || []) }, -0.5, ["常見選項"]);
      });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, ctx.limit || 3);
  }

  const Food = { MEALS, LINE, toLine, parseLine, slotOf, iso, daysAgo, meters, placeAt, repeatPenalty, recentTags, tips, suggest };
  if (typeof module === "object" && module.exports) module.exports = Food;
  else root.Food = Food;
})(this);
