// 跑法：在 zhang 資料夾裡打  node tests/food.test.js
const Food = require("../food.js");
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = typeof want === "number" ? Math.abs(got - want) < 1e-9 : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`✗ ${name}\n    得到 ${JSON.stringify(got)}\n    應該 ${JSON.stringify(want)}`); }
}

/* ---- 你要寫的：repeatPenalty ---- */
check("從沒吃過不扣", Food.repeatPenalty(Infinity, 0), 0);
check("今天吃過扣 2", Food.repeatPenalty(0, 1), 2);
check("昨天吃過扣 1", Food.repeatPenalty(1, 1), 1);
check("前天吃過扣 0.5", Food.repeatPenalty(2, 1), 0.5);
check("5 天前吃過不扣", Food.repeatPenalty(5, 1), 0);
check("昨天吃過、7 天內吃 3 次", Food.repeatPenalty(1, 3), 1.6);
check("10 天前吃的、7 天內 2 次（不合理但要照規則）", Food.repeatPenalty(10, 2), 0.3);
check("3 天前吃過、7 天內 4 次", Food.repeatPenalty(3, 4), 0.9);

/* ---- 已經寫好的部分 ---- */
const r = { date: "2026-12-21", time: "12:30", meal: "午餐", item: "雞腿便當", price: 95, place: "學校", tags: ["蛋白質", "澱粉"] };
check("轉成日曆的一行", Food.toLine(r), "12:30 午餐 雞腿便當 NT$95 @學校 #蛋白質 #澱粉");
check("日曆的一行轉回來", Food.parseLine(Food.toLine(r), "2026-12-21"), r);
check("沒有價錢和地點", Food.parseLine("8:05 早餐 蛋餅 #澱粉", "2026-12-21"),
  { date: "2026-12-21", time: "08:05", meal: "早餐", item: "蛋餅", price: 0, place: "", tags: ["澱粉"] });
check("讀不懂的行", Food.parseLine("今天好餓", "2026-12-21"), null);
check("品名有空白", Food.parseLine("18:30 晚餐 滷肉飯 加 蛋 NT$1,200", "2026-12-21").item, "滷肉飯 加 蛋");

check("早上 8 點是早餐", Food.slotOf(new Date(2026, 11, 21, 8, 0)), "早餐");
check("12:30 是午餐", Food.slotOf(new Date(2026, 11, 21, 12, 30)), "午餐");
check("18:40 是晚餐", Food.slotOf(new Date(2026, 11, 21, 18, 40)), "晚餐");
check("凌晨 1 點是宵夜", Food.slotOf(new Date(2026, 11, 21, 1, 0)), "宵夜");

const school = { name: "學校", lat: 25.0423, lng: 121.5355, r: 250 };
check("在學校範圍內", (Food.placeAt({ lat: 25.0430, lng: 121.5360 }, [school]) || {}).name, "學校");
check("離學校 1 公里", Food.placeAt({ lat: 25.0513, lng: 121.5355 }, [school]), null);

// 建議：學校晚餐常吃牛肉麵，昨天吃過咖哩飯；最近沒吃蔬菜
const now = new Date(2026, 11, 21, 18, 40);
const day = n => Food.iso(new Date(2026, 11, 21 - n));
const meals = [
  { date: day(3), time: "18:30", meal: "晚餐", item: "牛肉麵", price: 120, place: "學校", tags: ["澱粉", "蛋白質"] },
  { date: day(6), time: "18:30", meal: "晚餐", item: "牛肉麵", price: 120, place: "學校", tags: ["澱粉", "蛋白質"] },
  { date: day(9), time: "18:30", meal: "晚餐", item: "牛肉麵", price: 120, place: "學校", tags: ["澱粉", "蛋白質"] },
  { date: day(1), time: "18:30", meal: "晚餐", item: "咖哩飯", price: 90, place: "學校", tags: ["澱粉"] },
  { date: day(2), time: "18:30", meal: "晚餐", item: "咖哩飯", price: 90, place: "學校", tags: ["澱粉"] },
  { date: day(8), time: "18:30", meal: "晚餐", item: "自助餐", price: 110, place: "學校", tags: ["蔬菜", "蛋白質", "澱粉"] },
  { date: day(0), time: "15:00", meal: "飲料", item: "珍奶", price: 60, place: "學校", tags: ["含糖飲料"] },
];
const s = Food.suggest({ now, place: "學校", meals, budgetLeft: 200, avgPrice: 100 });
check("第一個建議是學校常吃的牛肉麵", s[0].item, "牛肉麵");
check("晚餐時間不推珍奶", s.some(x => x.item === "珍奶"), false);
check("最多 3 個建議", s.length <= 3, true);
const s2 = Food.suggest({ now, place: "", meals: [], nearby: [{ name: "阿明麵店", dist: 120 }], budgetLeft: null });
check("沒有紀錄時推附近的店", s2[0].item, "阿明麵店");

// 加到一窗清單的提示
const tp = Food.tips({ now, meals, budgetLeft: -30 }).map(x => x.text);
check("最近沒吃水果就提示買水果", tp.includes("買水果"), true);
check("最近蔬菜少就提示買青菜", tp.includes("買燙青菜或沙拉"), true);
check("餐費超支就提示帶便當", tp.includes("明天自己帶便當"), true);
check("紀錄太少不提示", Food.tips({ now, meals: meals.slice(0, 1), budgetLeft: 50 }).length, 0);

console.log(`\n通過 ${pass} 個，失敗 ${fail} 個`);
process.exitCode = fail ? 1 : 0;
