# 泡泡卡丁车

打开网页就能玩的漂移卡丁车：Blender 建模，three.js 渲染，物理、AI、音乐全部自己写。

在线游玩：<https://liyucheng1997.github.io/324_game-paopaokart-unity/>

## 操作

| 按键 | 功能 |
| --- | --- |
| `↑ ↓ ← →` / `WASD` | 加速、刹车/倒车、转向 |
| `Shift`（或 `J`）+ 方向 | 漂移，漂得越横集气越快 |
| 松开漂移后，松一下再按 `↑` / `W` | 小喷；3 秒内接上就是连喷 |
| `空格`（或 `Ctrl` / `K` / `X`） | 竞速赛放氮气，道具赛用道具 |
| 空中点一下 `Shift` | 空中特技，落地有加速 |
| `R` 复位　`C` 切换视角　`V` 看后方　`Esc` 暂停 | |

用 WASD 时放氮气请按空格：浏览器里 `Ctrl+W` 会关掉标签页。支持 Xbox 类手柄和触屏。

### 进阶

- **完美起步**：GO 亮起的瞬间按下油门。
- **CW 喷**：氮气和小喷叠着放，极速更高。
- **反向甩尾**：漂移中松开 `Shift`，按反方向时再按 `Shift`，直接切到另一侧，适合 S 弯。
- **尾流**：紧跟前车约一秒，会得到额外速度。

## 内容

- 3 张赛道：森林小镇（湖桥、隧道、飞坡）、雪山谷地（夕阳、冰洞）、霓虹都市（雨夜、高架）。
- 4 辆车、6 位车手、8 套涂装；车手会打方向、看弯、眨眼、庆祝。
- 竞速赛与道具赛，三档难度，1/2/3/5 圈，本地最佳成绩。

## 开发

```powershell
cd web; npm install; npm run dev
```

| 命令（在 `web/` 下） | 作用 |
| --- | --- |
| `npm run build` | 类型检查并构建到 `docs/`（GitHub Pages 目录） |
| `npm run sim` | 命令行跑 6 场 AI 比赛和操控数据探针 |
| `npm run test:walls` / `test:pace` | 乱漂撞墙恢复测试 / 各难度圈速 |
| `npm run art` | 用 Blender 和 Python 重新生成全部模型、贴图、音频 |

- `web/src/sim` 物理、AI、比赛规则（不依赖渲染，可在 Node 里跑）；`track` 赛道与场景；`render` 材质、天空、后期、特效、镜头；`ui` 界面。
- `art/` Blender 建模脚本（`karts.py`、`drivers.py`、`props.py`）和音频合成 `audio.py`。

`Assets/`、`Packages/`、`ProjectSettings/` 是旧的 Unity 版本（v1.1），已停止维护，仅留作参考。

字体：得意黑 Smiley Sans（SIL OFL 1.1）。
