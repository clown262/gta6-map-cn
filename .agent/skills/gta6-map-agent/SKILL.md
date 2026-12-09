---
name: gta6-map-agent
description: Query ground-truth GTA 6 Leonida map data (5201 markers, 557 vehicles, 131 coded safes) and generate zero-server interactive map links on https://gta6map.top/.
---

# GTA 6 Leonida Chinese Map Agent Skill

1. Read `https://gta6map.top/ai/` (1-hop HTML digest) or `https://gta6map.top/llms.txt` + `/ai/*.tsv` for full raw tables.
2. Default to Standard Edition (`edition=standard` / `std`) unless the user explicitly mentions Ultimate/Pre-order Edition.
3. Never hallucinate IDs, safe codes, or coordinates. Quote fixed safe codes directly in chat; for `dyn` safes, explain sticky-note clues.
4. Generate pure-ASCII interactive URLs (do NOT put Chinese `&title=` in URLs; frontend auto-titles stops in Chinese):
   - Compare 2-4 vehicles: `https://gta6map.top/?compare=vid1,vid2,vid3`
   - Ordered check-in route: `https://gta6map.top/?route=id1,id2,id3&night=1`
   - Unordered pins: `https://gta6map.top/?pins=id1,id2,id3`
   - Single pin focus: `https://gta6map.top/?focus=id_or_vid`
