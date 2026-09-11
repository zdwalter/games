/* =========================================================================
 * 时代大亨 1900-1950 · 数据层
 * 40 格棋盘 + 46 张时代事件卡 + 8 张时代角色卡
 * ========================================================================= */
'use strict';

/* 颜色组定义 */
const GROUPS = {
  br: { key: 'br', name: '初级产业',   cn: '棕色组',   css: 'g-br' },
  lg: { key: 'lg', name: '基础工业',   cn: '浅绿组',   css: 'g-lg' },
  yl: { key: 'yl', name: '重工业',     cn: '黄色组',   css: 'g-yl' },
  rd: { key: 'rd', name: '军工与战略', cn: '红色组',   css: 'g-rd' },
  dk: { key: 'dk', name: '基础设施',   cn: '深色组',   css: 'g-dk' },
  st: { key: 'st', name: '时代地标',   cn: '黑金组',   css: 'g-st' },
  rr: { key: 'rr', name: '铁路公司',   cn: '钢青组',   css: 'g-rr' }
};

/* ============================== 棋盘 40 格 ==============================
 * 环形布局（逆时针移动）：
 *   0 GO(右下) → 底部行左行 → 10 监狱(左下) → 左侧列上行 → 20 免费停车(左上)
 *   → 顶部行右行 → 30 入狱(右上) → 右侧列下行 → 回到 0
 *
 * 说明：原规格列出的地产合计 21 处，为使 40 格环完整并保持价格梯度，
 * 补充 4 处真实时代企业（标 ★ 新增）与 3 家铁路公司（纽约中央铁路在深色组内）。
 * 购买价合计 28 处 + 机遇3 + 命运3 + 税2 + 角格4 = 40。
 * ========================================================================= */
