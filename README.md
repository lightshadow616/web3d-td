# NEON TD · 3D 塔防（Babylon.js）

一个纯前端、零构建的 3D 塔防游戏：敌人沿光轨推进，你用三种炮塔在网格平台上构筑防线，守住核心光塔。
引擎使用 **Babylon.js 9.39（UMD 全局包，已内置在 `lib/`）**，双击 `index.html` 即可离线运行。

![3D 卡通风格](docs/preview-toon.png)

---

## 1. 运行

三种方式任选：

1. **双击 `index.html`**（最简单，`file://` 可直接跑，因为用的是 UMD 版而不是 ES Module）；
2. 双击 `启动游戏.bat`（Windows 下用默认浏览器打开）；
3. 起一个本地服务器（可选）：
   ```powershell
   cd C:\Work\AI_WorkSpace\doubao\web3d-td
   python -m http.server 8080
   # 浏览器打开 http://localhost:8080
   ```

要求：支持 WebGL2 的浏览器（Chrome / Edge / Firefox 新版）。不需要 npm、不需要打包。

---

## 2. 玩法

| 操作 | 说明 |
| --- | --- |
| 鼠标拖动 | 绕地图旋转视角（ArcRotateCamera），触屏可直接拖动/双指缩放 |
| 滚轮 | 缩放 |
| 点击左下角卡片 / `1` `2` `3`（或 `Q` `W` `E`） | 选择炮塔类型 |
| 点击地面发光平台 | 建造（平台变绿=可建，变红=金币不足） |
| 点击已建炮塔 | 打开详情面板，可升级（最高 Lv.5）/ 出售（返还 60%） |
| `N` / 「开始下一波」 | 提前开波，按剩余准备时间换金币 |
| `R` / 「修护核心」 | 花金币补 5 点核心生命（价格每次 ×1.55，见下文） |
| `空格` | 暂停 / 继续 |
| `Esc` | 取消选塔、关闭详情 |
| 右上角「速度」 | 1× / 2× / 3× 倍速 |
| 首屏关卡卡 / 通关后「进入第 N 关」 | 切换关卡（也可用 `index.html?level=1..4` 直接进关） |

规则：每关 20 波、每 5 波出 BOSS。初始金币/生命、平台数量、路径形状、敌人血量成长曲线都按关卡配置（见下表）。敌人走到核心会扣生命，**本波只要漏怪，该波结算金币扣 30%**（`CONFIG.leakPenalty`）；生命归零即失败，清空第 20 波即通关并解锁下一关。

### 关卡

| 关卡 | 名称 | 赛道形状 | 平台 | 金币/生命 | 难度 |
| --- | --- | --- | --- | --- | --- |
| 第 1 关 | 霓虹走廊 | 六段短蛇形，核心在右上 | 12 | 290 / 20 | 教学关，血 ×0.94、成长 ×1.00 |
| 第 2 关 | 同心回环 | 外圈绕一整周再钻内圈，核心居中 | 13 | 285 / 20 | 血 ×1.02、成长 ×1.08、速度 ×1.03 |
| 第 3 关 | 齿轮网 | 九道梳齿状竖折，核心居中 | 14 | 280 / 18 | 血 ×1.05、成长 ×1.16、速度 ×1.06 |
| 第 4 关 | 深渊螺旋 | 由外向内的方形螺旋，核心在正中 | 16 | 290 / 16 | 血 ×1.08、成长 ×1.22、速度 ×1.08 |

四关共用同一套波次编成与 `hp × (1 + (0.34·(w-1) + 0.031·(w-1)²) × hpGrow)` 的成长曲线，`hpGrow` 决定后期有多陡——所以「越往后越难」主要体现在后期压力而不是开局劝退。

