# NorthStar STEM · Year 9–10 科学 & 数学词库

一个面向澳大利亚/维州 Year 9 & Year 10 中学生的科学（Science）与数学（Mathematics）核心词汇学习 PWA，支持 iPhone 添加到主屏幕并离线使用。

## 核心特点

- **480 个核心学科词条，12 大课程章节（每章 40 词）**：
  - **Mathematics (200 词)**：Algebra & Equations、Linear & Non-Linear Graphs、Geometry & Trigonometry、Number, Indices & Finance、Statistics & Probability
  - **Science (200 词)**：Biology (Systems & Genetics)、Chemistry (Atoms & Reactions)、Physics (Waves, Electricity & Motion)、Earth, Climate & Space、Scientific Inquiry & Lab Skills
  - **Exam & Lab Skills (80 词)**：Exam Command & Reasoning Verbs（澳洲考题指令与推理词）、Lab Apparatus, Units & Graphs（实验室器材、SI 单位与图表术语）
- **每词完整助记结构**：音标（IPA）、澳洲英语语音朗读（Web Speech API）、中英文精准释义、公式/符号标签、词根构词提示、课堂语境例句及中文翻译、生活化记忆联想（Memory Hook）以及语境填空题。
- **每日不重复学习闭环**：按本地日历日期轮换 8 词学习包（60 天完整遍历 480 词不重复），完成「精学词卡 → 语境测验 → 小结打卡」后记录掌握进度；词库页支持按学科、年级（Year 9 / Year 10）、状态筛选，每章拆分为 5 个 8 词微包随点随练。
- **自选难词间隔复习**：仅收藏学生主动标记的难词/错词，按透明间隔算法（1 → 2 → 3 → 7 → 14 → 30 天）安排复习。
- **隐私优先 & 离线可用**：全部进度保存在本机 `localStorage`，无外部上报、无广告；配备 PWA Manifest、Service Worker 离线缓存和 180/192/512 PNG 图标。

## 本地开发与验证

```bash
npm install
npm test
npm run build
npm run serve
npm run qa
```

测试已部署的 HTTPS 站点：

```bash
BASE_URL=https://blizzardoner.github.io/stem-vocab npm run qa
```
