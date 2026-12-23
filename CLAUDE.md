# 开发约定

游戏在 `web/`（three.js + TypeScript + Vite），模型在 `art/`（Blender 脚本）。**不再使用 Unity**；`Assets/`、`Packages/`、`ProjectSettings/` 是停止维护的旧版，不要改。

- Blender 5.0.1 在 `D:\Blender\blender.exe`，一律无界面运行：`blender -b --factory-startup -P art/karts.py -- [名字] [p]`，加 `p` 会在 `art/out/` 出预览图。原始 glb 输出到 `art/out/glb`（不入库），`web/tools/pack.mjs` 压缩到 `web/public/models`。
- Blender 里车头朝 -Y，导出后在 three.js 里车头朝 +Z，**右侧是 -X**；`steer` 正值为右转，右转时 `yaw` 减小。
- 材质按名字识别（`Paint`、`Paint2`、`Tail`、`Glass`、`Face`、`Leaf`、`Needle`…），`render/materials.ts` 把同一物体合并成一次绘制，颜色在顶点色里，粗糙/金属/发光/涂装槽在 `aM`。
- 烘焙 AO 时必须隐藏表情贴片，否则脸会变黑。
- `sim/` 不能引用渲染或 DOM，要保证 `npm run sim` 能在 Node 里跑；固定步长 120 Hz，画面用 `prevPos`/`pos` 插值。
- 漂移模型：车头朝向（`yaw`）和行进方向（`course`）分开，`slip` 是夹角。玩家和 AI 用同一套物理，难度只调 AI 的 `speedMul` 和技术水平。
- 改手感后跑 `npm run sim`、`npm run test:walls`、`npm run test:pace`。
- 浏览器调试：网址参数 `?race&auto&track=0..2&mode=speed|item&kart=&driver=&color=&laps=&seed=`；控制台 `game.skip(秒, g => 条件)` 可快进到某个瞬间。面板不可见时浏览器会停掉动画帧，不要据此判断帧率。
- HUD 不要用 `backdrop-filter`，每帧重新模糊画布非常耗时。
- 着色器里 `normalize`、`pow` 的输入要防零防负，NaN 会被泛光放大成黑白噪点。
- 发布：`cd web; npm run build` 输出到 `docs/`，推送 main 后由 GitHub Actions 部署到 Pages。
