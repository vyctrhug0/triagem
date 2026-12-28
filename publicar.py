#!/usr/bin/env python3
"""Atualiza app/version.json. Uso: publicar.py "o que mudou"   (sobe a versao)  |  publicar.py --conferir"""
import hashlib, json, pathlib, sys
d = pathlib.Path(__file__).parent / "app"; f = d / "version.json"; j = json.loads(f.read_text("utf-8"))
if len(sys.argv) != 2: sys.exit(__doc__)
if sys.argv[1] != "--conferir": j["versao"] += 1; j["novidades"] = sys.argv[1]
j["arquivos"] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(d.iterdir()) if p.name != "version.json"}
f.write_text(json.dumps(j, ensure_ascii=False, indent=1) + "\n", "utf-8"); print("versao", j["versao"])