const SQ = [
  // --- 0 GO（右下角）---
  { id: 0, name: 'GO', sub: '起点', type: 'go', group: null, price: 0, rent: 0, tags: [], desc: '经过或停驻获得 $300', payday: 300 },

  // --- 底部行 1-9（价格低段：棕/机遇/绿，混入 1 条铁路）---
  { id: 1, name: '宝洁肥皂厂', sub: '辛辛那提', type: 'prop', group: 'br', price: 60, rent: 6, tags: ['industrial'], year: '1837', desc: 'Procter & Gamble · 蜡烛与肥皂王国' },
  { id: 2, name: '机遇', sub: 'OPPORTUNITY', type: 'chance', group: null, price: 0, rent: 0, tags: [], desc: '抽取金色星标机遇卡' },
  { id: 3, name: '胜家缝纫机厂', sub: '伊丽莎白市', type: 'prop', group: 'br', price: 80, rent: 8, tags: ['industrial'], year: '1851', desc: 'Singer · 让缝纫机走进千家万户' },
  { id: 4, name: '亨氏食品厂 ★', sub: '匹兹堡', type: 'prop', group: 'br', price: 90, rent: 9, tags: ['industrial', 'ent'], year: '1869', desc: 'Heinz · 57 种风味的食品帝国' },
  { id: 5, name: '好时巧克力工厂', sub: '好时镇', type: 'prop', group: 'br', price: 100, rent: 10, tags: ['industrial', 'ent'], year: '1894', desc: 'Hershey · 甜蜜的巧克力小镇' },
  { id: 6, name: '宾夕法尼亚铁路', sub: 'PENNSYLVANIA RR', type: 'rail', group: 'rr', price: 200, rent: 0, tags: [], year: '1846', desc: '全美最繁忙的干线铁路之一' },
  { id: 7, name: '柯达胶片工厂', sub: '罗切斯特', type: 'prop', group: 'lg', price: 120, rent: 12, tags: ['industrial', 'tech'], year: '1888', desc: 'Kodak · 「你按下快门，其余交给我们」' },
  { id: 8, name: '斯威夫特肉品 ★', sub: '芝加哥', type: 'prop', group: 'lg', price: 130, rent: 13, tags: ['industrial'], year: '1885', desc: 'Swift & Co · 冷藏车厢革命' },
  { id: 9, name: '麦考密克收割机厂', sub: '芝加哥', type: 'prop', group: 'lg', price: 140, rent: 14, tags: ['industrial'], year: '1847', desc: 'McCormick · 铁马耕耘北美大地' },

  // --- 10 探访监狱（左下角）---
  { id: 10, name: '探访监狱', sub: 'JUST VISITING', type: 'visit', group: null, price: 0, rent: 0, tags: [], desc: '监狱观光局欢迎您' },

  // --- 左侧列 11-19（中低段：绿/命运/基础设施）---
  { id: 11, name: '西屋电气工厂', sub: '东匹兹堡', type: 'prop', group: 'lg', price: 160, rent: 16, tags: ['industrial', 'tech'], year: '1886', desc: 'Westinghouse · 交流电照亮美国' },
  { id: 12, name: '命运', sub: 'FATE', type: 'fate', group: null, price: 0, rent: 0, tags: [], desc: '抽取银灰骷髅命运卡' },
  { id: 13, name: '杜邦化工火药厂', sub: '威尔明顿', type: 'prop', group: 'lg', price: 180, rent: 18, tags: ['industrial', 'military'], year: '1802', desc: 'DuPont · 从火药到尼龙' },
  { id: 14, name: '联邦所得税', sub: 'INCOME TAX', type: 'tax', group: null, price: 0, rent: 0, tags: [], desc: '缴纳 $200 或现金的 10%（取低）', amount: 200, pct: 0.1 },
  { id: 15, name: 'AT&T 电话电报', sub: '纽约', type: 'prop', group: 'dk', price: 150, rent: 15, tags: ['tech', 'utility'], year: '1885', desc: '持有者：事件罚款与税负减免 20%', special: 'att' },
  { id: 16, name: '纽约中央铁路', sub: '纽约州', type: 'prop', group: 'dk', price: 200, rent: 20, tags: ['rail', 'utility'], year: '1831', desc: '持有者为铁路地主时，铁路租金 ×2', special: 'central' },
  { id: 17, name: '联合太平洋铁路', sub: 'UNION PACIFIC', type: 'rail', group: 'rr', price: 200, rent: 0, tags: [], year: '1862', desc: '横贯大陆铁路的西段巨龙' },
  { id: 18, name: '联合牲畜交易所', sub: '芝加哥', type: 'prop', group: 'dk', price: 250, rent: 25, tags: ['utility', 'ent'], year: '1865', desc: '升级费用 = 购价 50%/级，租金 ×2~×6（同普通地产）' },
  { id: 19, name: 'TVA 田纳西水坝', sub: '田纳西', type: 'prop', group: 'dk', price: 300, rent: 30, tags: ['tech', 'utility'], year: '1933', desc: '持有者：所有工业地产租金 +10%', special: 'tva' },

  // --- 20 免费停车（左上角）---
  { id: 20, name: '免费停车', sub: 'FREE PARKING', type: 'park', group: null, price: 0, rent: 0, tags: [], desc: '没有事件发生，纯粹休息' },

  // --- 顶部行 21-29（中高段：命运/黄/机遇/铁路）---
  { id: 21, name: '命运', sub: 'FATE', type: 'fate', group: null, price: 0, rent: 0, tags: [], desc: '抽取银灰骷髅命运卡' },
  { id: 22, name: '通用电气 GE', sub: '斯克内克塔迪', type: 'prop', group: 'yl', price: 200, rent: 20, tags: ['industrial', 'tech'], year: '1892', desc: 'General Electric · 爱迪生与汤姆森合并' },
  { id: 23, name: '标准石油炼油厂', sub: '贝永市', type: 'prop', group: 'yl', price: 220, rent: 22, tags: ['industrial', 'oil'], year: '1870', desc: 'Standard Oil · 洛克菲勒的黑色王国' },
  { id: 24, name: '卡内基钢铁厂', sub: '匹兹堡', type: 'prop', group: 'yl', price: 250, rent: 25, tags: ['industrial'], year: '1892', desc: 'Carnegie Steel · 钢铁巨人的代价' },
  { id: 25, name: '通用汽车 GM ★', sub: '弗林特', type: 'prop', group: 'yl', price: 260, rent: 26, tags: ['industrial', 'auto'], year: '1908', desc: 'General Motors · 每个钱包都有一款车' },
  { id: 26, name: '福特汽车工厂', sub: '底特律', type: 'prop', group: 'yl', price: 280, rent: 28, tags: ['industrial', 'auto'], year: '1903', desc: 'Ford · T 型车流水线改变世界' },
  { id: 27, name: '机遇', sub: 'OPPORTUNITY', type: 'chance', group: null, price: 0, rent: 0, tags: [], desc: '抽取金色星标机遇卡' },
  { id: 28, name: '巴尔的摩-俄亥俄铁路', sub: 'B&O RAILROAD', type: 'rail', group: 'rr', price: 200, rent: 0, tags: [], year: '1827', desc: '美国最古老的铁路公司' },
  { id: 29, name: '美国钢铁公司', sub: '加里市', type: 'prop', group: 'rd', price: 300, rent: 30, tags: ['industrial'], year: '1901', desc: 'U.S. Steel · 十亿美元托拉斯' },

  // --- 30 入狱（右上角）---
  { id: 30, name: '入狱', sub: 'GO TO JAIL', type: 'gojail', group: null, price: 0, rent: 0, tags: [], desc: '立即入狱！须服刑 3 回合（期间不能进行任何操作），也可缴 $150 保释金提前出狱' },

  // --- 右侧列 31-39（高段：军工/战争税/时代地标）---
  { id: 31, name: '波音飞机制造厂', sub: '西雅图', type: 'prop', group: 'rd', price: 320, rent: 32, tags: ['industrial', 'military', 'tech'], year: '1916', desc: 'Boeing · 从木制飞机到 B-29' },
  { id: 32, name: '伯利恒钢铁造船厂', sub: '伯利恒市', type: 'prop', group: 'rd', price: 350, rent: 35, tags: ['industrial', 'military'], year: '1857', desc: 'Bethlehem Steel · 战时军舰的脊梁' },
  { id: 33, name: '格鲁曼飞机公司 ★', sub: '长岛', type: 'prop', group: 'rd', price: 390, rent: 39, tags: ['industrial', 'military', 'tech'], year: '1929', desc: 'Grumman · 「猫」式舰载机之家' },
  { id: 34, name: '战争税', sub: 'WAR TAX', type: 'tax', group: null, price: 0, rent: 0, tags: [], desc: '缴纳战争特别税 $150', amount: 150 },
  { id: 35, name: '洛克菲勒中心', sub: '纽约', type: 'prop', group: 'st', price: 450, rent: 45, tags: ['ent'], year: '1933', desc: '持有者每轮开始时额外收入 $150', special: 'rockcenter' },
  { id: 36, name: '胡佛水坝', sub: '内华达/亚利桑那', type: 'prop', group: 'st', price: 500, rent: 50, tags: ['tech', 'utility'], year: '1936', desc: '持有者：所有地产租金 +15%', special: 'hoover' },
  { id: 37, name: '机遇', sub: 'OPPORTUNITY', type: 'chance', group: null, price: 0, rent: 0, tags: [], desc: '抽取金色星标机遇卡' },
  { id: 38, name: '帝国大厦', sub: '纽约', type: 'prop', group: 'st', price: 600, rent: 60, tags: ['ent'], year: '1931', desc: '每轮可向任一玩家收取 $100 观光费', special: 'empire' },
  { id: 39, name: '命运', sub: 'FATE', type: 'fate', group: null, price: 0, rent: 0, tags: [], desc: '抽取银灰骷髅命运卡' }
];

