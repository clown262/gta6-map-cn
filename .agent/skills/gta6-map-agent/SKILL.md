---
name: gta6-map-agent
description: Query ground-truth GTA 6 (Leonida) Chinese map data (4,988 POIs, 557 vehicles, 317 safes, 185 easter eggs, 134 unique weapons) and generate interactive deep-link check-in routes, pin collections, or 4-car visual comparisons on the live web map.
---

# GTA 6 雷奥尼达中文地图 · Agent 技能协议

1. 先读取本仓库根目录的 `llms.txt` 了解数据切片与游戏硬规则（普通版默认过滤 `ultimate`/`ult`、追踪器分第 2/3/4 章、动态便签禁编密码）。
2. 按用户问题精准读取 `ai/` 下对应的 `.tsv` 轻量文件（优先局部文件，禁止整库盲读）。
3. 规划多点打卡时，按 `x,y`（1 单位 ≈ 1 米）做顺路排序，并在回复结尾附上一条 `https://clown262.github.io/gta6-map-cn/` 明文参数链接（`?route=` / `?pins=` / `?focus=` / `?compare=` / `?cats=&county=`）。