| | |
| --- | --- |
| ![第1关](docs/map-lv1.png) | ![第2关](docs/map-lv2.png) |
| 第 1 关：短蛇形，核心在右上 | 第 2 关：外圈一周 + 内圈，核心居中 |
| ![第3关](docs/map-lv3.png) | ![第4关](docs/map-lv4.png) |
| 第 3 关：梳齿竖折，核心居中 | 第 4 关：方形螺旋，从外旋进核心 |

历史最佳（波次/得分）与静音状态存在 `localStorage`，结算页会显示「用时 · 历史最佳 · 新纪录」，胜利有礼花特效、失败有核心爆碎特效（`js/fx.js`）。解锁进度存在 `localStorage['neontd.unlocked']`，用 `?level=N` 直接跳关会把解锁进度推进到该关。

### 核心修护（金币的第二个出口）

打到 10 波以后金币往往只剩「无处可花」，而被 BOSS 打掉的生命又救不回来。所以加了修护：

| 项 | 值（`CONFIG.repair`） |
| --- | --- |
| 每次回复 | 5 点生命（不超过本关初始生命上限） |
| 首次价格 | ◈ 320 |
| 价格成长 | 每次 ×1.55（320 → 496 → 769 → 1192 …） |
| 触发 | 顶栏「修护核心」按钮，或按 `R` |
| 禁用条件 | 未开局 / 已结算 / 生命满 / 金币不足 |

设计意图：320 大致等于「中期两座塔」，第一次修护是划算的；第二次起价格翻倍，玩家必须权衡「再补 5 命」还是「再造一座 Lv.3」。这样后期金币有去处，BOSS 波掉血也不再是「永久性亏空」。

### 视觉风格（3D 卡通 / 霓虹）

默认已经是 **3D 卡通**风格，想回看旧版霓虹夜景在地址后加 `?style=neon`。

| | 卡通（默认） | 霓虹（`?style=neon`） |
| --- | --- | --- |
| 场景 | 草绿地面 + 奶油色跑道 + 深棕路肩 | 深蓝夜景 + 发光光轨 |
| 天空 | 竖向渐变 Layer | 深空 + 雾 |
| 描边 | `mesh.renderOutline` 黑色描边（塔、平台、核心、敌人） | 无 |
| 光照 | 强半球光 + 暖色主光，`specular` 全关 | 冷色半球光 + 高光 |
| 后处理 | 关 Bloom，Glow 0.06 | Bloom + Glow 0.34 |
| HUD | 白纸面 + 2px 黑边 + 硬投影（`body[data-style="toon"]`） | 深色玻璃拟态 |

实现要点：不写自定义 shader，全靠 `StandardMaterial` 的 diffuse/emissive 分配 + `renderOutline` + 主题色板（`TOON_*`），所以 `file://` 直接双击照样能跑。切换逻辑在 `TD.CONFIG.style` / `TD.readStyle()` / `TD.isToon()`，3D 分叉在 `world.js`（`TOONP`/`TOONB`/`TOON`），实体分叉在 `entities.js` 的 `emat()`。

#### 卡通场景的装饰层（只在卡通模式生成）

| 物件 | 数量 | 做法 | 避让距离 |
| --- | --- | --- | --- |
| 低模树 | 16 | 圆柱树干 + 2~3 层圆锥树叶，深浅绿交替，随机缩放 0.82~1.32 | 距核心 6.4 / 赛道 4.2 / 平台 3.4 |
| 石头 | 12 | `CreatePolyhedron type:2` 压扁 0.62 + 随机旋转 | 3.2 / 2.6 |
| 灌木 | 14 | 3 个 7 段球挤成一丛 | 3.0 / 2.6 |
| 云 | 2 | 3 个球一团，绕场缓慢漂移 + 上下浮动，只放在左右两侧的空白天空 | 场地外圈 1.16~1.28 半径 |

摆位用固定种子（`20241211 + 关卡序号×977`），所以每次进同一关树石位置一致；全部 `isPickable = false`，不会抢点击。装饰的描边只有 0.026~0.032，避免抢主体。