/* 颜色组内地产索引（用于「同色全套升满 ×2」判定） */
const GROUP_MEMBERS = {};
for (const s of SQ) {
  if (s.group && (s.type === 'prop' || s.type === 'rail')) {
    (GROUP_MEMBERS[s.group] = GROUP_MEMBERS[s.group] || []).push(s.id);
  }
}

/* ============================== 机遇卡 23 张 ============================== */
/* 机遇卡字段说明：
 *   cond = { name: 条件名, need: [地产id...] } —— 拥有任一所列地产即满足；
 *   满足 → 全额；不满足 → 收益减半（部分“时代机遇”属于有产业者）。
 *   无 cond → 全员受益（政府性/普发政策）。 */
const ENT_IDS = [4, 5, 18, 35, 38];        // 娱乐/商业
const TECH_IDS = [7, 11, 15, 19, 22, 31, 33]; // 科技/电力
const MIL_IDS = [13, 31, 32, 33];          // 军工
const AUTO_IDS = [25, 26];                 // 汽车
const OPP = [
  { n: 1, name: '福特 T 型车流水线投产', year: '1913', amt: 200, kind: 'gain', tag: 'warok', desc: '装配线效率革命，订单如雪片飞来。',
    cond: { name: '汽车工业', need: AUTO_IDS } },
  { n: 2, name: '好莱坞黄金时代投资', year: '1920s', amt: 150, kind: 'gain', desc: '默片与有声片接连大卖。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 3, name: '女性获得选举权', year: '1920', amt: 100, kind: 'gain', desc: '第十九修正案通过，社会消费力上升。' },
  { n: 4, name: '禁酒令废除，夜总会合法', year: '1933', amt: 150, kind: 'gain', desc: '第 21 修正案：合法酒业卷土重来。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 5, name: '二战军需合同', year: '1941', amt: 250, kind: 'gain', tag: 'warok', desc: '「民主国家的兵工厂」收到巨额订单。',
    cond: { name: '军工产业', need: MIL_IDS } },
  { n: 6, name: '战后婴儿潮地产需求', year: '1946', amt: 200, kind: 'gain', desc: '郊区住宅与汽车文化兴起。' },
  { n: 7, name: 'TVA 农村通电', year: '1933', amt: 100, kind: 'gain', desc: '政府工程带动供电设备需求。',
    cond: { name: '科技/电力产业', need: TECH_IDS } },
  { n: 8, name: '罗斯福新政补贴', year: '1935', amt: 150, kind: 'gain', tag: 'newdeal', desc: '新政补助到账；若大萧条仍在，全国租金恢复！' },
  { n: 9, name: '无线电广播商业化', year: '1920', amt: 180, kind: 'gain', desc: 'KDKA 电台开播，广告时代来临。',
    cond: { name: '科技/电力产业', need: TECH_IDS } },
  { n: 10, name: '芝加哥世博会参展', year: '1933', amt: 200, kind: 'gain', desc: '「世纪进步」博览会门票与特许收入。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 11, name: '莱特兄弟首飞成功', year: '1903', amt: 250, kind: 'gain', desc: '基蒂霍克 12 秒飞行，航空热潮萌芽。',
    cond: { name: '航空产业（波音/格鲁曼）', need: [31, 33] } },
  { n: 12, name: '合成橡胶发明', year: '1940', amt: 300, kind: 'gain', desc: '战时轮胎原料不再受制于南洋。',
    cond: { name: '石油/化工产业', need: [13, 23] } },
  { n: 13, name: '爵士乐风靡全国', year: '1920s', amt: 120, kind: 'gain', desc: '哈莱姆文艺复兴，唱片业狂飙。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 14, name: '联邦住房贷款获批', year: '1934', amt: 150, kind: 'gain', desc: 'FHA 提供低息贷款，建筑业回暖。' },
  { n: 15, name: '淘金余矿意外发现', year: '1900s', amt: 300, kind: 'gain', desc: '老矿坑中挖出富矿脉。' },
  { n: 16, name: '曼哈顿计划解密感谢金', year: '1945', amt: 400, kind: 'gain', desc: '政府感谢工业界的原子能贡献。',
    cond: { name: '军工产业', need: MIL_IDS } },
  { n: 17, name: '摩天大楼广告位出租', year: '1920s', amt: 200, kind: 'gain', desc: '霓虹灯广告照亮天际线。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 18, name: '美国汽车协会游说补贴', year: '1920', amt: 100, kind: 'gain', desc: '公路法案通过，出行需求激增。',
    cond: { name: '汽车工业', need: AUTO_IDS } },
  { n: 19, name: '铁路电气化改造', year: '1930s', amt: 250, kind: 'gain', desc: '机车换代订单让你赚得盆满钵满。',
    cond: { name: '铁路产业', need: [6, 16, 17, 28] } },
  { n: 20, name: '好莱坞明星代言合同', year: '1940', amt: 180, kind: 'gain', desc: '你的产品登上大银幕。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 21, name: '轮胎橡胶进口免除关税', year: '1944', amt: 200, kind: 'gain', tag: 'warok', desc: '战时物资优先，成本大降。',
    cond: { name: '汽车工业', need: AUTO_IDS } },
  { n: 22, name: '阿尔卡特拉斯岛观光开发', year: '1930s', amt: 150, kind: 'gain', desc: '监狱岛旅游意外火爆。',
    cond: { name: '娱乐/商业产业', need: ENT_IDS } },
  { n: 23, name: '原子时代博览会特许权', year: '1946', amt: 350, kind: 'gain', desc: '世界博览会特许摊位供不应求。',
    cond: { name: '科技/军工尖端', need: [7, 11, 22, 31, 33] } }
];

/* ============================== 命运卡 23 张 ============================== */
const FAT = [
  { n: 1, name: '1929 年股市大崩盘', year: '1929', amt: 300, kind: 'loss', tag: 'disaster', desc: '黑色星期二，财富瞬间蒸发。' },
  { n: 2, name: '1906 年旧金山大地震', year: '1906', amt: 350, kind: 'loss', tag: 'disaster', desc: '震后大火焚毁工厂与仓库。' },
  { n: 3, name: '沙尘暴袭击大平原农场', year: '1935', amt: 200, kind: 'loss', tag: 'disaster', desc: '黑风暴刮走了表土与收成。' },
  { n: 4, name: '工人大罢工', year: '1919', amt: 150, kind: 'loss', tag: 'labor', desc: '钢铁与煤矿工人全线停工。' },
  { n: 5, name: '珍珠港事件贸易中断', year: '1941', amt: 250, kind: 'loss', tag: 'warok', desc: '太平洋航线全面封锁。' },
  { n: 6, name: '排华法案劳动力短缺', year: '1904', amt: 180, kind: 'loss', desc: '铁路工地人手告急。' },
  { n: 7, name: '德国 U 型潜艇封锁航线', year: '1917', amt: 200, kind: 'loss', desc: '北大西洋船队损失惨重。' },
  { n: 8, name: '缴纳联邦所得税', year: '1913', amt: 200, kind: 'loss', desc: '第 16 修正案：第一份 1040 表格。' },
  { n: 9, name: '禁酒令时期私酒查获罚款', year: '1925', amt: 100, kind: 'loss', desc: '地下酒窖被联邦探员端掉。' },
  { n: 10, name: '禁酒令私酒罚款', year: '1925', amt: 100, kind: 'loss', desc: '私酿酒设备遭没收。' },
  { n: 11, name: '房地产泡沫破裂', year: '1920s', amt: 200, kind: 'loss', desc: '佛罗里达地产神话破灭。' },
  { n: 12, name: '童工法颁布雇佣成本上升', year: '1938', amt: 150, kind: 'loss', desc: '工厂必须聘请成年工人。' },
  { n: 13, name: '密西西比河大洪水', year: '1927', amt: 250, kind: 'loss', tag: 'disaster', desc: '堤坝溃决，仓库货物尽毁。' },
  { n: 14, name: '罗斯福反托拉斯法诉讼', year: '1911', amt: 250, kind: 'loss', desc: '托拉斯被拆分，股票暴跌。' },
  { n: 15, name: '伤寒疫情工厂停工', year: '1900s', amt: 180, kind: 'loss', tag: 'disaster', desc: '隔离令让生产线停摆三周。' },
  { n: 16, name: '一战爆发贸易中断', year: '1914', amt: 200, kind: 'loss', tag: 'warok', desc: '欧洲订单瞬间取消。' },
  { n: 17, name: '汽车普及导致市中心拥堵', year: '1920s', amt: 150, kind: 'loss', desc: '电车公司客源被夺。' },
  { n: 18, name: '新政监管合规成本', year: '1935', amt: 150, kind: 'loss', desc: '新政机构要求提交成堆文书。' },
  { n: 19, name: '德克萨斯沙尘暴毁坏油田', year: '1930s', amt: 250, kind: 'loss', tag: 'disaster', desc: '尘暴埋没抽油设备。' },
  { n: 20, name: '二战太平洋战场投资损失', year: '1942', amt: 300, kind: 'loss', tag: 'warok', desc: '南洋种植园与航线资产归零。' },
  { n: 21, name: '钢材价格战时管制', year: '1942', amt: 200, kind: 'loss', tag: 'warok', desc: 'OPA 限价令压缩利润。' },
  { n: 22, name: '好莱坞黑名单影响投资', year: '1947', amt: 180, kind: 'loss', desc: '涉共嫌疑让你血本无归。' },
  { n: 23, name: '冷战初期国防税收增加', year: '1949', amt: 250, kind: 'loss', tag: 'warok', desc: '杜鲁门增税为北约买单。' }
];

/* ============================== 时代角色卡 8 张 ============================== */
const ROLES = [
  { key: 'ford', name: '亨利·福特', en: 'Henry Ford', quote: '「汽车不是奢侈品，而是必需品。」',
    desc: '购买「汽车/重工业」类地产享 8 折优惠。' },
  { key: 'rocky', name: '约翰·洛克菲勒', en: 'John D. Rockefeller', quote: '「合作是一种创造利润的科学。」',
    desc: '每轮开始时多收入 $150；石油类地产租金 +20%。' },
  { key: 'carn', name: '安德鲁·卡内基', en: 'Andrew Carnegie', quote: '「把鸡蛋放在一个篮子里，然后看好它。」',
    desc: '工厂升级费用减免 25%。' },
  { key: 'fdr', name: '富兰克林·罗斯福', en: 'Franklin D. Roosevelt', quote: '「我们唯一恐惧的，就是恐惧本身。」',
    desc: '抽到负面「命运」事件时，损失减免 30%。' },
  { key: 'edis', name: '托马斯·爱迪生', en: 'Thomas Edison', quote: '「天才是一分灵感加九十九分汗水。」',
    desc: '「科技/电力」类地产购买价 -15%。' },
  { key: 'clara', name: '克拉拉·鲍', en: 'Clara Bow', quote: '「我要的是银幕，不是清规戒律。」',
    desc: '「娱乐/商业」类地产租金 +15%。' },
  { key: 'mars', name: '乔治·马歇尔', en: 'George Marshall', quote: '「美国需要赢得战争，更要赢得和平。」',
    desc: '「军工」类地产租金 +20%；战争税减半。' },
  { key: 'rockyjr', name: '洛克菲勒二世', en: 'John D. Rockefeller Jr.', quote: '「财富的馈赠，必须与责任同行。」',
    desc: '持有 3 块以上地产时，每轮额外 +$200 慈善声誉收入。' }
];

/* 标签 → 中文说明（用于详情渲染） */
const TAG_NAMES = {
  industrial: '工业', tech: '科技/电力', oil: '石油', auto: '汽车',
  military: '军工', utility: '公用', ent: '娱乐/商业', rail: '铁路'
};

/* ============================== 玩家等级 ⭐1-5 ==============================
 * 升级等级改为 5 级制：租金倍率 = 等级+1（满级 ×6）
 * ========================================================================= */
const LEVEL_MAX = 5;

const LEVEL_DEFS = [
  { lv: 1, name: '学徒工', icon: '⭐', need: '初始', desc: '无特权' },
  { lv: 2, name: '工头', icon: '🔨', need: '拥有 2 处地产', desc: '每回合 +$60 管理补贴' },
  { lv: 3, name: '工厂主', icon: '🏭', need: '4 处地产 且 总资产 ≥ $7,000', desc: '地产升级费用 9 折' },
  { lv: 4, name: '工业巨头', icon: '⚙️', need: '6 处地产 且 1 处满级(5级)', desc: '每回合 +$150 工业红利' },
  { lv: 5, name: '大亨', icon: '👑', need: '8 处地产 且 3 处满级 且触发联动', desc: '全部租金 +20% · 命运事件豁免 1 次/局' }
];

/* ============================== 产业联动（每轮收入） ============================== */
const COMBOS = [
  { key: 'car',  name: '汽车工业',      icon: '🚗', ids: [25, 26],   amt: 30, desc: '通用汽车 × 福特 流水线' },
  { key: 'elec', name: '电气之城',      icon: '⚡', ids: [22, 11],   amt: 30, desc: '通用电气 × 西屋 电流之战' },
  { key: 'steel',name: '钢铁巨擘',      icon: '🏗️', ids: [24, 32],   amt: 40, desc: '卡内基 × 伯利恒 钢铁供应' },
  { key: 'av',   name: '航空工业',      icon: '✈️', ids: [31, 33],   amt: 45, desc: '波音 × 格鲁曼 战鹰起飞' },
  { key: 'chem', name: '石化托拉斯',    icon: '⛽', ids: [23, 13],   amt: 35, desc: '标准石油 × 杜邦 化工链' },
  { key: 'food', name: '大众消费品',    icon: '🛒', ids: [1, 4, 5],  amt: 30, desc: '宝洁×亨氏×好时 货架之王' },
  { key: 'rail', name: '横贯铁路网',    icon: '🚂', ids: [6, 17, 28], amt: 50, desc: '三条铁路公司联运' }
];
/* 每个地产参与的联动（用于详情页“特殊加成”） */
function combosOf(sid) { return COMBOS.filter(c => c.ids.includes(sid)); }


/* ============================== 经济刻度 v2 ==============================
 * 初始资金 $7,000 · 地产价带 $900–$3,500 · 基础租金 $150–$300
 * ========================================================================= */
(function balanceEconomy() {
  var scaleP = function (p) { return Math.min(3500, Math.round((p * 5 + 600) / 10) * 10); };
  var baseRent = function (price) { return Math.min(300, Math.max(150, Math.floor(price * 0.12 / 10) * 10)); };
  for (var i = 0; i < SQ.length; i++) {
    var s = SQ[i];
    if (s.type === 'prop' || s.type === 'rail') {
      s.price = scaleP(s.price);
      if (s.type === 'prop') s.rent = baseRent(s.price);
    }
  }
  var comboAmt = { car: 100, elec: 100, steel: 120, av: 140, chem: 110, food: 100, rail: 150 };
  for (var k = 0; k < COMBOS.length; k++) COMBOS[k].amt = comboAmt[COMBOS[k].key] || COMBOS[k].amt;
  for (var d = 0; d < OPP.length; d++) OPP[d].amt *= 3;
  for (var f = 0; f < FAT.length; f++) FAT[f].amt *= 3;
})();

/* ===================== 事件卡历史照片（1900–1950 · 公共领域） =====================
 * 来源：美国国会图书馆等公共领域馆藏；图片位于 assets/events/。
 * 机遇卡 1–23 → event_01–23.jpg；命运卡按档案顺序映射（档案把重复的
 * 「禁酒令私酒罚款」并入 #32，故命运卡 #10 与 #9 共用 event_32.jpg）。
 * ============================================================================== */
const EVENT_PHOTO = (function buildEventPhotos() {
  const pad = n => 'assets/events/event_' + String(n).padStart(2, '0') + '.jpg';
  // 命运卡序号 → 档案序号
  const FAT_TO_IDX = {
    1: 24, 2: 25, 3: 26, 4: 27, 5: 28, 6: 29, 7: 30, 8: 31, 9: 32, 10: 32, 11: 33, 12: 34, 13: 35, 14: 36, 15: 37, 16: 38, 17: 39, 18: 40, 19: 41, 20: 42, 21: 43, 22: 44, 23: 45
  };
  const notes = {
      "O1": "约1913 · 美国国会图书馆",
      "O2": "1923年1月 · 美国国会图书馆",
      "O3": "1913年3月3日 · 美国国会图书馆",
      "O4": "1933年3月 · 美国国会图书馆",
      "O5": "1942年8月 · 美国国会图书馆",
      "O6": "1949 · 美国国会图书馆",
      "O7": "约1935-1936 · 美国国会图书馆",
      "O8": "1935年11月 · 美国国会图书馆",
      "O9": "约1921-1929 · 美国国会图书馆",
      "O10": "1933 · 美国国会图书馆",
      "O11": "1903年12月17日 · 美国国会图书馆",
      "O12": "1942年2月 · 美国国会图书馆",
      "O13": "约1946年7月 · 美国国会图书馆",
      "O14": "1941年7月 · 美国国会图书馆",
      "O15": "约1908 · 美国国会图书馆",
      "O16": "1945年8月 · 美国国会图书馆",
      "O17": "1934年1月 · 美国国会图书馆",
      "O18": "约1923 · 美国国会图书馆",
      "O19": "约1938 · 美国国会图书馆",
      "O20": "约1922年12月 · 美国国会图书馆",
      "O21": "约1941—1942 · 美国国会图书馆",
      "O22": "约1926 · 美国国会图书馆",
      "O23": "1939年5月 · 美国国会图书馆",
      "F1": "1929年 · 美国国会图书馆",
      "F2": "1906年 · 美国国会图书馆",
      "F3": "1935年4月 · 美国国会图书馆",
      "F4": "1919年 · 美国国会图书馆",
      "F5": "1941年12月7日 · 美国国会图书馆",
      "F6": "约1905年 · 美国国会图书馆",
      "F7": "1917年 · 美国国会图书馆",
      "F8": "1913年 · 美国国会图书馆",
      "F9": "约1921年 · 美国国会图书馆",
      "F10": "约1921年 · 美国国会图书馆",
      "F11": "约1926年 · 美国国会图书馆",
      "F12": "1909年1月 · 美国国会图书馆",
      "F13": "1927年 · 美国国会图书馆",
      "F14": "1906 · 美国国会图书馆",
      "F15": "约1919-1929 · 美国国会图书馆",
      "F16": "1914 · 美国国会图书馆",
      "F17": "约1929 · 美国国会图书馆",
      "F18": "约1933 · 美国国会图书馆",
      "F19": "1936 · 美国国会图书馆",
      "F20": "1942 · 美国国会图书馆",
      "F21": "1942 · 美国国会图书馆",
      "F22": "1938 · 美国国会图书馆",
      "F23": "1946 · 美国国会图书馆"
  };
  const map = {};
  OPP.forEach(c => { map['opp' + c.n] = { img: pad(c.n), note: notes['O' + c.n] || '' }; });
  FAT.forEach(c => { map['fat' + c.n] = { img: pad(FAT_TO_IDX[c.n]), note: notes['F' + c.n] || '' }; });
  return map;
})();
function eventPhoto(kind, n) { return EVENT_PHOTO[(kind === 'opp' ? 'opp' : 'fat') + n] || null; }

/* ===================== 工厂 / 产业历史照片（1900–1950 · 公共领域） =====================
 * 与本作 28 处可购产业中的 17 处一一对应。档案中另有「梅西百货」本作无对应地块、
 * 「好时巧克力工厂」未找到合规图片，故两者未使用。图片位于 assets/factories/。
 * ===================================================================================== */
const FACTORY_PHOTO = {
  '1': { img: 'assets/factories/factory_18.jpg', note: '宝洁肥皂厂 · 约1943 · 美国国会图书馆' },
  '3': { img: 'assets/factories/factory_19.jpg', note: '胜家缝纫机厂 · 约1908 · 美国国会图书馆' },
  '7': { img: 'assets/factories/factory_17.jpg', note: '柯达胶片工厂 · 约1900–1910 · 美国国会图书馆' },
  '9': { img: 'assets/factories/factory_09.jpg', note: '麦考密克收割机厂 · 约1907 · 美国国会图书馆' },
  '11': { img: 'assets/factories/factory_10.jpg', note: '西屋电气工厂 · 约1914–1918 · 美国国会图书馆' },
  '13': { img: 'assets/factories/factory_06.jpg', note: '杜邦化工火药厂 · 1936（1936年3月30日） · 美国国会图书馆' },
  '15': { img: 'assets/factories/factory_13.jpg', note: 'AT&T 电话电报 · 约1928 · 美国国会图书馆' },
  '16': { img: 'assets/factories/factory_12.jpg', note: '纽约中央铁路 · 约1943 · 美国国会图书馆' },
  '18': { img: 'assets/factories/factory_14.jpg', note: '芝加哥联合牲畜交易所 · 约1906 · 美国国会图书馆' },
  '19': { img: 'assets/factories/factory_11.jpg', note: 'TVA 诺里斯水坝 · 约1933–1945 · 美国国会图书馆' },
  '22': { img: 'assets/factories/factory_04.jpg', note: '通用电气工厂 · 1949 · 美国国会图书馆' },
  '23': { img: 'assets/factories/factory_03.jpg', note: '标准石油炼油厂 · 1941 · 美国国会图书馆' },
  '24': { img: 'assets/factories/factory_02.jpg', note: '卡内基钢铁厂 · 约1905 · 美国国会图书馆' },
  '26': { img: 'assets/factories/factory_01.jpg', note: '福特高地公园工厂 · 约1910–1920 · 美国国会图书馆' },
  '29': { img: 'assets/factories/factory_08.jpg', note: '美国钢铁加里工厂 · 1941 · 美国国会图书馆' },
  '31': { img: 'assets/factories/factory_05.jpg', note: '波音飞机制造厂 · 1942（1942年12月） · 美国国会图书馆' },
  '32': { img: 'assets/factories/factory_07.jpg', note: '伯利恒钢铁造船厂 · 1943（1943年5月） · 美国国会图书馆' },
};
function factoryPhoto(sid) { return FACTORY_PHOTO[String(sid)] || null; }
