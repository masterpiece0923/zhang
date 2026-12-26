// 跑法：在 zhang 資料夾裡打  node tests/money.test.js
const Money = require("../money.js"), cases = require("./money.cases.json");
let pass = 0, fail = 0;
function check(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`✗ ${name}\n    得到 ${JSON.stringify(got)}\n    應該 ${JSON.stringify(want)}`); }
}

/* ---- 各剩多少：跟「一窗」共用的案例 ---- */
const FUNDS = /^\[(資金|領錢|存錢|校正)\]/;
function read(days) {
  const expenses = [], funds = [];
  Object.entries(days).forEach(([date, lines]) => {
    lines.filter(l => FUNDS.test(l)).forEach((l, i) => { const t = Money.parseFund(l, date, i); if (t) funds.push(t); });
    lines.filter(l => !FUNDS.test(l)).forEach(l => { const e = Money.parseExpense(l); if (e && e.amt > 0) expenses.push({ ...e, date }); });
  });
  return { expenses, funds };
}
cases.forEach(c => {
  const { expenses, funds } = read(c.days);
  check(c.name, { cash: Money.balance(expenses, funds, "cash"), bank: Money.balance(expenses, funds, "bank") }, { cash: c.cash, bank: c.bank });
});

/* ---- 校正：改完馬上就是那個數字，再記一筆只扣那一筆 ---- */
{
  const d = "2026-12-20", expenses = [{ date: d, amt: 99, pay: "現金" }, { date: d, amt: 50, pay: "非現金" }];
  const funds = [{ id: 1, type: "in", date: "2026-12-10", amt: 3000, note: "身上現金" }];
  check("v12 留在手機裡的資金沒有 pool，照備註分", Money.balance(expenses, funds, "cash"), 2901);
  const fix = Money.makeFix(expenses, funds, "cash", 1234, d, 2);
  check("校正會記下當天已經扣了多少", fix.day, -99);
  check("改完就是實際金額", Money.balance(expenses, funds.concat(fix), "cash"), 1234);
  check("只改現金，帳戶不變", Money.balance(expenses, funds.concat(fix), "bank"), -50);
  const saved = Money.parseFund(Money.fundLine(fix), d, 0);
  check("存進日曆再讀回來一樣", Money.balance(expenses, funds.concat(saved), "cash"), 1234);
  check("之後再花只扣那筆", Money.balance(expenses.concat({ date: d, amt: 34, pay: "現金" }), funds.concat(saved), "cash"), 1200);
}

/* ---- 日曆的一行 ---- */
check("資金的一行", Money.fundLine({ id: 5, type: "in", amt: 5000, note: "薪水", pool: "bank" }), "[資金] 薪水 NT$5,000（帳戶，#5）");
check("資金加到現金", Money.fundLine({ id: 5, type: "in", amt: 500, note: "紅包", pool: "cash" }), "[資金] 紅包 NT$500（現金，#5）");
check("領錢的一行", Money.fundLine({ id: 5, type: "cash", amt: 1000, note: "ATM" }), "[領錢] ATM NT$1,000（#5）");
check("校正的一行，千位不加逗號", Money.fundLine({ id: 5, type: "fix", amt: 1200, note: "現金", pool: "cash", day: -1198 }), "[校正] 現金 NT$1,200（當天 -1198，#5）");
check("千位的當天讀得回來", Money.parseFund("[校正] 現金 NT$1,200（當天 -1198，#5）", "2026-12-20", 0).day, -1198);
check("備註的括號會先拿掉", Money.fundLine({ id: 5, type: "save", amt: 10, note: "郵局（中山）#1" }), "[存錢] 郵局 中山 1 NT$10（#5）");
check("標題", Money.fundTitle([{ type: "in", amt: 5000 }, { type: "cash", amt: 1000 }, { type: "fix", amt: 1 }]), "資金 NT$5,000・領錢 NT$1,000・校正");
check("只有校正的標題", Money.fundTitle([{ type: "fix", amt: 0 }]), "校正");
check("消費的一行", Money.parseExpense("[餐飲] 午餐 NT$1,085（悠遊卡，手動記帳）"),
  { cat: "餐飲", desc: "午餐", amt: 1085, payW: "悠遊卡", pay: "非現金", src: "手動記帳" });
check("讀不懂的消費", Money.parseExpense("隨便寫"), null);

console.log(`\n通過 ${pass} 個，失敗 ${fail} 個`);
process.exitCode = fail ? 1 : 0;