#### 敌人卡通剪影（按类型区分，不靠颜色硬猜）

| 敌人 | 卡通化的辨识点 |
| --- | --- |
| 游荡者 | 一对大白眼球 + 两条小短手 |
| 疾影 | 左右后掠鳍 + 单眼，视觉上"往前扑" |
| 重装 | 前铲推土板 + 两盏前照灯，像台小工程车 |
| 浮空机 | 两片机翼 + 顶部持续旋转的旋翼桅杆 |
| 堡垒核心 | 巨大双眼 + 两只尖角，剪影最大最凶 |

正面统一朝行进方向（`facing = atan2(dir.x, dir.z)`），所以细节都挂在 +Z 侧，转身时朝向正确。

![五种敌人的卡通剪影](docs/preview-toon-enemy.png)

### 炮塔

| 炮塔 | 造价 | 特点 |
| --- | --- | --- |
| 脉冲炮塔 ◈ | 100 | 单体高速弹道，性价比最高的基础 DPS，Lv.3 三管齐射 |
| 霜冻节点 ❄ | 140 | 范围脉冲，对范围内全部敌人造成伤害并减速（减速 45%→76%） |
| 链式电塔 ⚡ | 190 | 连锁闪电，最多弹射 3→6 个目标，伤害逐跳衰减 18% |

每座塔可升 4 次（Lv.1→Lv.5），升级费按 `造价 × (0.9 + 等级×0.55)` 递增。Lv.5 数据：脉冲 156 伤害 / 12 射程 / 0.42s 间隔；霜冻 78 伤害 / 9.7 射程 / 1.0s / 减速 82%；链电 268 伤害 / 12.2 射程 / 7 跳。Lv.5 是后期主要的金币去处（也是后期唯一的强度出口）。

### 敌人

游荡者（基础）、疾影（快）、重装（高血 + 25% 护甲）、浮空机（飞行 + 悬浮）、堡垒核心（BOSS，30% 护甲）。
血量随波次非线性成长：`hp × hpBase × (1 + (0.34·(w-1) + 0.031·(w-1)²) × hpGrow)`，第 1 关第 20 波约 17 倍血，第 4 关约 25 倍。

---

## 3. 目录结构

```
web3d-td/
├─ index.html          # 页面骨架 + HUD 覆盖层
├─ 启动游戏.bat         # 一键用默认浏览器打开
├─ css/style.css       # 霓虹风格的 DOM HUD（不占用 WebGL 性能）
├─ lib/babylon.js      # Babylon.js 9.39 UMD 运行库（离线）
├─ js/
│  ├─ config.js        # 全部数值：路径点位、炮塔/敌人属性、波次编成
│  ├─ world.js         # 引擎/场景/相机/灯光阴影/后处理/地图/平台/特效系统
│  ├─ entities.js      # Enemy / Tower / Projectile 三个实体类
│  ├─ fx.js            # 结算特效层（独立 2D Canvas：胜利礼花 / 失败碎片）
│  └─ game.js          # 状态机、波次调度、拾取交互、HUD、音效、启动
└─ tools/
   ├─ smoke-test.cjs     # 无头 Chromium 端到端冒烟脚本
   ├─ playtest.cjs       # 「真人式」完整试玩：鼠标建造/升级/开波，跑完 20 波并统计（LEVEL=1..4）
   ├─ levelcheck.cjs     # 逐关体检：平台数/覆盖率/报错/开波是否正常 + 截图
   ├─ levelshot.cjs      # 逐关俯视布局图（隐藏 HUD 遮罩，只看赛道与平台）
   ├─ uxprobe.cjs        # 交互探针：热区直径、射程预览、滚轮/热键/暂停
   └─ fxcheck.cjs        # 结算特效 + 历史最佳存档快检（30 秒）
```

代码组织遵循「配置与逻辑分离」：改平衡只动 `config.js`，改表现只动 `world.js` / `entities.js`。

