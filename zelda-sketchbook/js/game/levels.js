/* ============================================================
   关卡表：10 大关，每关 3 波小怪 + 1 个 Boss
   背景由 backgrounds.js 画，Boss 由 bosses.js 提供外观与招式数据
   ============================================================ */
(function () {
  "use strict";
  const SKETCH = (window.SKETCH = window.SKETCH || {});

  /**
   * hpMax: 进入这一关时的体力上限（随关卡成长，100 → 235）
   * waves: 每波的小怪组成（spawn 的是 monsters.js 里的 id）
   * gap:   同一波里两只怪的出场间隔（秒）
   * boss:  bosses.js 里的 id
   */
  const LIST = [
    {
      id: 1, hpMax: 100, bg: "plains", name: "海拉鲁草原", en: "Hyrule Field",
      intro: "从草原开始。草很高，风很软，等一下就不软了。",
      waves: [
        { label: "波克布林", list: ["bokoblin", "bokoblin"], gap: 1.3 },
        { label: "蝙蝠来了", list: ["keese", "bokoblin", "keese"], gap: 1.0 },
        { label: "拦路的", list: ["bokoblin", "chuchu", "bokoblin"], gap: 1.0 },
      ],
      boss: "bokoblinKing", bossName: "波克布林王",
    },
    {
      id: 2, hpMax: 115, bg: "forest", name: "科吉里森林", en: "Kokiri Forest",
      intro: "树很密，光是一块一块漏下来的。有人一直在旁边看着我。",
      waves: [
        { label: "林子里的东西", list: ["bokoblin", "chuchu", "bokoblin"], gap: 1.1 },
        { label: "果冻成堆", list: ["chuchu", "chuchu", "keese"], gap: 0.9 },
        { label: "清场", list: ["bokoblin", "bokoblin", "chuchu", "keese"], gap: 0.9 },
      ],
      boss: "lynel", bossName: "莱尼尔",
    },
    {
      id: 3, hpMax: 130, bg: "desert", name: "格鲁德沙漠", en: "Gerudo Desert",
      intro: "太阳把沙子晒得发白。脚底下好像有什么东西在动。",
      waves: [
        { label: "放冷箭的", list: ["octorok", "bokoblin"], gap: 1.2 },
        { label: "天上地下", list: ["keese", "octorok", "keese"], gap: 0.95 },
        { label: "沙里钻出来的", list: ["bokoblin", "chuchu", "keese", "octorok"], gap: 0.9 },
      ],
      boss: "molduga", bossName: "莫尔德拉基",
    },
    {
      id: 4, hpMax: 145, bg: "volcano", name: "死亡之山", en: "Death Mountain",
      intro: "空气烫得吸不进去。石头是红的，河是亮的。",
      waves: [
        { label: "火口的守卫", list: ["octorok", "bokoblin", "octorok"], gap: 1.05 },
        { label: "熔岩边", list: ["chuchu", "chuchu", "keese", "bokoblin"], gap: 0.9 },
        { label: "往上走", list: ["octorok", "stalfos", "keese", "bokoblin"], gap: 0.95 },
      ],
      boss: "magmaOctorok", bossName: "熔岩章鱼",
    },
    {
      id: 5, hpMax: 160, bg: "snow", name: "赫布拉雪山", en: "Hebra Mountains",
      intro: "冷到握不住剑。雪把声音都吸走了。",
      waves: [
        { label: "雪线上的", list: ["keese", "keese", "chuchu"], gap: 0.85 },
        { label: "冻住的", list: ["chuchu", "stalfos", "keese"], gap: 1.0 },
        { label: "暴风雪", list: ["keese", "keese", "chuchu", "bokoblin", "keese"], gap: 0.75 },
      ],
      boss: "frostKeese", bossName: "冰霜蝠王",
    },
    {
      id: 6, hpMax: 175, bg: "lake", name: "海利亚湖", en: "Lake Hylia",
      intro: "水面平得像另一张纸。倒影里有什么东西比我高。",
      waves: [
        { label: "浅滩", list: ["octorok", "octorok", "chuchu"], gap: 1.0 },
        { label: "芦苇丛", list: ["keese", "octorok", "keese", "chuchu"], gap: 0.9 },
        { label: "深水区", list: ["octorok", "stalfos", "chuchu", "octorok"], gap: 0.95 },
      ],
      boss: "lakeSerpent", bossName: "湖之蛇",
    },
    {
      id: 7, hpMax: 190, bg: "ruins", name: "时之神殿遗迹", en: "Temple of Time",
      intro: "柱子断了一半，剩下的还站着。石头记得比人久。",
      waves: [
        { label: "守门的", list: ["stalfos", "stalfos"], gap: 1.4 },
        { label: "游荡的", list: ["stalfos", "keese", "bokoblin", "keese"], gap: 0.9 },
        { label: "石阶之上", list: ["stalfos", "stalfos", "chuchu", "octorok"], gap: 1.0 },
      ],
      boss: "stoneTalus", bossName: "岩石巨人",
    },
    {
      id: 8, hpMax: 205, bg: "lostwoods", name: "迷失森林", en: "Lost Woods",
      intro: "走三步就要回头看一次。回头的时候路不一样了。",
      waves: [
        { label: "雾里的", list: ["keese", "keese", "keese", "chuchu"], gap: 0.75 },
        { label: "骨头会走", list: ["stalfos", "keese", "stalfos"], gap: 1.1 },
        { label: "别停下", list: ["stalfos", "chuchu", "keese", "keese", "bokoblin"], gap: 0.8 },
      ],
      boss: "stalfosKing", bossName: "骷髅王",
    },
    {
      id: 9, hpMax: 220, bg: "sky", name: "天空浮岛", en: "Sky Islands",
      intro: "风从下面吹上来。往下看一眼，地面小得像地图。",
      waves: [
        { label: "空中的", list: ["keese", "keese", "keese", "keese"], gap: 0.7 },
        { label: "浮岛上", list: ["stalfos", "keese", "octorok", "keese"], gap: 0.85 },
        { label: "最后一道门", list: ["stalfos", "stalfos", "octorok", "chuchu", "keese"], gap: 0.8 },
      ],
      boss: "guardian", bossName: "守护者",
    },
    {
      id: 10, hpMax: 235, bg: "castle", name: "海拉鲁城堡", en: "Hyrule Castle",
      intro: "走到这里了。城门开着，里面很黑，但已经不用再犹豫。",
      waves: [
        { label: "城门", list: ["stalfos", "chuchu", "octorok", "keese"], gap: 0.85 },
        { label: "前庭", list: ["stalfos", "stalfos", "keese", "keese", "chuchu"], gap: 0.8 },
        { label: "最后一段路", list: ["stalfos", "octorok", "chuchu", "keese", "bokoblin", "bokoblin"], gap: 0.7 },
      ],
      boss: "ganon", bossName: "加侬",
    },
  ];

  /** 进度存本地，下次打开能接着打 */
  const KEY = "hyrule-duel-progress";

  function loadProgress() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { unlocked: 1, cleared: {} };
      const v = JSON.parse(raw);
      return { unlocked: Math.max(1, Math.min(10, v.unlocked || 1)), cleared: v.cleared || {} };
    } catch (e) {
      return { unlocked: 1, cleared: {} };
    }
  }

  function saveProgress(p) {
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch (e) {
      /* 隐私模式忽略 */
    }
  }

  function markCleared(levelId, score) {
    const p = loadProgress();
    const prev = p.cleared[levelId] || 0;
    p.cleared[levelId] = Math.max(prev, score || 0);
    p.unlocked = Math.max(p.unlocked, Math.min(10, levelId + 1));
    saveProgress(p);
    return p;
  }

  SKETCH.levels = {
    LIST,
    get(i) { return LIST[Math.max(0, Math.min(LIST.length - 1, i))]; },
    count: LIST.length,
    loadProgress, saveProgress, markCleared,
  };
})();
