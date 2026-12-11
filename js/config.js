/* =========================================================================
 * NEON TD — 配置层
 * 所有数值集中在文件里，改这里就能调整平衡性
 * ========================================================================= */
window.TD = window.TD || {};

(function (TD) {
  'use strict';

  // 敌人行进路线（世界坐标 x/z，y 恒为 0）
  // 最后一个点即基地/核心所在位置
  var PATH = [
    { x: -19, z: -16 },
    { x: 14, z: -16 },
    { x: 14, z: -7 },
    { x: -14, z: -7 },
    { x: -14, z: 2 },
    { x: 14, z: 2 },
    { x: 14, z: 11 },
    { x: -14, z: 11 },
    { x: -14, z: 17 },
    { x: 2, z: 17 }
  ];

  TD.CONFIG = {
    mapHalf: 23,          // 地面半径（正方形边长的一半）
    pathWidth: 3.6,       // 行进轨道宽度
    path: PATH,

    totalWaves: 20,       // 通关所需波数
    startLives: 20,
    startGold: 280,
    firstWaveDelay: 16,   // 开局第一波的准备时间（秒）
    waveGap: 8.5,         // 两波之间的间隔（秒）
    earlyBonusPerSec: 5,  // 提前开波：每省下 1 秒奖励的金币
    leakPenalty: 0.3,     // 本波只要漏怪，该波结算金币扣这个比例

    plotGridStep: 4,      // 建造平台候选网格间隔
    plotMinPathDist: 2.7, // 平台与轨道的最近距离
    plotMaxCount: 13,     // 平台总数上限（故意少于"够用"，逼玩家取舍）
    plotSpacing: 5.6,     // 平台之间最小间距
    plotMinCoverage: 14,  // 平台对路径的最小覆盖点数，低于此值不生成

    camera: { alpha: Math.PI / 2, beta: 0.87, radius: 57, target: { x: 0, y: 0, z: 0 } },

    // 视觉风格：'toon'（3D 卡通，默认）| 'neon'（霓虹夜景）
    // 想回看霓虹版：index.html?style=neon ；想强制卡通：?style=toon
    style: 'toon',

    // 核心修护：消耗金币把生命补回来，价格逐次上涨（后期金币的第二个出口）
    repair: {
      amount: 5,        // 每次修护回复的生命
      cost: 320,        // 首次价格
      growth: 1.55,     // 每修一次，下一次价格 ×1.55
      maxTimes: 99      // 单关上限（生命补满自然买不了）
    }
  };

  /* =========================================================================
   * 关卡定义：4 关 × 20 波，路径/地图尺寸/平台密度/敌人强度逐关变难
   *   path 直接决定布局，改这里就能换图；theme 控制整套配色
   * ========================================================================= */
  var THEME_CYAN = {
    clear: [0.008, 0.012, 0.024], ground: [0.5, 0.58, 0.74],
    pathSurface: [0.055, 0.085, 0.145], pathEmissive: [0.014, 0.038, 0.062], pathSpec: [0.10, 0.20, 0.34],
    edge: [0.04, 0.32, 0.52], dash: [0.07, 0.21, 0.30],
    frame: [0.10, 0.55, 0.95], core: [0.14, 0.55, 0.72],
    ringIdle: '#2b8fb4', ringHover: '#4fd8ff', ringReady: '#3cffbe', ringReadyDim: '#25b892'
  };
  var THEME_VIOLET = {
    clear: [0.014, 0.010, 0.028], ground: [0.54, 0.52, 0.72],
    pathSurface: [0.075, 0.060, 0.150], pathEmissive: [0.030, 0.018, 0.060], pathSpec: [0.20, 0.14, 0.34],
    edge: [0.36, 0.18, 0.72], dash: [0.24, 0.12, 0.36],
    frame: [0.52, 0.32, 0.98], core: [0.42, 0.30, 0.86],
    ringIdle: '#6f5ec4', ringHover: '#a98bff', ringReady: '#c9a6ff', ringReadyDim: '#8e6ce0'
  };
  var THEME_AMBER = {
    clear: [0.020, 0.013, 0.008], ground: [0.62, 0.55, 0.48],
    pathSurface: [0.120, 0.080, 0.040], pathEmissive: [0.055, 0.032, 0.012], pathSpec: [0.34, 0.24, 0.12],
    edge: [0.72, 0.42, 0.10], dash: [0.36, 0.22, 0.06],
    frame: [0.95, 0.62, 0.18], core: [0.88, 0.56, 0.16],
    ringIdle: '#b07a2c', ringHover: '#ffc857', ringReady: '#ffe08a', ringReadyDim: '#e0a83c'
  };
  var THEME_MAGENTA = {
    clear: [0.022, 0.008, 0.016], ground: [0.60, 0.48, 0.58],
    pathSurface: [0.130, 0.050, 0.085], pathEmissive: [0.060, 0.018, 0.036], pathSpec: [0.36, 0.12, 0.24],
    edge: [0.78, 0.14, 0.40], dash: [0.38, 0.08, 0.20],
    frame: [0.98, 0.24, 0.52], core: [0.90, 0.20, 0.42],
    ringIdle: '#b03a66', ringHover: '#ff6ba6', ringReady: '#ff9ec4', ringReadyDim: '#d94d7d'
  };

  /* -------------------------------------------------------------------------
   * 卡通主题：亮色天空 / 奶油色跑道 / 草绿地面，配色饱和度更高、明度更高
   *   sky 用于背景渐变（上/下两色），其余字段与霓虹主题同名同义
   * ---------------------------------------------------------------------- */
  var TOON_CYAN = {
    sky: ['#a9e2ff', '#f4fffb'],
    clear: [0.68, 0.88, 0.98], ground: [0.80, 0.92, 0.78],
    pathSurface: [0.99, 0.96, 0.88], pathEmissive: [0.86, 0.82, 0.72], pathSpec: [0.05, 0.05, 0.06],
    edge: [0.16, 0.55, 0.86], dash: [0.42, 0.62, 0.78],
    frame: [0.16, 0.52, 0.84], core: [0.24, 0.70, 0.98],
    ringIdle: '#4aa8d8', ringHover: '#1f9bff', ringReady: '#3cd47f', ringReadyDim: '#2fbd70'
  };
  var TOON_VIOLET = {
    sky: ['#dcc6ff', '#fff6fb'],
    clear: [0.86, 0.80, 0.98], ground: [0.86, 0.87, 0.80],
    pathSurface: [0.99, 0.95, 0.90], pathEmissive: [0.88, 0.82, 0.75], pathSpec: [0.05, 0.04, 0.06],
    edge: [0.48, 0.28, 0.86], dash: [0.62, 0.52, 0.80],
    frame: [0.52, 0.34, 0.92], core: [0.56, 0.36, 0.96],
    ringIdle: '#8d76d6', ringHover: '#8f63ff', ringReady: '#b28cff', ringReadyDim: '#9170e6'
  };
  var TOON_AMBER = {
    sky: ['#ffdca8', '#fff8ea'],
    clear: [0.98, 0.86, 0.72], ground: [0.88, 0.88, 0.72],
    pathSurface: [0.99, 0.94, 0.84], pathEmissive: [0.88, 0.78, 0.64], pathSpec: [0.06, 0.05, 0.04],
    edge: [0.86, 0.52, 0.10], dash: [0.72, 0.56, 0.30],
    frame: [0.92, 0.58, 0.14], core: [0.98, 0.68, 0.18],
    ringIdle: '#c98a2e', ringHover: '#ffa62b', ringReady: '#ffc94d', ringReadyDim: '#e0a233'
  };
  var TOON_MAGENTA = {
    sky: ['#ffc2d8', '#fff4f8'],
    clear: [0.98, 0.80, 0.86], ground: [0.90, 0.86, 0.78],
    pathSurface: [0.99, 0.95, 0.91], pathEmissive: [0.88, 0.82, 0.76], pathSpec: [0.06, 0.04, 0.05],
    edge: [0.92, 0.24, 0.48], dash: [0.78, 0.46, 0.58],
    frame: [0.95, 0.26, 0.52], core: [0.98, 0.30, 0.56],
    ringIdle: '#cf5b83', ringHover: '#ff4d8d', ringReady: '#ff86b0', ringReadyDim: '#dc5f8c'
  };

  TD.LEVELS = [
    {
      id: 1,
      name: '霓虹走廊',
      subtitle: '一条蛇形赛道，教学关：够用的平台、宽松的节奏',
      mapHalf: 23,
      path: PATH,
      plotMaxCount: 13, plotSpacing: 5.3, plotMinCoverage: 14, plotGridStep: 4,
      startGold: 290, startLives: 20,
      hpBase: 0.94, hpGrow: 1.0, speedBase: 1.0,
      theme: THEME_CYAN, themeToon: TOON_CYAN
    },
    {
      id: 2,
      name: '同心回环',
      subtitle: '绕外圈一整周，再钻进内圈贴近核心；链条塔在这里最值钱',
      mapHalf: 24,
      path: [
        { x: 0, z: -22 }, { x: -19, z: -22 }, { x: -19, z: 19 }, { x: 19, z: 19 },
        { x: 19, z: -13 }, { x: -11, z: -13 }, { x: -11, z: 10 }, { x: 11, z: 10 },
        { x: 11, z: -5 }, { x: 0, z: -5 }, { x: 0, z: 0 }
      ],
      plotMaxCount: 13, plotSpacing: 5.2, plotMinCoverage: 13, plotGridStep: 4,
      startGold: 285, startLives: 20,
      hpBase: 1.02, hpGrow: 1.08, speedBase: 1.03,
      theme: THEME_VIOLET, themeToon: TOON_VIOLET
    },
    {
      id: 3,
      name: '齿轮网',
      subtitle: '九道梳齿状折返，核心藏在正中；节奏最快的一关',
      mapHalf: 24,
      path: [
        { x: -22, z: 17 }, { x: -22, z: -17 }, { x: -13, z: -17 }, { x: -13, z: 17 },
        { x: -4, z: 17 }, { x: -4, z: -17 }, { x: 5, z: -17 }, { x: 5, z: 17 },
        { x: 14, z: 17 }, { x: 14, z: -8 }, { x: 0, z: -8 }, { x: 0, z: 0 }
      ],
      plotMaxCount: 14, plotSpacing: 4.6, plotMinCoverage: 14, plotGridStep: 3.4,
      startGold: 280, startLives: 18,
      hpBase: 1.05, hpGrow: 1.16, speedBase: 1.06,
      theme: THEME_AMBER, themeToon: TOON_AMBER
    },
    {
      id: 4,
      name: '深渊螺旋',
      subtitle: '从外圈一路旋进核心，越靠近中心火力越密集',
      mapHalf: 25,
      path: [
        { x: -22, z: -22 }, { x: 22, z: -22 }, { x: 22, z: 22 }, { x: -14, z: 22 },
        { x: -14, z: -14 }, { x: 14, z: -14 }, { x: 14, z: 14 }, { x: -6, z: 14 },
        { x: -6, z: -6 }, { x: 6, z: -6 }, { x: 6, z: 6 }, { x: 0, z: 6 },
        { x: 0, z: 0 }
      ],
      plotMaxCount: 16, plotSpacing: 4.6, plotMinCoverage: 12, plotGridStep: 3.5,
      startGold: 290, startLives: 16,
      hpBase: 1.08, hpGrow: 1.22, speedBase: 1.08,
      theme: THEME_MAGENTA, themeToon: TOON_MAGENTA
    }
  ];

  // 把某一关的参数写进 CONFIG（世界构建、敌人属性都读 CONFIG）
  TD.applyLevel = function (index) {
    var lv = TD.LEVELS[index] || TD.LEVELS[0];
    var c = TD.CONFIG;
    c.levelIndex = TD.LEVELS.indexOf(lv);
    c.level = lv;
    c.path = lv.path;
    c.mapHalf = lv.mapHalf;
    c.plotMaxCount = lv.plotMaxCount;
    c.plotSpacing = lv.plotSpacing;
    c.plotMinCoverage = lv.plotMinCoverage;
    c.plotGridStep = lv.plotGridStep;
    c.startGold = lv.startGold;
    c.startLives = lv.startLives;
    c.hpBase = lv.hpBase;
    c.hpGrow = lv.hpGrow == null ? 1 : lv.hpGrow;
    c.speedBase = lv.speedBase;
    c.theme = (c.style === 'toon' && lv.themeToon) ? lv.themeToon : lv.theme;
    c.camera.radius = Math.round(lv.mapHalf * 2.5);
    return lv;
  };

  // 从 URL 读风格开关：index.html?style=toon
  TD.readStyle = function () {
    var m = /[?&]style=([a-z]+)/i.exec(window.location.search || '');
    if (m) {
      var s = m[1].toLowerCase();
      if (s === 'toon' || s === 'neon') TD.CONFIG.style = s;
    }
    return TD.CONFIG.style;
  };
  TD.isToon = function () { return TD.CONFIG.style === 'toon'; };

  TD.readStyle();
  TD.applyLevel(0);

  // ---------------- 炮塔 ----------------
  TD.TOWERS = {
    cannon: {
      id: 'cannon',
      name: '脉冲炮塔',
      short: '脉冲',
      icon: '◈',
      cost: 100,
      color: '#35e0ff',
      desc: '单体高速射击，性价比最高的稳定火力。',
      levels: [
        { damage: 24, range: 8.5, cooldown: 0.85, projSpeed: 38 },
        { damage: 41, range: 9.2, cooldown: 0.72, projSpeed: 42 },
        { damage: 68, range: 10.2, cooldown: 0.58, projSpeed: 46 },
        { damage: 104, range: 11.2, cooldown: 0.5, projSpeed: 50 },
        { damage: 156, range: 12.0, cooldown: 0.42, projSpeed: 54 }
      ]
    },
    frost: {
      id: 'frost',
      name: '霜冻节点',
      short: '霜冻',
      icon: '❄',
      cost: 140,
      color: '#8ad4ff',
      desc: '范围脉冲伤害，并让区域内敌人减速。',
      levels: [
        { damage: 14, range: 6.6, cooldown: 1.6, slow: 0.55, slowDuration: 2.2 },
        { damage: 23, range: 7.3, cooldown: 1.45, slow: 0.42, slowDuration: 2.6 },
        { damage: 36, range: 8.1, cooldown: 1.3, slow: 0.32, slowDuration: 3.0 },
        { damage: 54, range: 9.0, cooldown: 1.15, slow: 0.24, slowDuration: 3.4 },
        { damage: 78, range: 9.7, cooldown: 1.0, slow: 0.18, slowDuration: 3.8 }
      ]
    },
    tesla: {
      id: 'tesla',
      name: '链式电塔',
      short: '电塔',
      icon: '⚡',
      cost: 190,
      color: '#ffcc4d',
      desc: '释放连锁闪电，一次命中多个目标，伤害递减。',
      levels: [
        { damage: 48, range: 9.0, cooldown: 1.5, chains: 3, chainRange: 6.5 },
        { damage: 78, range: 9.8, cooldown: 1.35, chains: 4, chainRange: 7.0 },
        { damage: 124, range: 10.6, cooldown: 1.2, chains: 5, chainRange: 7.5 },
        { damage: 186, range: 11.4, cooldown: 1.05, chains: 6, chainRange: 8.2 },
        { damage: 268, range: 12.2, cooldown: 0.92, chains: 7, chainRange: 8.8 }
      ]
    }
  };

  TD.TOWER_ORDER = ['cannon', 'frost', 'tesla'];

  // ---------------- 敌人 ----------------
  TD.ENEMIES = {
    grunt: {
      name: '游荡者', hp: 58, speed: 3.3, gold: 8, armor: 0, damage: 1,
      size: 1.0, color: '#2ee6c8', shape: 'capsule', barY: 2.1
    },
    runner: {
      name: '疾影', hp: 42, speed: 5.4, gold: 9, armor: 0, damage: 1,
      size: 0.9, color: '#ff7ad9', shape: 'octa', barY: 1.9
    },
    tank: {
      name: '重装', hp: 300, speed: 1.9, gold: 24, armor: 0.25, damage: 2,
      size: 1.3, color: '#ff9a3c', shape: 'box', barY: 2.3
    },
    flyer: {
      name: '浮空机', hp: 95, speed: 4.3, gold: 14, armor: 0.1, damage: 1,
      size: 1.0, color: '#a98bff', shape: 'sphere', flying: true, barY: 1.5
    },
    boss: {
      name: '堡垒核心', hp: 900, speed: 1.5, gold: 160, armor: 0.3, damage: 6,
      size: 1.35, color: '#ff4d5e', shape: 'boss', barY: 3.1
    }
  };

  // 血量随波次成长：线性 + 二次项，后期明显加压；hpGrow 由关卡调节"后期曲线"
  TD.hpMul = function (wave) {
    var w = Math.max(0, wave - 1);
    var g = TD.CONFIG.hpGrow == null ? 1 : TD.CONFIG.hpGrow;
    return 1 + (0.34 * w + 0.031 * w * w) * g;
  };

  // 每波敌人编成（延时以“波次开始”为原点，单位秒）
  TD.buildWave = function (wave) {
    var groups = [];
    groups.push({ type: 'grunt', count: 5 + Math.floor(wave * 1.7), gap: 0.55, delay: 0 });
    if (wave >= 2) groups.push({ type: 'runner', count: 2 + Math.floor(wave * 0.6), gap: 0.5, delay: 4.5 });
    if (wave >= 3) groups.push({ type: 'tank', count: 1 + Math.floor(wave / 2.4), gap: 1.8, delay: 2.5 });
    if (wave >= 5) groups.push({ type: 'flyer', count: 2 + Math.floor(wave * 0.7), gap: 1.0, delay: 1.5 });
    if (wave % 5 === 0) groups.push({ type: 'boss', count: Math.max(1, Math.floor(wave / 8)), gap: 6, delay: 8 });
    return groups;
  };

  TD.waveReward = function (wave) {
    return 40 + wave * 7;
  };

})(window.TD);