---

## 4. Babylon.js 能力对照（研究笔记）

做这个项目时按官方文档 + 本地源码（`D:\GitSvn\Babylon.js`，v9.38）逐项核对后使用的能力：

| 需求 | 用到的 API | 关键点 |
| --- | --- | --- |
| 引擎与场景 | `new Engine(canvas, true, {...}, true)` + `new Scene(engine)` | 第 4 个参数 `adaptToDeviceRatio` 让高分屏清晰 |
| 等距视角 | `ArcRotateCamera(alpha, beta, radius, target)` | `panningSensibility=0` 禁用平移，`lowerBetaLimit` 防止穿地 |
| 主光 + 阴影 | `DirectionalLight` + `ShadowGenerator(2048, light)` | `usePercentageCloserFiltering` + `bias/normalBias` 消除阴影痤疮 |
| 氛围补光 | `HemisphericLight` + 第二盏反向 `DirectionalLight`（轮廓光） | 金属感靠 specular 而不是提高整体曝光 |
| 发光与泛光 | `GlowLayer` + `DefaultRenderingPipeline.bloom` | 两者都要克制的强度，否则全屏过曝（第一版就翻车了） |
| 贴图 | `DynamicTexture` 手绘网格地面、粒子贴图、敌人血条 | 零美术资源也能有细节；血条用 `barTex.update()` 增量刷新 |
| 粒子 | `ParticleSystem` + `manualEmitCount` + `BLENDMODE_ADD` | 一次爆散用「手动发射 + emitRate=0」，比持续发射更省 |
| 鼠标拾取 | `scene.pick(x, y)` + `mesh.metadata` + 沿 `parent` 链回溯 | 平台/炮塔是复合网格，靠 metadata 标记归属比遍历名字更稳 |
| 渲染顺序 | `mesh.renderingGroupId = 1` + `scene.setRenderingAutoClearDepthStencil(1,false)` | 让血条永远盖在模型之上，但仍被前景遮挡 |
| 面向相机 | `mesh.billboardMode = BILLBOARDMODE_ALL` | 血条不需要手动算朝向 |
| 几何体 | `MeshBuilder.CreateCylinder/Capsule/Torus/Polyhedron/Box` | `Polyhedron type:1` 就是八面体，用来做「霜冻水晶」 |
| 时间步进 | `engine.getDeltaTime()` + `onBeforeRenderObservable` | 对 dt 做 0.05s 上限，避免切后台回来瞬间跳帧 |
| 相机抖动 | 直接微调 `camera.target` 并做插值回弹 | 比改 postprocess 便宜 |
| 朝向/对齐 | `Vector3.TransformCoordinates`、`Quaternion.RotationAxis` | 炮管炮口位置、闪电光束两点对齐都靠这两个 |

另外确认了几个容易踩的点：

- **UMD vs ES Module**：`lib/babylon.js` 是 UMD 全局包，`file://` 下可直接用；如果换成 `@babylonjs/core` 的 ESM 版本，就必须走 http 服务器否则会被 CORS 拦住。
- **`TransformNode.dispose(false, true)`**：第二个参数会连材质一起销毁，所以炮塔升级时重建整套外观不会漏材质。
- **`useAlphaFromDiffuseTexture`**：血条面板要真正透出背景，需要 `diffuseTexture.hasAlpha = true` 且 `useAlphaFromDiffuseTexture = true`，否则暗色底会糊成方块。

---

## 5. 数值与扩展

- **加一种炮塔**：在 `config.js` 的 `TOWERS` 里加一项，并把 id 放进 `TOWER_ORDER`；再到 `entities.js` 的 `Tower.rebuild()` 增加一个 `else if` 分支画外观、在 `Tower.update()` 里接开火逻辑。
- **加一种敌人**：`ENEMIES` 加一项，`Enemy.build()` 里补一个 `shape` 分支，`buildWave()` 里排进波次。
- **加一关**：往 `TD.LEVELS` 里 push 一个对象即可——`path`（折点数组，首点=出生点、末点=核心）、`mapHalf`（地图半径，相机距离与地面尺寸都由它推导）、`plotMaxCount/plotSpacing/plotMinCoverage/plotGridStep`（平台数量与筛选）、`startGold/startLives`（开局）、`hpBase/hpGrow/speedBase`（难度）、`theme`（配色）。关卡选择卡、`?level=N`、解锁链路都会自动跟上，不需要改别的文件。
- **调路径**：只改某关 `path` 的折点数组，平台会根据「到路径的距离 + 覆盖率」自动重新布置（固定随机种子保证布局稳定）。
- **调难度**：改该关的 `hpBase`（全局血倍率）和 `hpGrow`（后期陡峭度）最直接；`startGold`、`startLives`、`speedBase` 是另外三个旋钮。

---

## 6. 自测

仓库自带两个无头浏览器脚本（复用本机 `D:\GitSvn\Babylon.js\node_modules` 里的 puppeteer）：

**完整试玩**（约 7 分钟，会像真人一样点击建塔、升级、开波，一路打到第 20 波；`LEVEL` 指定关卡）：

```powershell
cd C:\Work\AI_WorkSpace\doubao\web3d-td
$env:NODE_PATH='D:\GitSvn\Babylon.js\node_modules'
$env:LEVEL='1'          # 1..4，分别写 playtest-out.json / playtest-out-lv2..4.json
node tools/playtest.cjs
```

**逐关体检**（平台数量、覆盖率区间、能否正常开波、有无报错，并出 `lv1..lv4-start/wave.png`）：

```powershell
node tools/levelcheck.cjs
node tools/levelshot.cjs   # 顺手出四张 map-lv1..4.png 俯视布局图
```

**交互探针**（约 30 秒：热区尺寸、射程预览、滚轮缩放、热键、暂停点选）：

```powershell
node tools/uxprobe.cjs
```

冒烟测试：

```powershell
node tools/smoke-test.cjs
```

脚本会真实加载页面、**用鼠标点击平台建造**、跑完第 1 波、升级/出售/暂停/加速、拉到第 9 波压测，最后强制结算，并输出：

```
[init]      {"plots":21,"webgl":2,"pathLen":166}
[clickBuild]{"occupied":true,"towers":1,"gold":200}   ← 真实点击建造成功
[afterWave1]{"waveState":"idle","enemies":0,"score":281,"lives":20}
[actions]   {"lv2":2,"lv3":3,"stayed":true,"speed1":1,"paused":true}
[wave9]     {"wave":9,"enemies":8,"lives":20,"meshes":329}
[errors]    0 []
```

截图会写到 `%TEMP%\neontd-test\`。
（无头环境走 SwiftShader 软件渲染，所以 fps 只有 5 左右，真实显卡上是 60。）

风格 / 细节截图：

```powershell
node tools/toonshot.cjs     # 卡通风格 9 张（关卡选择/开局/建塔/开波/详情/修护/胜利/失败/敌人特写）
node tools/stylecheck.cjs   # 卡通 & 霓虹各一张对拍，并打印 fps / 描边数 / bloom 开关
```

输出在 `%TEMP%\neontd-play\toon-*.png` 与 `style-*.png`。

---

## 7. 已知取舍

- 敌人不做寻路 A\*，而是沿预计算折线插值，保证塔防所需的「必经之路」语义，且 60+ 敌人时几乎零开销。
- 血条用每敌人一张 128×24 的 `DynamicTexture`，只在掉血时重绘，比 Babylon GUI 的 `linkWithMesh` 栈更轻。
- 粒子系统并发上限 14 个，超出直接丢弃新爆点，防止高倍速大波次掉帧。
- 音效是 WebAudio 现场合成的方波/锯齿波，没有任何音频资源文件。
